# Format: time and pitch

Implemented in `packages/format/src/rational.ts` and `pitch.ts`.

## Exact rational time

Every duration and position is an exact fraction of a whole note: `{ num, den }` in lowest terms, with a positive denominator. Floating point is never used for musical time.

**Why:** in floating point, three triplet eighths (`1/12` each) don't sum exactly to a quarter. Errors accumulate over a movement until bars no longer add up, and comparisons like "is this note at the barline?" become fuzzy. With rationals, a bar of twelve triplet eighths sums to exactly `1` (tested).

- `rational(num, den)` normalises: divides by the GCD, moves the sign to the numerator, and rejects zero denominators and non-integers.
- `noteValue(base, dots)`: a value with `d` dots is `(2^(d+1) − 1) / (base · 2^d)`. A dotted quarter is 3/8; a double-dotted quarter is 7/16.
- `tuplet(d, actual, normal)` scales by `normal/actual`: a triplet (3 in the time of 2) multiplies by 2/3.
- `toNumber` exists only for output (audio timing, layout coordinates). Its result never goes back into musical time.

Limitation: parts are JavaScript safe integers. Denominators in real scores (products of a few tuplet ratios and powers of two) stay far below 2^53. Arbitrary-precision integers will be added if a real score ever overflows.

## Spelled pitch

A pitch is stored as written: `step` (letter), `alter` (−2 to +2 semitones) and `octave` (scientific: C4 is middle C).

- C♯4 and D♭4 are different pitches in the score. Spelling decides engraving (which line or space, which accidental), voice-leading analysis, and tuning in systems that tell enharmonics apart.
- The octave number belongs to the letter, so B♯3 has octave 3 even though it sounds as C4.

Derived values:

| Function | Meaning | Example |
|---|---|---|
| `keyNumber` | MIDI key number, `12·(octave+1) + semitones(step) + alter` | C4 = 60, A4 = 69, B♯3 = 60 |
| `keyClass` | Key number mod 12 | C♯ and D♭ both 1 |
| `fifths` | Position on the line of fifths: F = −1, C = 0, G = 1 … B = 5, plus 7 per sharp | C♯ = 7, D♭ = −5 |
| `diatonicIndex` | `7·octave + letter index`, for staff positions | C4 = 28 |

Two spellings of the same key are always exactly 12 apart on the line of fifths. That is the property tuning systems need to distinguish enharmonics (for example, extended meantone, where G♯ and A♭ are different pitches).
