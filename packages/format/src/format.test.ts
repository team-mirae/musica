import { describe, expect, it } from "vitest";
import { EXAMPLES, TEMPLATES } from "./examples.ts";
import { parse, parseEvents } from "./parse.ts";
import { serialize } from "./serialize.ts";
import { validate } from "./validate.ts";
import { barLength, keyFifths, keyAt, lastBar } from "./query.ts";
import { keyNumber, pitch } from "./pitch.ts";
import { rational } from "./rational.ts";
import { parseInterval, transposePitch } from "./transpose.ts";

const errorsOf = (src: string) => {
  const { score, diagnostics } = parse(src);
  return [...diagnostics, ...validate(score)].filter((d) => d.severity === "error");
};

describe("examples and templates", () => {
  for (const ex of [...EXAMPLES, ...TEMPLATES]) {
    it(`${ex.id} parses and validates without errors`, () => {
      expect(errorsOf(ex.source)).toEqual([]);
    });
    it(`${ex.id} round-trips to identical canonical text`, () => {
      const once = serialize(parse(ex.source).score);
      expect(serialize(parse(once).score)).toBe(once);
    });
  }
  it("the examples are already canonical", () => {
    for (const ex of EXAMPLES) expect(serialize(parse(ex.source).score)).toBe(ex.source);
  });
});

describe("events", () => {
  it("parses notes, chords, rests, ties, tuplets and modifiers", () => {
    const ev = parseEvents(`fs4/8.~ <c4 e4~ g4>/4(!mf'stacc@-14"dolce" {3:2 a4/8 b4/8 c5/8)} r/16 s/4 ^d5/16 e5/4!< f5/4!.`);
    expect(ev.map((e) => e.kind)).toEqual(["note", "note", "note", "note", "note", "rest", "space", "note", "note", "note"]);
    const [first, chord, t1] = ev;
    expect(first).toMatchObject({ notes: [{ pitch: pitch("F", 1, 4), tie: true }], duration: { base: 8, dots: 1 } });
    expect(chord).toMatchObject({ slurStart: true, dynamic: "mf", articulations: ["stacc"], cents: -14, text: "dolce" });
    if (chord?.kind === "note") expect(chord.notes.map((n) => n.tie)).toEqual([false, true, false]);
    expect(t1).toMatchObject({ tuplet: { actual: 3, normal: 2, group: 0 } });
    expect(ev[4]).toMatchObject({ slurEnd: true });
    expect(ev[7]).toMatchObject({ grace: true });
  });

  it("reads flats and sharps without confusing them with F", () => {
    const ev = parseEvents("f4/4 ff4/4 fs4/4 bf3/4 css5/4 dff2/4");
    expect(ev.map((e) => (e.kind === "note" ? keyNumber(e.notes[0]!.pitch) : 0))).toEqual([65, 64, 66, 58, 74, 36]);
  });

  it("reports errors with a column", () => {
    expect(() => parseEvents("c4/3")).toThrow(/duration/);
    expect(() => parseEvents("c4/4!loud")).toThrow(/dynamic/);
    expect(() => parseEvents("{3:2 c4/8")).toThrow(/unclosed tuplet/);
  });
});

describe("validation", () => {
  const base = `musica 0.1\npart p "P" instrument=piano staves=1 clefs=treble\nvoice v p\ntime 3/4\n`;
  it("checks bar lengths", () => {
    expect(errorsOf(`${base}1 v: c4/4 d4/4`)[0]?.message).toMatch(/1\/2 of a whole note, but the bar is 3\/4/);
    expect(errorsOf(`${base}1 v: c4/2.`)).toEqual([]);
    expect(errorsOf(`${base}1 v: {3:2 c4/4 d4/4 e4/4} f4/4`)).toEqual([]);
  });
  it("checks ties", () => {
    expect(errorsOf(`${base}1 v: c4/2.~\n2 v: d4/2.`)[0]?.message).toMatch(/tie/);
    expect(errorsOf(`${base}1 v: c4/2.~\n2 v: bs3/2.`)).toEqual([]);
  });
  it("checks references", () => {
    expect(errorsOf(`${base}1 w: R`)[0]?.message).toMatch(/unknown voice/);
    expect(errorsOf(`musica 0.1\npart p "P"\nvoice v q\n1 v: R`)[0]?.message).toMatch(/unknown part/);
  });
  it("requires an explicit tonic for just intonation", () => {
    expect(errorsOf(`${base}tuning just\n1 v: R`)[0]?.message).toMatch(/tonic/);
  });
  it("warns about range without blocking", () => {
    const { score } = parse(`${base}1 v: c9/2.`);
    expect(validate(score).filter((d) => d.severity === "warning").some((d) => /range/.test(d.message))).toBe(true);
  });
});

describe("queries", () => {
  it("knows bar lengths, keys and the pickup", () => {
    const { score } = parse(EXAMPLES[1]!.source);
    expect(barLength(score, 0)).toEqual(rational(1, 4));
    expect(barLength(score, 1)).toEqual(rational(3, 4));
    expect(lastBar(score)).toBe(4);
    expect(keyFifths(keyAt(parse(EXAMPLES[0]!.source).score, 1))).toBe(1);
  });
});

describe("transposition", () => {
  it("transposes with correct spelling", () => {
    expect(transposePitch(pitch("C", 0, 4), parseInterval("M3"))).toEqual(pitch("E", 0, 4));
    expect(transposePitch(pitch("E", 0, 4), parseInterval("M3"))).toEqual(pitch("G", 1, 4));
    expect(transposePitch(pitch("C", 0, 4), parseInterval("-m3"))).toEqual(pitch("A", 0, 3));
    expect(transposePitch(pitch("F", 1, 4), parseInterval("d5"))).toEqual(pitch("C", 0, 5));
    expect(transposePitch(pitch("D", 0, 4), parseInterval("P8"))).toEqual(pitch("D", 0, 5));
    expect(() => parseInterval("P3")).toThrow();
  });
});
