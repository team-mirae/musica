/**
 * Main-thread side of the synthesis engine.
 *
 * Loads the WebAssembly module and the AudioWorklet, and sends timed note
 * events. Works with an AudioContext for live playback and with an
 * OfflineAudioContext for export, so exported audio is rendered by exactly
 * the same code as playback. Audio is only ever generated on the user's
 * device. See docs/methodology/audio-engine-architecture.md.
 */

/** Organ stops, as bits of the registration mask. */
export const ORGAN_STOPS = {
  principal8: 1 << 0,
  stoppedFlute8: 1 << 1,
  octave4: 1 << 2,
  fifteenth2: 1 << 3,
} as const;

export interface NoteOptions {
  /** Context time in seconds. Defaults to now. */
  readonly at?: number;
  /** Registration mask from ORGAN_STOPS. */
  readonly stops?: number;
  /** -1 (left) to 1 (right). Defaults to the organ pipe layout for the key. */
  readonly pan?: number;
  /** Expression 0–1.5 (dynamics). On the organ, the swell-box level. Default 1. */
  readonly gain?: number;
}

type EngineEvent =
  | { type: "on"; id: number; at: number; frequency: number; stops: number; pan: number; gain: number }
  | { type: "off"; id: number; at: number }
  | { type: "panic"; at: number };

/**
 * Stereo position of an organ pipe. Organ builders split each rank into a
 * "C side" and a "C♯ side" (alternate semitones on opposite sides of the
 * case), with the largest pipes toward the outside.
 */
export function pipePan(key: number): number {
  const side = key % 2 === 0 ? -1 : 1;
  const size = 1 - Math.min(Math.max((key - 36) / 60, 0), 1); // larger pipes (lower keys) further out
  return side * (0.15 + 0.55 * size);
}

export interface SynthAssets {
  /** URL of musica-synth.wasm. */
  readonly wasmUrl: string;
  /** URL of synth-worklet.js. */
  readonly workletUrl: string;
}

export class Synth {
  readonly node: AudioWorkletNode;
  private nextId = 1;
  private seq = 0;
  private readonly acks = new Map<number, () => void>();

  private constructor(
    readonly context: BaseAudioContext,
    node: AudioWorkletNode,
  ) {
    this.node = node;
    node.port.addEventListener("message", (e: MessageEvent<{ type: string; seq?: number }>) => {
      if (e.data.type === "ack" && e.data.seq !== undefined) {
        this.acks.get(e.data.seq)?.();
        this.acks.delete(e.data.seq);
      }
    });
  }

  /**
   * Creates the engine and waits until the audio thread has instantiated the
   * WebAssembly module, so the first notes are never lost.
   */
  static async create(context: BaseAudioContext, assets: SynthAssets): Promise<Synth> {
    const [wasm] = await Promise.all([
      fetch(assets.wasmUrl).then((r) => {
        if (!r.ok) throw new Error(`could not load ${assets.wasmUrl}: ${r.status}`);
        return r.arrayBuffer();
      }),
      context.audioWorklet.addModule(assets.workletUrl),
    ]);
    const node = new AudioWorkletNode(context, "musica-synth", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { wasm },
    });
    const ready = new Promise<void>((resolve) => {
      const onReady = (e: MessageEvent<{ type: string }>) => {
        if (e.data.type === "ready") {
          node.port.removeEventListener("message", onReady);
          resolve();
        }
      };
      node.port.addEventListener("message", onReady);
    });
    node.port.start();
    node.connect(context.destination);
    const synth = new Synth(context, node);
    await ready;
    return synth;
  }

  /** Sends events; resolves once the audio thread has queued them. */
  private send(events: EngineEvent[]): Promise<void> {
    const seq = ++this.seq;
    const done = new Promise<void>((resolve) => this.acks.set(seq, resolve));
    this.node.port.postMessage({ seq, events });
    return done;
  }

  /** Resolves once every event sent so far has reached the audio thread. */
  flush(): Promise<void> {
    return this.send([]);
  }

  /** Starts a note at a frequency in hertz (tuning is decided by the caller). Returns its id. */
  noteOn(frequency: number, key: number, options: NoteOptions = {}): number {
    const id = this.nextId++;
    void this.send([
      {
        type: "on",
        id,
        at: options.at ?? this.context.currentTime,
        frequency,
        stops: options.stops ?? ORGAN_STOPS.principal8,
        pan: options.pan ?? pipePan(key),
        gain: options.gain ?? 1,
      },
    ]);
    return id;
  }

  noteOff(id: number, at = this.context.currentTime) {
    void this.send([{ type: "off", id, at }]);
  }

  /** Schedules a note with a known length. */
  play(frequency: number, key: number, duration: number, options: NoteOptions = {}): number {
    const at = options.at ?? this.context.currentTime;
    const id = this.noteOn(frequency, key, { ...options, at });
    this.noteOff(id, at + duration);
    return id;
  }

  /** Releases every sounding note and clears scheduled events. */
  panic() {
    void this.send([{ type: "panic", at: 0 }]);
  }
}

export interface ScheduledNote {
  readonly frequency: number;
  readonly key: number;
  /** Start in seconds from the beginning of the render. */
  readonly at: number;
  readonly duration: number;
  readonly stops?: number;
  readonly pan?: number;
  readonly gain?: number;
}

/**
 * Renders notes to an AudioBuffer on the user's device, faster than real
 * time, with the same WebAssembly engine used for playback. Events go to the
 * audio thread with the processor's options, before rendering starts.
 */
export async function renderOffline(
  notes: readonly ScheduledNote[],
  seconds: number,
  assets: SynthAssets,
  sampleRate = 48_000,
): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const [wasm] = await Promise.all([fetch(assets.wasmUrl).then((r) => r.arrayBuffer()), context.audioWorklet.addModule(assets.workletUrl)]);
  const events: EngineEvent[] = [];
  notes.forEach((n, i) => {
    const id = i + 1;
    events.push({ type: "on", id, at: n.at, frequency: n.frequency, stops: n.stops ?? ORGAN_STOPS.principal8, pan: n.pan ?? pipePan(n.key), gain: n.gain ?? 1 });
    events.push({ type: "off", id, at: n.at + n.duration });
  });
  const node = new AudioWorkletNode(context, "musica-synth", {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    processorOptions: { wasm, events },
  });
  node.connect(context.destination);
  return context.startRendering();
}
