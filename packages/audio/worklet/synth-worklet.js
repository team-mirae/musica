// musica synth AudioWorklet processor.
//
// Runs the WebAssembly synthesis engine on the audio thread. The main thread
// sends timed note events; this processor applies each one at its exact
// sample frame by splitting the 128-frame render quantum at event
// boundaries (sample-accurate scheduling).
// See docs/methodology/audio-engine-architecture.md.

class MusicaSynthProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const bytes = options.processorOptions.wasm;
    const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes), {});
    this.x = instance.exports;
    this.engine = this.x.musica_engine_new(sampleRate);
    this.queue = [];
    this.ids = new Map();
    // Events known before rendering starts (offline export) arrive with the
    // options, so none can be missed by a render that outruns the message port.
    this.enqueue(options.processorOptions.events ?? []);
    this.port.onmessage = (e) => {
      this.enqueue(e.data.events);
      this.port.postMessage({ type: "ack", seq: e.data.seq });
    };
    this.port.postMessage({ type: "ready" });
  }

  enqueue(events) {
    for (const ev of events) {
      ev.frame = Math.max(0, Math.round(ev.at * sampleRate));
      this.queue.push(ev);
    }
    // Stable sort keeps events on the same frame in the order they were sent.
    this.queue.sort((a, b) => a.frame - b.frame);
  }

  apply(ev) {
    if (ev.type === "on") {
      this.ids.set(ev.id, this.x.musica_note_on(this.engine, ev.frequency, ev.stops, ev.pan, ev.gain ?? 1));
    } else if (ev.type === "off") {
      const id = this.ids.get(ev.id);
      if (id !== undefined) {
        this.x.musica_note_off(this.engine, id);
        this.ids.delete(ev.id);
      }
    } else if (ev.type === "panic") {
      for (const id of this.ids.values()) this.x.musica_note_off(this.engine, id);
      this.ids.clear();
      this.queue.length = 0;
    }
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    const left = out[0];
    const right = out[1] ?? out[0];
    const n = left.length;
    let pos = 0;
    while (pos < n) {
      while (this.queue.length && this.queue[0].frame <= currentFrame + pos) this.apply(this.queue.shift());
      const next = this.queue.length ? Math.min(n, this.queue[0].frame - currentFrame) : n;
      const len = next - pos;
      if (len > 0) {
        const ptr = this.x.musica_render(this.engine, len);
        const buf = new Float32Array(this.x.memory.buffer, ptr, len * 2);
        for (let i = 0; i < len; i++) {
          left[pos + i] = buf[2 * i];
          right[pos + i] = buf[2 * i + 1];
        }
      }
      pos = next;
    }
    return true;
  }
}

registerProcessor("musica-synth", MusicaSynthProcessor);
