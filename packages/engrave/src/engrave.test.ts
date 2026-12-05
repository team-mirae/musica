import { EXAMPLES, parse } from "@musica/format";
import { describe, expect, it } from "vitest";
import { beamGroup } from "./engrave.ts";
import { engrave } from "./engrave.ts";

const count = (svg: string, cp: number) => svg.split(String.fromCodePoint(cp)).length - 1;

describe("engrave", () => {
  const chorale = parse(EXAMPLES[0]!.source).score;

  it("draws one notehead per written note and a box per bar", () => {
    const r = engrave(chorale, { width: 900 });
    const notes = chorale.lines.flatMap((l) => l.events).reduce((n, e) => n + (e.kind === "note" ? e.notes.length : 0), 0);
    expect(count(r.svg, 0xe0a4) + count(r.svg, 0xe0a3) + count(r.svg, 0xe0a2)).toBe(notes);
    expect(r.bars.map((b) => b.bar)).toEqual([1, 2, 3, 4]);
    expect(r.svg.startsWith("<svg")).toBe(true);
  });

  it("draws lyrics, fermatas and the tempo mark", () => {
    const { svg } = engrave(chorale);
    for (const w of ["Now", "morn", "joy.", "Andante", "= 72"]) expect(svg).toContain(w);
    expect(count(svg, 0xe4c0) + count(svg, 0xe4c1)).toBe(8);
  });

  it("highlights proposed bars in signal orange", () => {
    expect(engrave(chorale, { highlightBars: new Set([2]) }).svg).toContain("#FF5A36");
    expect(engrave(chorale).svg).not.toContain("#FF5A36");
  });

  it("engraves a range of bars", () => {
    expect(engrave(chorale, { from: 2, to: 3 }).bars.map((b) => b.bar)).toEqual([2, 3]);
  });

  it("breaks long scores into systems that fit the width", () => {
    const long = parse(`musica 0.1\npart p "P" instrument=piano staves=1 clefs=treble\nvoice v p\n${Array.from({ length: 40 }, (_, i) => `${i + 1} v: c5/8 d5/8 e5/8 f5/8 g5/8 a5/8 b5/8 c6/8`).join("\n")}`).score;
    const r = engrave(long, { width: 800, sp: 8 });
    expect(new Set(r.bars.map((b) => b.y)).size).toBeGreaterThan(4);
    for (const b of r.bars) expect(b.x + b.width).toBeLessThanOrEqual(800);
  });

  it("groups beams by beat", () => {
    expect(beamGroup({ groups: [6], den: 8 })).toBe(3 / 8);
    expect(beamGroup({ groups: [4], den: 4 })).toBe(1 / 4);
  });
});
