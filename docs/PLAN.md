# musica plan

A classical music scoring format and program, built from scratch with an agent-first editing interface.

- App (PWA): https://musica.teammirae.com (Vercel)
- MCP server: https://musica.teammirae.com/mcp
- Accounts: https://auth.teammirae.com, the shared team-mirae sign-in service (`team-mirae/mirae-auth`, private)
- Backend: the musica API and PostgreSQL run on AWS EC2 (t4g, Seoul) next to mirae-auth
- Code: `team-mirae/musica` (MIT). Format spec: `team-mirae/musica-file` (CC0). Name and logo: [TRADEMARK.md](../TRADEMARK.md).

## Order

1. Brand (done: direction **Staff**, see [brand/](../brand/README.md))
2. Foundation (monorepo and PWA shell done; next: EC2 backend and sign-in through mirae-auth)
3. Format v0
4. Edit ops and the agent interface (MCP)
5. Engraving v0
6. Audio engine v0
7. Editor UI
8. Later: parts, exports, sharing, real-time collaboration

The agent interface only needs the format and ops, so agents can work on real scores before engraving, audio or the editor exist. The audio engine depends only on the format, so it can be built in parallel with engraving.

## 1. Brand

Done. Remaining: outline the wordmark to SVG paths, generate PNG icons (192, 512, maskable, Apple touch), OG image.

## 2. Foundation

Done:

- pnpm monorepo with `packages/format`, `packages/audio` and `apps/web`. `packages/core`, `engrave` and `mcp` are created when their phase starts.
- PWA shell on Next.js: manifest, icons, service worker, footer watermark.
- Reproducible build, checked in Docker. See [methodology/build.md](methodology/build.md).

Remaining:

- **Hosting is split:**
  - **Vercel** serves the web app (static PWA, CDN) at `musica.teammirae.com`.
  - **AWS EC2** runs the backend: the musica API (scores, op log, MCP server) and PostgreSQL. It shares one t4g.medium instance with mirae-auth, with separate databases and roles. Infrastructure, backups, deploys and monitoring are planned in `team-mirae/mirae-auth` docs/PLAN.md.
  - The browser reaches the API through Vercel rewrites from `musica.teammirae.com/api/*` and `/mcp` to the EC2 host, so everything stays on one origin (no CORS, first-party cookies).
  - **Risk:** MCP's Streamable HTTP keeps responses open (server-sent events). If proxying long-lived streams through Vercel rewrites proves unreliable, `/mcp` moves to its own host on EC2 (for example `mcp.musica.teammirae.com`), announced in the protected resource metadata.
- **Auth moves to mirae-auth:**
  - Sign-up and sign-in (username plus passkeys or hardware keys, recovery codes) live at auth.teammirae.com.
  - musica signs users in with OpenID Connect (code + PKCE). The musica backend holds the tokens; the browser gets an HttpOnly session cookie on musica.teammirae.com.
  - musica stores only the user's stable subject id and display username, no credentials.

## 3. Format v0 (`.musica`)

Specified in `team-mirae/musica-file`.

**Principles**

- Plain text, UTF-8, line-oriented: one bar per voice per line, so diffs are small and agents can patch it like code.
- Semantic, not visual: spelled pitches (C♯ vs D♭), exact rational durations, explicit voices. Layout hints live in a separate, optional section.
- Stable IDs for parts, staves, voices, bars, events and spanners.
- Spanners (ties, slurs, hairpins, ottavas, pedal, voltas) anchor to a start ID and an end ID.
- One canonical form: the same score always serializes to the same text. Round trips are tested.
- Prior art studied, not copied: MEI, LilyPond, Humdrum. MusicXML and MEI for import and export.

**Structure: parts, staves, voices**

- A score has parts (instruments or singers). A part has one or more staves (piano: 2, organ: 3). A staff has up to four voices.
- **SATB** is supported both ways:
  - Closed score: two staves, soprano and alto as voices 1 and 2 on the treble staff, tenor and bass as voices 1 and 2 on the bass staff.
  - Open score: four parts, one staff each.
- Voice rules: default stem direction by voice number, shared noteheads when voices meet on a unison, voice crossing allowed, notes may cross to another staff of the same part.
- Lyrics attach to a voice, with several verses, syllable hyphens and melismas.
- Each part declares its instrument, which gives its range, transposition and default sound. The validator flags notes out of range (for example, a soprano part above C6).

