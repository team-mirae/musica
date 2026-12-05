# Audio: interpretation (score → performance)

Implemented in `packages/audio/src/perform.ts`. Turns a Score into notes with start times and durations in seconds, frequencies in hertz, an expression level, a registration and a stereo position. Deterministic: the same score always performs identically. It runs in the browser for playback and export, and on the server for the MCP `perform` tool (data only).

## Score time

Each bar's start is accumulated exactly in rationals (whole notes) and converted to numbers only once, at the end.

## Tempo map

The tempo is a piecewise function of score position `s` (whole notes), expressed as a rate `r(s)` in whole notes per second:

- `tempo <unit>=<bpm>`: constant rate `bpm × value(unit) / 60` from its position. Text-only tempos use the tempo-word table in the spec (§9.1); with no tempo at all the default is q=100.
- `rit`/`accel … until <bar>`: the rate changes **linearly in score position**, from the rate at the directive to the target rate at the start of the `until` bar. After that the target rate holds.

Seconds are the integral of `1/r(s)`:

- constant segment: `Δt = Δs / r₀`;
- linear segment `r(s) = r₀ + k·(s − s₀)`: `Δt = ln(r(s)/r₀) / k`.

Tested against the closed form: a rit from q=60 to q=30 over one 4/4 bar lasts `ln(0.125/0.25)/(0.125−0.25) ≈ 5.545 s`.

The editor's tempo slider multiplies every rate.

## Fermatas

A fermata on an event ending at position `e` adds a pause equal to that event's own duration in seconds. Every time at or after `e` moves later by that amount, so the held note lasts twice as long and the music waits. When several voices have a fermata ending at the same position, the longest pause counts once.

## Notes

Per voice, events are placed in order:

- **Ties:** a note tied into a following note of the same sounding key extends the first note instead of starting a new one. Chord notes tie individually.
- **Articulation length:** notes sound for 90% of their written time; under a slur, 100% (legato) except the last note of the slur; staccato 45%; tenuto 100%.
- **Grace notes:** each sounds for 70 ms and they end exactly on the beat of the main note, taking their time from the music before.
- **Arpeggio:** chord notes start 40 ms apart, lowest first.
- **Ornaments**, played as 32nd notes against the current tempo:
  - trill: alternates the main note and its diatonic upper neighbour, starting on the main note (Classical convention; a Baroque upper-note start will be an explicit option);
  - mordent: main, lower, main;
  - turn: upper, main, lower, main.
  - Neighbours follow the key signature.
- **Transposing instruments:** sounding key = written key + the part's (or instrument's) transposition in semitones.

## Dynamics

Each voice keeps a level; the default is mf.

| Mark | ppp | pp | p | mp | mf | f | ff | fff |
|---|---|---|---|---|---|---|---|---|
| Level | 0.15 | 0.25 | 0.38 | 0.50 | 0.62 | 0.75 | 0.88 | 1.0 |

- `sf`, `sfz` and `rfz` accent only their own note, then the level returns to at most f.
- `fp` plays f, then p.
- **Hairpins** interpolate linearly by position from the level at their start to the next dynamic mark after their end. Without a following mark, they move ±0.2.
- Accents multiply the level by 1.25, marcato by 1.4, capped at 1.4.
- **Dynamic range** (`compression`, 0–1, the editor's Classical ↔ Compressed slider): before accents, each level is pulled towards a pivot of 0.7 (between mf and f): `level' = 0.7 + (level − 0.7) × (1 − 0.7c)`. At c = 0 (Classical, the default and what MCP `perform` reports) the dynamics play as written. At c = 1 (Compressed) 30% of each level's distance from the pivot is kept, so ppp 0.15 → 0.535 (≈ mp) and fff 1.0 → 0.79 (≈ f): quiet passages come up and peaks come down, close to the narrow range streaming apps deliver for pop music. The mapping is linear and order-preserving, so hairpins and relative balance survive. It is a static per-note mapping, not a time-varying compressor; it changes expression levels, not the rendered signal. The editor applies it to playback, MIDI velocities and WAV export, keeps the setting on the device (`localStorage`), and labels the slider with the written marks nearest to the compressed ppp and fff (`dynamicSpan`). Tested in `perform.test.ts`.

## Tuning

At each note's onset, the tuning directive in force (or 12-TET at A=440 if none) is combined with the part's `tune` and the note's `@cents`, then converted with `keyFrequency` (audio-tuning.md). Tuning follows the sounding key, so transposing instruments are tuned at the pitch they sound.

## Interim sound per instrument family

Until each family has its own synthesis model, every part plays on the organ engine, with a registration chosen by family:

| Family | Stops |
|---|---|
| Strings | Principal 8′ |
| Woodwinds | Stopped Flute 8′ |
| Brass | Principal 8′ + Octave 4′ + Fifteenth 2′ |
| Keyboards | Principal 8′ + Octave 4′ |
| Plucked | Stopped Flute 8′ + Octave 4′ |
| Voices | Stopped Flute 8′ |
| Percussion | Octave 4′ |

Parts are spread across the stereo field in score order from −0.6 to +0.6, plus a small C-side/C♯-side offset per key. The expression level drives the organ's swell box (audio-organ.md).

## Tests

`packages/audio/src/perform.test.ts`:

- tempo timing;
- tie merging;
- the ritardando closed form;
- fermata pauses;
- just-intonation ratios and per-note cents;
- dynamics and hairpins increasing;
- transposing instruments;
- every example performs with finite, positive values.
