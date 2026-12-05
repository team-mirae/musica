# Audio: engine architecture

## Where audio is made

Only on the user's device. The server never renders audio, so audio costs us no compute. Users who want a different sound can export (MIDI now; MusicXML and MEI later) and use their own tools. The MCP server exposes the interpreted performance as data, never as audio.

## Two stages

1. **Interpretation** (TypeScript, `packages/audio/src`): score → timed performance events. Covers tempo maps, repeats, dynamics curves, articulations, ornaments and tuning. Its output contains frequencies in hertz, so tuning is fully decided here. Implemented: tuning (audio-tuning.md) and the full score interpretation (audio-interpretation.md).
2. **Synthesis** (Rust → WebAssembly, `packages/audio/synth`): events → stereo audio. No samples: every sound is computed by a model. So far, the pipe organ is implemented (audio-organ.md).

## The engine's interface (C ABI)

| Function | Purpose |
|---|---|
| `musica_engine_new(sample_rate) → *Engine` | Creates an engine |
| `musica_note_on(engine, frequency_hz, stops, pan, expression) → id` | Starts a voice. `expression` (0–1.5) is the dynamic level (the organ's swell box). Returns 0 if the frequency is not a positive finite number |
| `musica_note_off(engine, id)` | Releases a voice; it is freed once its release has decayed below −80 dB |
| `musica_render(engine, frames) → *f32` | Renders up to 4096 frames of interleaved stereo; the pointer is valid until the next call |
| `musica_active_voices(engine) → u32` | Number of sounding voices |
| `musica_engine_free(engine)` | Frees the engine |

The module has no imports (no wasm-bindgen; see build.md), so it can be instantiated synchronously inside an AudioWorklet.

## Live playback: AudioWorklet

`packages/audio/worklet/synth-worklet.js` is the audio-thread side; `src/engine.ts` (`Synth`) is the main-thread side.

1. `Synth.create` fetches the `.wasm` bytes on the main thread, loads the worklet module, and creates an `AudioWorkletNode` with the bytes in `processorOptions`. The processor compiles and instantiates the module synchronously in its constructor, which the audio thread allows.
2. The processor posts `ready`; `create` resolves only after that, so the first notes are never sent to an engine that doesn't exist yet.
3. Notes are sent as batches `{ seq, events }` over the node's `MessagePort`, timed in context seconds (`at`). The processor converts `at` to an absolute sample frame and keeps a queue sorted by frame (stable, so same-frame events keep their order). It acknowledges each batch (`ack` with the same `seq`); `Synth.flush()` waits for all acknowledgements.
4. **Sample-accurate scheduling:** in `process()`, the 128-frame render quantum is split at every event boundary. The engine renders up to the event's frame, the event is applied, and rendering continues. Measured in Chrome, a note scheduled at 0.25 s starts at exactly frame 12000 at 48 kHz.
5. `panic` releases every voice and clears the queue.

## Export: offline rendering

`renderOffline(notes, seconds, assets)` uses an `OfflineAudioContext` with the same worklet and engine, so exported audio comes from exactly the code used for playback. It renders faster than real time where the device allows.

All events go to the processor in `processorOptions.events`, not over the port. An offline render can finish before any port message is delivered; we observed silent renders when events were posted after creation.

## Determinism

The engine's only randomness (wind, speech noise) comes from a fixed-seed xorshift32 generator. The same events always produce the same samples (tested), and the build itself is byte-reproducible (build.md). Humanisation, when added, will also be seeded and stored with the score.

## Master stage

Voices are summed, then passed through `tanh` per sample: a gentle saturation that cannot exceed ±1, instead of hard clipping. A proper limiter and an algorithmic hall reverb come with the mixing work in the plan.
