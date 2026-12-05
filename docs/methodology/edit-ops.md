# Edit operations

Implemented in `packages/core/src/ops.ts`. Every change to a score, from the editor or from an agent, is a list of ops applied as **one transaction**: either every op applies and the result has no errors, or nothing changes and the error says which op failed and why.

## Ops

| Op | Effect |
|---|---|
| `write { text }` | Upserts bar lines, lyric lines and placed directives (`at …`). Each line replaces the line with the same (bar, voice) or (bar, voice, verse), or the directive of the same kind at the same position. `12 S:` with nothing after the colon deletes that line |
| `header { text }` | Upserts metadata, parts (by id), voices (by id), the pickup, and opening directives (by kind, at the first bar) |
| `clear { from, to, voices? }` | Removes the music and lyrics of those bars; the bars remain, as rests |
| `insert_bars { before, count }` | Shifts every line, lyric and directive at or after `before` by `count`, including `rit`/`accel` end bars |
| `remove_bars { from, to }` | Deletes those bars and everything in them, then shifts later bars back |
| `transpose { from, to, interval, voices? }` | Diatonic transposition with spelling (format.md). Key signatures are not changed: that is a separate, explicit `header` or `write` |
| `remove_voice`, `remove_part` | Remove a voice or a part with all its voices and music |
| `replace { source }` | Replaces the whole score |

## Transaction rules

1. Ops apply in order to an immutable score; each returns a new score.
2. The result is serialized to canonical text and **parsed again**. The resulting score is exactly what the text says, with no in-memory state the format can't express.
3. Parse and validation errors reject the whole transaction. Warnings are returned with the result.
4. At most 200 ops per transaction.

## Changed bars

`changedBars(before, after)` compares the canonical text of each bar: its placed directives, voice lines and lyric lines. The editor colours these bars in a proposal preview, and agents get them back from every edit.

## Tests

`packages/core/src/ops.test.ts`:

- writes and changed bars;
- atomic rejection;
- placed versus unplaced directives;
- deletion by empty line;
- header upserts;
- insert then remove returning the identical text;
- transposition spelling;
- voice and part removal;
- bar diffing.
