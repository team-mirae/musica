import { describe, expect, it } from "vitest";
import { diatonicIndex, fifths, keyClass, keyNumber, pitch } from "./pitch.ts";

describe("pitch", () => {
  it("maps to MIDI key numbers", () => {
    expect(keyNumber(pitch("C", 0, 4))).toBe(60);
    expect(keyNumber(pitch("A", 0, 4))).toBe(69);
    expect(keyNumber(pitch("B", 1, 3))).toBe(60);
    expect(keyNumber(pitch("C", -1, 4))).toBe(59);
  });

  it("keeps enharmonic spellings apart on the line of fifths", () => {
    const cs = pitch("C", 1);
    const db = pitch("D", -1);
    expect(keyClass(cs)).toBe(keyClass(db));
    expect(fifths(cs)).toBe(7);
    expect(fifths(db)).toBe(-5);
    expect(fifths(cs) - fifths(db)).toBe(12);
  });

  it("counts diatonic steps for staff positions", () => {
    expect(diatonicIndex(pitch("C", 0, 4))).toBe(28);
    expect(diatonicIndex(pitch("B", 1, 3))).toBe(27);
  });
});
