import { EXAMPLES, parse } from "@musica/format";
import { describe, expect, it } from "vitest";
import { encodeMidi } from "./midi.ts";
import { compressLevel, dynamicSpan, perform } from "./perform.ts";
import { encodeWav } from "./wav.ts";

const src = (body: string, head = "time 4/4\ntempo q=60") => parse(`musica 0.1\npart p "P" instrument=organ staves=1 clefs=treble\nvoice v p\n${head}\n${body}`).score;
const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe("perform", () => {
  it("times notes from the tempo", () => {
    const p = perform(src("1 v: c4/4 d4/4 e4/2"));
    expect(p.notes.map((n) => n.start)).toEqual([0, 1, 2]);
    close(p.duration, 4);
    close(p.notes[0]!.frequency, 261.6256, 1e-3);
  });

  it("merges ties into one note", () => {
    const p = perform(src("1 v: c4/2 c4/2~\n2 v: c4/1"));
    expect(p.notes).toHaveLength(2);
    expect(p.notes[1]!.duration).toBeGreaterThan(5);
  });

  it("integrates a ritardando exactly", () => {
    // Tempo falls linearly (in rate) from q=60 to q=30 over bar 1; then q=30.
    const p = perform(src("1 v: c4/1\n2 v: c4/1", "time 4/4\ntempo q=60\nrit q=30 until 2"));
    // Bar 1 lasts ∫ ds / r(s), r from 0.25 to 0.125 whole notes per second over 1 whole note.
    close(p.barStarts.get(2)!, Math.log(0.125 / 0.25) / (0.125 - 0.25), 1e-9);
    close(p.barStarts.get(3)! - p.barStarts.get(2)!, 8);
  });

  it("adds a pause for fermatas", () => {
    const p = perform(src("1 v: c4/2'ferm d4/2"));
    close(p.notes[1]!.start, 4); // 2 s note + 2 s pause
  });

  it("applies explicit tuning, including just intonation and per-note cents", () => {
    const p = perform(src("1 v: c4/4 e4/4 g4/4 e4/4@-20", "time 4/4\ntempo q=60\ntuning just tonic=c"));
    const [c, e, g, e2] = p.notes.map((n) => n.frequency);
    close(e! / c!, 5 / 4);
    close(g! / c!, 3 / 2);
    close(e2! / e!, 2 ** (-20 / 1200));
  });

  it("shapes dynamics and hairpins", () => {
    const p = perform(src("1 v: c4/4!p d4/4!< e4/4 f4/4!.\n2 v: g4/1!f"));
    const g = p.notes.map((n) => n.gain);
    expect(g[0]).toBeLessThan(g[2]!);
    expect(g[2]).toBeLessThan(g[4]!);
  });

  it("performs the examples", () => {
    for (const ex of EXAMPLES) {
      const p = perform(parse(ex.source).score);
      expect(p.notes.length).toBeGreaterThan(10);
      expect(p.notes.every((n) => Number.isFinite(n.frequency) && n.duration > 0 && n.start >= 0)).toBe(true);
    }
  });

  it("transposes sounding pitch for transposing instruments", () => {
    const s = parse(`musica 0.1\npart cl "Cl" instrument=clarinet-bb\nvoice v cl\ntempo q=60\n1 v: d4/1`).score;
    expect(perform(s).notes[0]!.key).toBe(60); // written D4 sounds C4
  });
});

describe("export", () => {
  it("writes a valid WAV header", () => {
    const data = new Float32Array([0, 0.5, -0.5, 1]);
    const wav = encodeWav({ numberOfChannels: 1, sampleRate: 48000, length: 4, getChannelData: () => data });
    expect(new TextDecoder().decode(wav.slice(0, 4))).toBe("RIFF");
    expect(wav.length).toBe(44 + 8);
    expect(new DataView(wav.buffer).getInt16(46, true)).toBe(Math.round(0.5 * 0x7fff));
  });

  it("writes a MIDI file with one track per voice", () => {
    const midi = encodeMidi(perform(parse(EXAMPLES[0]!.source).score), "Chorale");
    expect(new TextDecoder().decode(midi.slice(0, 4))).toBe("MThd");
    expect(new DataView(midi.buffer).getUint16(10)).toBe(5); // conductor + 4 voices
  });
  it("compresses the dynamic range on request and plays as written by default", () => {
    const score = src("1 v: c4/2!ppp c4/2!fff");
    const [soft, loud] = perform(score).notes;
    close(soft!.gain, 0.15);
    close(loud!.gain, 1);
    const [cs, cl] = perform(score, { compression: 1 }).notes;
    close(cs!.gain, compressLevel(0.15, 1));
    close(cl!.gain, compressLevel(1, 1));
    expect(cs!.gain).toBeGreaterThan(0.5);
    expect(cl!.gain).toBeLessThan(0.8);
    // Order is kept: louder marks stay louder.
    expect(compressLevel(0.25, 0.5)).toBeLessThan(compressLevel(0.38, 0.5));
    expect(dynamicSpan(0)).toEqual(["ppp", "fff"]);
    expect(dynamicSpan(1)).toEqual(["mp", "f"]);
  });
});