**Tuning**

- Tuning declarations (system, reference pitch, temperament or tonic or table, part offset) for the whole score, a part, or from a given bar. Per-note cents offsets. Nothing about tuning is inferred.

**Tempo**

- Tempo marks carry display text and a playback value separately: "Allegro" with ♩ = 132, or the text alone with a default value.
- Any beat unit, including dotted (♩. = 60) and half notes (𝅗𝅥 = 72).
- Sudden changes (a new mark), gradual changes (rit., accel., rall., with a start, an end and a target tempo) and *a tempo* / *tempo primo*.
- Metric modulation (♩ = ♩.).
- Fermatas, caesuras and breath marks, each with an optional playback length.
- Time signatures, including compound, additive (3+2+3/8) and changes mid-piece. Pickup bars.
- The tempo map is derived from the score, never stored separately, so it cannot fall out of sync.

**Also in v0**

Key signatures, clefs (including C clefs), grace notes, tuplets, ornaments, articulations, dynamics, repeats and voltas, D.C./D.S./coda, figured bass, transposing instruments, cue notes, ossias, editorial markings (brackets, critical notes).

**Fixtures:** public-domain pieces as golden files: a Bach chorale (SATB, closed score), a Mozart piano sonata movement, a Haydn string quartet excerpt, a harpsichord piece with ornaments, an orchestral page with transposing instruments.

## 4. Edit ops and the agent interface

