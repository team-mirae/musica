# Format: the .musica text format

The normative specification is `team-mirae/musica-file` → `spec/musica-0.1.md` (CC0). This page explains how musica implements it (`packages/format`) and why it is shaped this way. Exact time and spelled pitch are covered in [format-time-and-pitch.md](format-time-and-pitch.md).

## Design decisions

| Decision | Why |
|---|---|
| One line per voice per bar | A bar is the unit musicians and agents think in. Rewriting a bar means rewriting a line, and diffs name exactly the bars that changed |
| Bars are addressed by number, not by stable IDs | The plan called for stable IDs on every element. In practice bar-level edits with a version check are enough: an edit names `(bar, voice)`, and concurrent edits are caught by the session's version check (sessions.md). IDs on every note would roughly double the text an agent must read and write. Revisit if note-level collaborative editing needs them |
| Spanners written inline (`(`/`)`, `!<`/`!.`, `~`) | Ties, slurs and hairpins are opened and closed on the events themselves, like LilyPond, instead of anchoring to IDs. Validation checks they are balanced per voice |
| `R` for a whole-bar rest | The same text works in any metre, and pickups and metre changes need no arithmetic |
| Explicit tuning only | See audio-tuning.md: intentional mistuning must be expressible and must survive any tool that touches the file |
| Directives placed with `at <bar>+<offset>` | Tempo, key, time and tuning changes don't belong to any voice. The offset is an exact fraction of a whole note |

## Implementation

| Module | Does |
|---|---|
| `syntax.ts` | Lexing: pitches (`[a-g](ss\|s\|ff\|f\|n)?-?\d`, so `ff4` is F♭4 and `f4` is F4), durations, tempo units, fractions, quoted strings, word splitting that respects quotes and `#` comments |
| `parse.ts` | Line classification (bar line, lyric line, header statement, `at` directive). Events are scanned character by character (chords, tuplets, grace notes, modifiers) and errors report a column. Parsing never stops at the first error: every line is tried and all diagnostics are returned |
| `validate.ts` | Semantic checks (spec §11): references, staff numbers, exact bar sums with rationals, ties followed by the same key number, slur and hairpin balance, ranges (warnings), syllable counts |
| `serialize.ts` | Canonical form (spec §10). Tested: parse → serialize → parse → serialize is a fixed point for every example and template, and the examples are already canonical |
| `query.ts` | Derived facts: first and last bar, bar length (pickup or time signature), key and time in force, key signature as fifths |
| `instruments.ts` | Instrument table: clefs, transposition, sounding range |
| `transpose.ts` | Interval parsing (`M3`, `-m3`, `P8`, `A4`, `d5`, compound) and diatonic transposition with spelling |

### Transposition with correct spelling

An interval is (letter steps, semitones). To transpose:

1. Move the letter by the steps, carrying octaves.
2. Set the alteration to make up the semitone total exactly: `alter = key(p) + semitones − key(new letter natural)`.

E4 up a major third is G♯4, not A♭4. A result needing more than a double accidental is an error.

### Bar length

- Bar 0 lasts the pickup.
- Every other bar lasts the time signature in force at its start: the sum of the numerator groups over the denominator (3+2+3/8 → 8/8).
- An opening time signature declared at bar 0 (with a pickup) governs bar 1 onwards.

## Tests

`packages/format/src/format.test.ts`:

- examples and templates parse without errors and round-trip to identical canonical text;
- event parsing, including chords with per-note ties, tuplets, grace notes and all modifiers;
- flats versus F;
- error columns;
- bar sums, including tuplets;
- ties across bars, including enharmonic spellings of the same key;
- unknown references;
- just intonation without a tonic;
- range warnings;
- pickups and key fifths;
- transposition spelling.
