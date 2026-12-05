# Audio: export

Everything is generated on the user's device.

## WAV

`renderWav` (apps/web/lib/client/player.ts):

1. Performs the score (audio-interpretation.md).
2. Renders it with `renderOffline`: an `OfflineAudioContext` running the same AudioWorklet and WebAssembly engine used for playback, at 48 kHz stereo, with a 1.5 s tail for releases.
3. Encodes the result with `encodeWav` (`packages/audio/src/wav.ts`): RIFF/WAVE, 16-bit PCM, interleaved, little-endian. Samples are clamped to ±1 and scaled by 0x7FFF (positive) or 0x8000 (negative), rounded to nearest. No dither: the engine's own noise floor is far above 16-bit quantisation.

## MIDI

`encodeMidi` (`packages/audio/src/midi.ts`) writes a Standard MIDI File, format 1, 480 ticks per quarter note:

- track 0 holds the title and a single tempo of 120 bpm;
- one track per voice;
- velocity = expression / 1.4 × 127;
- note-offs sort before note-ons on the same tick, so repeated notes retrigger.

**Why one fixed tempo:** the performance already contains ritardandi, fermatas and grace-note timing in seconds. At 120 bpm, one second is exactly 960 ticks, so other software plays the file exactly as musica does. The trade-off: a sequencer's bar grid won't line up with the written metre.

Tuning other than equal temperament is not representable in plain MIDI and is dropped.

## .musica

The canonical text itself, as written in the editor's Source panel.

## Tests

`perform.test.ts`: WAV header, size and sample encoding; MIDI header and track count.
