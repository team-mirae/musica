# musica brand

Direction: **Staff**. Modern and instrument-like. The five lines of the staff run through everything, and signal orange marks anything an agent has proposed but you have not yet accepted.

## Name

- Always `musica`, lowercase, even at the start of a sentence or in a title.
- The file format is "the `.musica` format" or "`.musica` files".

## Wordmark

- `musica` in **Outfit Medium** (500), lowercase, letter-spacing −0.04em.
- On brand surfaces it sits on five staff lines (white at 28% opacity on ultramarine).
- For production, the wordmark will be converted to outlined SVG paths, so it doesn't depend on the font being installed.

## Mark

One round note on the middle line of a five-line staff, inside a rounded square.

| File | Use |
|---|---|
| `mark.svg` | App icon: ultramarine ground, white staff, signal note |
| `mark-light.svg` | Light variant: pale ground, ultramarine staff |
| `favicon.svg` | 32 px favicon |

- The note may move along the staff as a loading or "agent working" state.
- PNG icons (192, 512, maskable, Apple touch) are generated from these SVGs in the app build.

## Colour

| Token | Hex | Use |
|---|---|---|
| `--musica-ultramarine` | `#1F35C9` | Brand ground, primary actions, links |
| `--musica-white` | `#FFFFFF` | Page and staff lines on ultramarine |
| `--musica-signal` | `#FF5A36` | Agent proposals, pending changes, the note in the mark |
| `--musica-signal-ink` | `#B53212` | Signal-coloured text on light grounds (passes 4.5:1) |
| `--musica-signal-wash` | `#FFF1EC` | Background of proposal cards |
| `--musica-ink` | `#0E1330` | Body text, engraved music |
| `--musica-slate` | `#4A5070` | Secondary text |
| `--musica-mist` | `#EEF0FB` | Light panels, light icon ground |

Dark theme: ground `#0E1330`, text white, ultramarine lightened to `#5468F0` for links and actions, signal unchanged.

Rule: **signal orange means "not yet accepted"**. Never use it for decoration, errors or warnings.

## Type

| Face | Use | Licence |
|---|---|---|
| Outfit | Wordmark, headings | OFL |
| Inter | Interface text | OFL |
| JetBrains Mono | `.musica` source, code | OFL |
| Bravura | All music glyphs (SMuFL) | OFL |

## Footer watermark

Every page ends with `built by team-mirae`, all lowercase, centred, 13 px, in the secondary text colour. `team-mirae` links to https://teammirae.com. On hover or keyboard focus the link turns Mirae Research red (`#9f0000`). On the dark theme, where that red fails contrast as text, it becomes a red tile with paper (`#f6f5f2`) text, as Mirae Research's own rules require.

## Voice

Short, precise, calm. Use the language of musicians and editors: score, part, bar, proposal, accept. Avoid tech jargon in the interface.
