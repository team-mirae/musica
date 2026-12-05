# Testing

| Where | Runner | Covers |
|---|---|---|
| `packages/format/src/format.test.ts` | Vitest | Parsing, validation, canonical round trips, transposition (format.md) |
| `packages/core/src/ops.test.ts` | Vitest | Edit ops and transactions (edit-ops.md) |
| `packages/engrave/src/engrave.test.ts` | Vitest | Engraving output and layout invariants (engraving.md) |
| `packages/audio/src/perform.test.ts` | Vitest | Interpretation and export (audio-interpretation.md, audio-export.md) |
| `apps/web/lib/server/sessions.test.ts` | Vitest | Sessions against the in-memory store (sessions.md) |
| `packages/format/src/*.test.ts` | Vitest | Rational arithmetic and normalisation, tuplets and dots summing exactly; key numbers, enharmonics on the line of fifths, diatonic index |
| `packages/audio/src/tuning.test.ts` | Vitest | Comma sizes; every temperament against independent published values; A4 anchoring; just intonation ratios and anchoring; explicit mistuning (offsets, wrong tonic, custom tables) and validation |
| `packages/audio/src/wasm.test.ts` | Vitest | The built `.wasm`: no imports (so it can run in an AudioWorklet), audible bounded output through the C ABI, voices freed on release |
| `packages/audio/synth/src/lib.rs` | `cargo test` | Organ spectrum, odd harmonics of the stopped flute, release, anti-aliasing, determinism, input validation |
| `docker/build.Dockerfile` | Docker | Clean install, build, typecheck and all tests on Linux with on-the-fly Rust |

## Verifying audio without listening

Synthesis tests measure the signal instead of relying on ears:

- **Goertzel algorithm:** the magnitude of one frequency in a signal. Used to check that energy is at the fundamental, that expected harmonics exist, and that no aliased energy appears.
- **Bounds and finiteness:** every sample is finite and within ±1.
- **Voice lifecycle:** a released voice stops counting as active, and the output tail is near silence.
- **Determinism:** two renders of the same events are bit-identical.

In the browser, the AudioWorklet path is checked by rendering through an `OfflineAudioContext` and measuring:

- RMS before, during and after a note;
- the first non-zero frame, which must be the scheduled frame;
- the stereo balance;
- the pitch, from zero crossings.

Listening tests remain necessary for musical quality. Each instrument family will add analysis against reference recordings (analysis only; the recordings never ship).
