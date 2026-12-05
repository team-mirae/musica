// Checks the WebAssembly build itself through the same C ABI the AudioWorklet uses.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

interface Exports {
  memory: WebAssembly.Memory;
  musica_engine_new(sampleRate: number): number;
  musica_note_on(engine: number, frequency: number, stops: number, pan: number, expression: number): number;
  musica_note_off(engine: number, id: number): void;
  musica_render(engine: number, frames: number): number;
  musica_active_voices(engine: number): number;
}

describe("wasm build", () => {
  const bytes = readFileSync(join(import.meta.dirname, "../dist/musica-synth.wasm"));
  const module = new WebAssembly.Module(bytes);

  it("needs no imports, so it can run inside an AudioWorklet", () => {
    expect(WebAssembly.Module.imports(module)).toEqual([]);
  });

  it("renders audible, bounded stereo audio and frees voices on release", () => {
    const x = new WebAssembly.Instance(module, {}).exports as unknown as Exports;
    const engine = x.musica_engine_new(48_000);
    const id = x.musica_note_on(engine, 440, 1, 0, 1);
    expect(id).toBeGreaterThan(0);
    let peak = 0;
    for (let i = 0; i < 100; i++) {
      const ptr = x.musica_render(engine, 128);
      for (const s of new Float32Array(x.memory.buffer, ptr, 256)) peak = Math.max(peak, Math.abs(s));
    }
    expect(peak).toBeGreaterThan(0.01);
    expect(peak).toBeLessThanOrEqual(1);
    x.musica_note_off(engine, id);
    for (let i = 0; i < 400; i++) x.musica_render(engine, 128);
    expect(x.musica_active_voices(engine)).toBe(0);
  });
});
