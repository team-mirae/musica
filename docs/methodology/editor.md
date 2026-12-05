# The editor

`apps/web/components/editor/editor.tsx`, at `/edit?id=<local id>`.

## Where scores live

- Scores are stored on the device in IndexedDB (database `musica`, store `scores`: id, title, source, updated time). The home page lists them.
- A session's passphrase is kept in `sessionStorage`, per tab and per score, so a reload rejoins the session but the passphrase isn't kept beyond the tab.
- Joining from another device by typing the passphrase copies the session's score into that device's IndexedDB.

## Layout

| Area | Contents |
|---|---|
| Top bar | Play/Stop (from the selected bar), tempo 50–150%, dynamic range slider from Classical (as written) to Compressed (tooltip: "Compressed for consistency with music streaming apps for pop music"), labelled with the resulting softest–loudest marks (ppp–fff down to mp–f; see audio-interpretation.md), Export (.musica, MIDI, WAV) |
| Score | The engraving, redrawn on change and at the container's content width (its width minus padding; 6.5 px per staff space below 560 px, else 8). An invisible button over each bar selects it; the bar under the playhead is tinted with a bar-start rule and scrolled into view. The buttons are placed in percentages of the engraving's width and height, so they stay on the music when the SVG is scaled down to fit (`max-width: 100%`); absolute pixels drifted off the bars, increasingly towards the bottom of tall scores |
| Panel | Agent (start a session, passphrase, copy line, MCP setup, direct-edit switch, new passphrase, end), Proposals (accept, reject, preview), Bar (the selected bar's lines), Source (the whole text, apply with ⌘/Ctrl+Enter), Problems (errors and warnings) |

## Editing

- **Source:** the draft is validated on every keystroke. Apply serializes the parsed score to canonical text, so what is saved is always canonical.
- **Bar:** the selected bar's lines are edited and applied as one `write` op. Lines removed from the box are deleted (empty writes).
- Every applied change is saved to IndexedDB and, in a session, sent to the server with its base version (sessions.md).

## Proposals

**Preview** applies the proposal's ops to the current score in the browser (`packages/core` is isomorphic) and engraves the result with the changed bars in signal orange.

## Playback

`lib/client/player.ts`:

1. Performs the score from the selected bar at the chosen tempo and dynamic range.
2. Schedules every note on the synthesis engine 120 ms ahead.
3. Moves a cursor with `requestAnimationFrame`, using the performance's bar start times.

Stop sends `panic`.
