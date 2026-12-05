# Engraving

Implemented in `packages/engrave/src/engrave.ts`. Draws a Score as an SVG string with the Bravura font (SMuFL, OFL), served from `/fonts/Bravura.woff2`. The same function runs in the browser (editor) and on the server (MCP `render`). All layout is in staff spaces (sp) and converted to pixels once, so the result scales cleanly.

## Font and metrics

- Glyphs are drawn as SVG `<text>` with SMuFL code points at 4 sp per em: one em is the height of a staff.
- Metrics come from Bravura's engraving defaults and glyph boxes (`glyphs.ts`), including:

| Metric | Value |
|---|---|
| Staff line | 0.13 sp |
| Stem | 0.12 sp |
| Beam | 0.5 sp, 0.25 sp apart |
| Ledger line | 0.16 sp, extending 0.4 sp past the notehead |
| Black notehead | 1.18 sp wide |
| Stem anchor | 0.168 sp from the notehead centre |

- Glyph sizes (grace notes at 62%, metronome marks) are set with an inline `style`, because the class's CSS `font-size` would otherwise override a `font-size` attribute.

## Staff positions

- A pitch's staff position is its diatonic index minus the diatonic index of the clef's bottom line: E4 for treble, G2 for bass, F3 for alto, D3 for tenor, E3 for treble_8.
- Position 0 is the bottom line, 8 the top line, and each step is half a staff space.
- Key signatures use the standard position sequences per clef (`KEY_POS`).

## Accidentals

Per staff and bar, a map from diatonic index to the current alteration starts from the key signature:

- A note shows an accidental only when its alteration differs from the map, and then updates the map.
- A note that a tie carries over from earlier shows no accidental.
- Courtesy accidentals and key-change cancellations are not drawn yet.

## Horizontal spacing

1. Every distinct onset in a bar, across all voices and staves, is a column. Onsets are compared exactly, as rationals rounded at 10⁻⁶ whole notes.
2. Column width grows with the log of the time to the next onset (Gourlay-style):

   ```
   w(d) = 1.4 + 1.6 · log2(1 + 16·d)   staff spaces
   ```

   A sixteenth gets 3.0 sp, a quarter 5.1 sp and a whole note 7.9 sp.
3. Extra space is added for accidentals (1.3 sp), grace notes (1.6 sp each) and dots (0.6 sp).
4. Each bar's minimum width is its padding plus its columns, plus room for key or time changes.

## Line breaking and justification

- **Greedy fill:** bars go on a line until the next would overflow. Each line starts with a header: clef, key signature, and a time signature on the first line or where it changes.
- The first line is indented for part names.
- Bars are then stretched by one factor to fill the line exactly.
- The last line is stretched by at most 1.35× when it is less than 65% full, so a short final line isn't spread out.

## Vertical layout

- Staves within a part are 5.5 sp apart; parts are 7 sp apart.
- A staff gets extra room below for dynamics: 2.6 sp, or 4.2 sp when it holds two voices whose stems hang below.
- Each lyric verse gets 2.4 sp.
- Each line reserves room above for the highest note on its first staff, so tempo marks clear it.
- Those gaps are minimums. Each line (system) spreads its own staves: the gap between two staves is at least the room the upper staff's notes need below it (the lowest notehead in that line, in half-spaces below the bottom line, plus 0.6 sp for the notehead), or its dynamics/lyric room if larger, plus the room the lower staff's notes need above it (highest notehead plus 0.6 sp), plus 1.2 sp clearance. Without this, ledger-line notes on an inner staff ran into the dynamics of the staff above, since only the first staff was measured. Stems are not counted: notes far from the staff point their stems back towards it. Tested in `engrave.test.ts` ("spreads staves so ledger-line notes clear the dynamics of the staff above").

## Notes, stems and beams

- **Stem direction:**
  - with several active voices on a staff: voices 1 and 3 up, 2 and 4 down;
  - otherwise from the note farthest from the middle line (below the middle → stems up).
- Rests of a multi-voice staff shift 2 sp up or down.
- **Chord seconds:** the upper note of a second moves to the right of an up-stem, the lower note to the left of a down-stem.
- **Stem length** is 3.5 sp, extended to reach the middle line for notes beyond the ledger lines.
- **Beams:**
  - Consecutive flagged notes within one beat group are beamed together. A tuplet beams as a unit.
  - The beat group is ⅜ in compound metres, ¼ in quarter-based simple metres and 2/2, and one eighth per unit in additive metres.
  - Beam slope follows the outer notes, clamped to ±0.12 sp per sp.
  - The beam is then moved so that every stem is at least 2.75 sp long.
  - Secondary beams are drawn as runs at each level; a lone note at a level gets a 1.1 sp stub.
- **Tuplets:** the number is placed above (or below) the beam; a bracket is added when the group isn't fully beamed.

## Marks

| Mark | Placement |
|---|---|
| Articulations | On the notehead side, stacked |
| Fermatas | Above the staff, or below for the second voice |
| Ornaments | Above |
| Dynamics | Below the staff, using Bravura's dynamic glyphs |
| Hairpins | Wedges 1.8 sp open, from their start to their end note |
| Ties and slurs | Filled quadratic Bézier crescents, curving away from the stems. Spanners crossing a line break are drawn to the end of the line and resumed from its start |
| Lyrics | Centred under their notes; a hyphen between the syllables of a word |

## Interaction

The result includes a box per bar, which the editor overlays with buttons for selection and the playback cursor. Proposed bars are drawn in signal orange with a 10% orange wash, the brand's "not yet accepted" colour.

## Known limitations (v0.1)

Not yet handled:

- collision avoidance between voices beyond seconds and rest offsets;
- skyline-based vertical spacing (gaps are per line from note extremes, not per column, so one high note widens the whole line's gap);
- cross-staff beams;
- courtesy accidentals;
- slurs that avoid notes in between;
- multi-page layout.

## Tests

`packages/engrave/src/engrave.test.ts`:

- one notehead per written note;
- one box per bar;
- lyrics, fermatas and the tempo mark;
- highlight colour only when asked;
- bar ranges;
- lines fit the width;
- beam groups.

Visual checks: the examples, plus a stress test with 6/8, two voices, triplets, 32nds, a trill, grace notes and key and time changes, were rendered in Chrome and inspected.
