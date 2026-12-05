import { EXAMPLES, parse, serialize, TEMPLATES } from "@musica/format";
import { describe, expect, it } from "vitest";
import { applyOps, changedBars, OpError } from "./ops.ts";

const piano = parse(TEMPLATES[0]!.source).score;
const chorale = parse(EXAMPLES[0]!.source).score;

describe("applyOps", () => {
  it("writes bar lines and reports changed bars", () => {
    const r = applyOps(piano, [{ op: "write", text: "2 rh: c5/4 d5/4 e5/4 f5/4\n2 lh: <c3 g3>/1" }]);
    expect(r.changedBars).toEqual([2]);
    expect(r.source).toContain("2 rh: c5/4 d5/4 e5/4 f5/4");
  });

  it("rejects the whole transaction if any result is invalid", () => {
    expect(() => applyOps(piano, [{ op: "write", text: "2 rh: c5/4" }])).toThrow(OpError);
    expect(() => applyOps(piano, [{ op: "write", text: "1 rh: c5/1" }, { op: "write", text: "2 xx: R" }])).toThrow(/unknown voice/);
  });

  it("places directives and refuses unplaced ones in write", () => {
    const r = applyOps(piano, [{ op: "write", text: "at 3 tempo q=60 \"Adagio\"" }]);
    expect(r.source).toContain('at 3 tempo q=60 "Adagio"');
    expect(() => applyOps(piano, [{ op: "write", text: "tempo q=60" }])).toThrow(/position/);
  });

  it("deletes a bar line with an empty write", () => {
    const r = applyOps(piano, [{ op: "write", text: "2 rh:" }]);
    expect(r.source).not.toContain("2 rh:");
  });

  it("updates the header", () => {
    const r = applyOps(piano, [{ op: "header", text: 'title "Sonata"\ntempo q=120 "Allegro"\npart vn "Violin" instrument=violin\nvoice v vn' }]);
    expect(r.source).toContain('title "Sonata"');
    expect(r.source).toContain('tempo q=120 "Allegro"');
    expect(r.source).not.toContain("tempo q=80");
    expect(r.score.parts.map((p) => p.id)).toEqual(["pno", "vn"]);
  });

  it("inserts and removes bars, shifting what follows", () => {
    const ins = applyOps(chorale, [{ op: "insert_bars", before: 3, count: 2 }]);
    expect(ins.source).toContain("5 S: d5/4!<");
    const rem = applyOps(ins.score, [{ op: "remove_bars", from: 3, to: 4 }]);
    expect(rem.source).toBe(serialize(chorale));
  });

  it("transposes with spelling", () => {
    const r = applyOps(chorale, [{ op: "transpose", from: 1, to: 1, interval: "M2", voices: ["S"] }]);
    expect(r.source).toContain("1 S: e5/4!mf fs5/4 gs5/4 a5/4");
  });

  it("removes voices and parts", () => {
    const r = applyOps(chorale, [{ op: "remove_voice", voice: "A" }]);
    expect(r.score.voices.map((v) => v.id)).toEqual(["S", "T", "B"]);
    expect(() => applyOps(chorale, [{ op: "remove_part", part: "nope" }])).toThrow();
  });
});

describe("changedBars", () => {
  it("finds bars whose text differs", () => {
    expect(changedBars("1 v: R\n2 v: R\n", "1 v: R\n2 v: c4/1\nat 3 tempo q=60\n3 v: R\n")).toEqual([2, 3]);
  });
});
