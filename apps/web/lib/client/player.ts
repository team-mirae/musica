/**
 * Score playback in the browser: interpretation (perform) feeds the
 * WebAssembly synthesis engine through the AudioWorklet. All audio is made on
 * this device.
 */
import { encodeWav, perform, renderOffline, Synth, type Performance } from "@musica/audio";
import type { Score } from "@musica/format";
import { AUDIO_ASSETS } from "@/lib/audio-assets.generated";

export class Player {
  private synth: Promise<Synth> | null = null;
  private context: AudioContext | null = null;
  private startedAt = 0;
  private perf: Performance | null = null;
  private raf = 0;

  /** Plays from a bar. onBar is called with the bar under the playhead, then null at the end. */
  async play(score: Score, fromBar: number, tempoScale: number, onBar: (bar: number | null) => void, compression = 0) {
    this.stop(onBar, false);
    if (!this.context) this.context = new AudioContext({ latencyHint: "interactive" });
    if (!this.synth) this.synth = Synth.create(this.context, AUDIO_ASSETS);
    const synth = await this.synth;
    await this.context.resume();
    const perf = perform(score, { from: fromBar, tempoScale, compression });
    this.perf = perf;
    const t0 = this.context.currentTime + 0.12;
    this.startedAt = t0;
    for (const n of perf.notes) synth.play(n.frequency, n.key, n.duration, { at: t0 + n.start, stops: n.stops, pan: n.pan, gain: n.gain });
    const tick = () => {
      if (!this.context || this.perf !== perf) return;
      const t = this.context.currentTime - this.startedAt;
      if (t > perf.duration + 0.3) {
        onBar(null);
        this.perf = null;
        return;
      }
      let bar = fromBar;
      for (const [b, s] of perf.barStarts) if (s <= t && b > bar) bar = b;
      onBar(bar);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(onBar?: (bar: number | null) => void, notify = true) {
    cancelAnimationFrame(this.raf);
    this.perf = null;
    void this.synth?.then((s) => s.panic());
    if (notify) onBar?.(null);
  }
}

/** Renders the whole score to a WAV file on this device, faster than real time. */
export async function renderWav(score: Score, tempoScale = 1, compression = 0): Promise<Blob> {
  const perf = perform(score, { tempoScale, compression });
  const notes = perf.notes.map((n) => ({ frequency: n.frequency, key: n.key, at: n.start + 0.05, duration: n.duration, stops: n.stops, pan: n.pan, gain: n.gain }));
  const buffer = await renderOffline(notes, perf.duration + 1.5, AUDIO_ASSETS);
  return new Blob([encodeWav(buffer) as BlobPart], { type: "audio/wav" });
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
