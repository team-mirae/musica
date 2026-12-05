# Audio: tuning

Implemented in `packages/audio/src/tuning.ts`, tested in `tuning.test.ts`.

Tuning belongs to the interpretation stage. The synthesis engine receives frequencies in hertz and knows nothing about keys or temperaments.

## Principle: tuning is explicit

Tuning is declared in the score: for the whole score, a part, or from a given bar onward. It is never inferred, for example from a key signature, and the engine never corrects it. Any value is accepted, including ones that sound "wrong", so intentional mistuning is always possible:

- a part-wide offset (a flat oboe),
- per-note cents offsets (expressive inflection),
- just intonation on a tonic other than the music's key,
- custom ratio tables, cents tables and temperaments.

Validation is limited to what keeps the maths defined: the reference must be positive, tables must have twelve finite values, and ratios must be positive.

## Units

Cents: `1200 · log2(ratio)`. An equal-tempered semitone is 100 cents.

| Constant | Definition | Value (cents) |
|---|---|---|
| Pure fifth | 3:2 | 701.955 |
| Pythagorean comma | 12 pure fifths − 7 octaves | 23.460 |
| Syntonic comma | 81:80 | 21.506 |
| Schisma | Pythagorean − syntonic | 1.954 |

## Tuning systems

`Tuning` is one of three systems. All three share `referenceA4` (Hz) and an optional `offsetCents`. `keyFrequency(key, tuning, noteCents)` returns hertz.

### 1. Tempered: keyboard temperaments

A temperament is defined the way historical sources define it: by how much each of the twelve fifths of the circle C–G–D–A–E–B–F♯–C♯–G♯–D♯–A♯–F–C is narrowed from pure, as a fraction of a comma. The cents of each key are **derived** by stacking those fifths from C and folding into one octave; they are never typed in from a table.

At most one fifth may be `null`: the open "wolf" fifth, which absorbs whatever makes the circle close at exactly seven octaves (8400 cents). Without a wolf, the fifths must already sum to 8400 cents, or the definition is rejected.

| Id | Definition |
|---|---|
| `equal` | Every fifth narrowed by 1/12 Pythagorean comma |
| `meantone` | Quarter-comma meantone: eleven fifths (E♭ to G♯) narrowed by 1/4 syntonic comma, making major thirds pure 5:4. G♯–E♭ is the wolf (737.637 cents) |
| `werckmeister3` | Werckmeister 1691 ("III"): C–G, G–D, D–A and B–F♯ narrowed by 1/4 Pythagorean comma; the rest pure |
| `vallotti` | F–C, C–G, G–D, D–A, A–E and E–B narrowed by 1/6 Pythagorean comma; the rest pure |
| `kirnberger3` | Kirnberger 1779: C–G, G–D, D–A and A–E narrowed by 1/4 syntonic comma, F♯–C♯ by a schisma; the rest pure |
| custom | Any `Temperament` object with twelve fifth narrowings (Pythagorean tuning is all zeros plus one wolf) |

**Anchoring:** the temperament table is shifted so A4 sounds exactly at the reference:

```
f(key) = referenceA4 · 2^((cents[key mod 12] − cents[A] + 1200 · octavesFromA4) / 1200)
```

Common references: 440 (modern), 415 (Baroque), 430 (Classical), 466 (Venetian / chorton).

**Verification:** the tests derive each temperament and compare it with independent published values:

- equal temperament: exactly 100n cents;
- meantone: pure C–E third, and a 737.637-cent wolf;
- Werckmeister III and Vallotti: published deviations from equal temperament, within 0.1 cent;
- Kirnberger III: pure C–E third.

### 2. Just: pure ratios above a declared tonic

Each key sounds at a pure ratio above the declared tonic. The default five-limit table:

| Semitones | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Ratio | 1 | 16/15 | 9/8 | 6/5 | 5/4 | 4/3 | 45/32 | 3/2 | 8/5 | 5/3 | 9/5 | 15/8 |

- The minor seventh is 9/5, not 16/9, so the fifth on the minor third (E♭–B♭ in C) is pure.
- A score may supply its own twelve ratios, for example 7/4 for a septimal seventh.

**Anchoring:** the tonic at or below the key sounds at its equal-tempered frequency from the reference, and the key sounds at its ratio above that tonic:

```
f(key) = ET(key − above) · ratio[above],   above = (key − tonic) mod 12
```

Anchoring each tonic to equal temperament keeps the pitch level from drifting when a later tuning directive declares a new tonic. Consequence: A4 is at the reference only when it falls on a pure interval that coincides with equal temperament (for example, when the tonic is A).

**Known limitation of fixed just intonation:** one table cannot make every chord pure. In C, the ii chord D–F–A has a narrow fifth D–A (40:27, about 680 cents). This is inherent to fixed just intonation, not a bug.

**Planned: adaptive just intonation.** Each sounding chord is tuned pure around a reference note, with drift controlled across the phrase. It needs chord context, so it will live in the interpretation stage. It will also be explicit: declared in the score, never automatic.

### 3. Cents: a free table

Twelve cents values above an anchor key class. The anchor sounds at its equal-tempered frequency. This covers any historical or invented tuning, including deliberately out-of-tune tables.

## Offsets

The final frequency is multiplied by `2^((offsetCents + noteCents) / 1200)`:

- `offsetCents` comes from the tuning declaration (a whole part or section);
- `noteCents` comes from an individual note in the score.

Both may be any finite number.
