# musica documentation

- [PLAN.md](PLAN.md): what we are building and in what order.
- [../brand/README.md](../brand/README.md): name, mark, colours, type, voice.

## Methodology

Every method used in musica is documented here in enough detail to reproduce it.

| Page | Covers |
|---|---|
| [build.md](methodology/build.md) | Monorepo, toolchains, the Rust → WebAssembly pipeline, reproducible builds, the Docker clean-room check, deployment builds |
| [format-time-and-pitch.md](methodology/format-time-and-pitch.md) | Exact rational time, spelled pitch, key numbers, the line of fifths |
| [audio-tuning.md](methodology/audio-tuning.md) | Reference pitch, temperaments derived from fifths, just intonation, explicit tuning and intentional mistuning |
| [audio-engine-architecture.md](methodology/audio-engine-architecture.md) | Interpretation and synthesis stages, the C ABI, the AudioWorklet, sample-accurate scheduling, offline rendering, determinism |
| [audio-organ.md](methodology/audio-organ.md) | Pipe organ by additive synthesis: stops, speech, wind, release, panning |
| [pwa.md](methodology/pwa.md) | Manifest, icons, service worker caching strategies, headers, offline behaviour, footer watermark |
| [testing.md](methodology/testing.md) | What is tested where, and how audio is verified without listening |