- Every change, from a person or an agent, is a typed op (`insert_events`, `transpose`, `set_tempo`, `add_slur`, …) applied as a transaction on a known score version. The op log gives undo, history, who made each change, and offline sync.
- Agent edits arrive as **proposals**, drawn in signal orange over the score. You accept or reject them, whole or in part.
- MCP server at `musica.teammirae.com/mcp`:
  - Streamable HTTP transport, served from the musica API on EC2.
  - OAuth 2.1 as the MCP spec requires. **auth.teammirae.com is the authorization server**: MCP clients sign in there with a passkey and approve access on a consent screen. musica only validates the access tokens (issuer, audience `https://musica.teammirae.com/mcp`, expiry, scopes) and publishes OAuth Protected Resource Metadata pointing to auth.teammirae.com.
  - Tools: `list_scores`, `read` (a range of bars as `.musica` text), `apply_ops`, `propose_ops`, `validate`, `query` (search, range and voice-leading checks such as parallel fifths in SATB), `render` (SVG/PNG of a range), `perform` (the interpreted performance of a range as data; no audio, which is only generated on the user's device).
- The in-app agent panel uses the same tools, with models through Vercel AI Gateway.

## 5. Engraving v0

Our own SVG layout engine with Bravura: horizontal spacing, beaming, stems, accidentals, multiple voices per staff, collision avoidance, then whole-system line breaking. Built in stages: single staff, grand staff, SATB closed score, full orchestral score.

## 6. Audio engine (sheet to audio)

Our own engine, not a wrapper around MIDI playback. **Synthesis only: no recorded samples.** Every sound is computed from models. Openly licensed samples may be used later to tune and improve the models, never as a requirement.

**All audio is generated on the user's device.** The server never renders audio, so audio costs us no compute. Anyone who wants a different sound can export the score and use their own tools.

**Stage 1: interpretation (score → performance)**

Turns the notation into timed performance events, richer than MIDI:

- Tempo map from tempo marks, rit./accel. curves, fermatas and metric modulation.
- Repeats, voltas, D.C./D.S./coda unrolled into a playing order.
- Dynamics as continuous curves (hairpins), not only steps.
- Articulations (staccato, tenuto, accent, marcato, legato under slurs) as note length, attack and excitation (bow pressure, breath, hammer velocity).
- Ornaments realised by period conventions (trills from the upper note in Baroque music, mordents, turns, appoggiaturas). The realisation is editable.
- Grace notes before or on the beat. Arpeggiated chords.
- Pedal (sustain, una corda), string techniques (pizzicato, arco, tremolo, harmonics, con sordino, divisi), brass mutes.
- Transposing instruments sounded at concert pitch.
- **Tuning, always explicit:** declared in the score (whole score, part, or from a bar), never inferred from the key signature and never corrected. Systems: keyboard temperaments derived from tempered fifths (equal, quarter-comma meantone, Werckmeister III, Vallotti, Kirnberger III, or custom), **just intonation** with pure ratios above a declared tonic (default five-limit table or custom ratios), and free cents tables. Any reference pitch (A = 440, 415, 430, 466…). Part-wide and per-note cents offsets allow intentional mistuning. Adaptive just intonation (each chord tuned pure as it sounds) is planned, also declared explicitly. Details: [methodology/audio-tuning.md](methodology/audio-tuning.md).
- Light humanisation (timing and velocity), off by default.

Interpretation is cheap and deterministic, so it also runs on the server for agents (see Interfaces).

**Stage 2: synthesis (performance → sound)**

- DSP core in Rust, compiled to WebAssembly, run in an AudioWorklet for playback and in Web Workers for export. Playback and export use the same code, so they match.
- One technique per family:

| Family | Technique |
|---|---|
| Pipe organ, harmonium | Additive synthesis per stop, with wind and pipe-speech transients |
| Harpsichord, clavichord, harp, guitar, lute, theorbo | Plucked-string waveguides with modelled soundboard and body |
| Mallets, timpani, bells, celesta, cymbals, tam-tam | Modal synthesis (an object's resonances), plus noise for metal |
| Piano, fortepiano | Hammer–string model, string coupling, soundboard, sympathetic resonance, pedals |
| Woodwinds | Reed or air-jet model driving a modelled bore with tone holes |
| Brass | Lip model driving a bore and bell, with mutes as filters |
| Strings | Bowed-string friction model plus instrument body |
| String sections | Several varied solo models (pitch, timing and timbre spread) |
| Voices (SATB, choir) | Glottal source plus vocal-tract model, on vowels |

- **Body and room responses are modelled, not recorded:** algorithmic hall reverb, orchestral seating as default panning and depth, master limiter.
- **CPU budget is the main risk.** Mitigations:
  - Each model has a full-detail level for export and a lighter level for live playback.
  - Playback renders ahead of the playhead in workers and caches rendered audio.
  - If a device can't keep up live, playback falls back to render-then-play with a progress bar.
- **Build order:** organ and harmonium; plucked keyboards and strings; percussion; piano; solo woodwinds and brass; solo strings; sections; voices. Each family is judged against reference recordings by analysis. Those recordings never ship or enter the repo.
- **Later:** openly licensed samples (licence checked one by one) to calibrate models, optional sample layers, and loading of sample libraries users already own (SFZ).

**Instruments**

| Family | Instruments |
|---|---|
| Strings | Violin, viola, cello, double bass (solo and section) |
| Woodwinds | Piccolo, flute, alto flute, oboe, oboe d'amore, cor anglais, clarinets (B♭, A, E♭), bass clarinet, bassoon, contrabassoon, recorders |
| Brass | Horn, natural horn, trumpets (B♭, C, D, piccolo), natural trumpet, cornet, trombones (alto, tenor, bass), tuba, Wagner tuba |
| Percussion | Timpani, snare, bass drum, cymbals, triangle, tam-tam, tambourine, glockenspiel, xylophone, marimba, vibraphone, tubular bells, celesta |
| Keyboards | Piano, fortepiano, harpsichord (8′, 4′, lute stop, buff stop, two manuals), clavichord, pipe organ (stops and manuals), harmonium |
| Plucked | Harp, classical guitar, lute, theorbo |
| Voices | Soprano, alto, tenor, bass as solo and choir, sung on vowels (ah, oh, oo). Sung lyrics come later |

**Interfaces**

- Playback in the editor with a following cursor, loop, solo and mute, tempo override, and per-instrument settings (temperament, harpsichord registers, organ stops).
- Audio export rendered on the device: WAV and FLAC.
- Export for other tools, so users can make audio their own way: MIDI, plus MusicXML and MEI (phase 8).
- MCP `perform`: returns the interpreted performance of a range (playing order, timings, tempo map, dynamics, ornament realisations) as data. It runs on the server because it is cheap. MCP never returns audio.
- The in-app agent panel can play a passage to the user on their device.

## 7. Editor UI

Score view with selection and keyboard note entry, voice switching, the agent panel, a proposal view, playback controls, version history, and offline editing (IndexedDB queue that syncs the op log).

## 8. Later

Part extraction, PDF/MusicXML/MEI export, sharing, real-time collaboration, sung lyrics synthesis.
