import { pitch } from "@musica/format";
import { describe, expect, it } from "vitest";
import { JUST_RATIOS, keyCents, keyFrequency, pitchFrequency, PYTHAGOREAN_COMMA, SYNTONIC_COMMA, TEMPERAMENTS } from "./tuning.ts";

const close = (a: number, b: number, eps = 0.01) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe("comma sizes", () => {
  it("match their textbook values", () => {
    close(PYTHAGOREAN_COMMA, 23.46);
    close(SYNTONIC_COMMA, 21.506);
  });
});

describe("temperaments", () => {
  it("equal temperament is 100 cents per semitone", () => {
    keyCents(TEMPERAMENTS.equal).forEach((c, i) => close(c, 100 * i, 1e-6));
  });

  it("quarter-comma meantone has pure major thirds C–E and a wolf G♯–E♭", () => {
    const t = keyCents(TEMPERAMENTS.meantone);
    close(t[4]! - t[0]!, 1200 * Math.log2(5 / 4));
    const wolf = t[3]! + 1200 - t[8]!; // G♯ up to E♭
    close(wolf, 737.637, 0.01);
  });

  it("Werckmeister III matches published deviations from equal temperament", () => {
    const t = keyCents(TEMPERAMENTS.werckmeister3);
    const fromEqual = t.map((c, i) => c - 100 * i);
    // C, C#, D, Eb, E, F, F#, G, G#, A, Bb, B (cents, rounded to 0.1)
    const published = [0, -9.8, -7.8, -5.9, -9.8, -2.0, -11.7, -3.9, -7.8, -11.7, -3.9, -7.8];
    fromEqual.forEach((c, i) => close(c, published[i]!, 0.1));
  });

  it("Vallotti matches published deviations from equal temperament", () => {
    const t = keyCents(TEMPERAMENTS.vallotti);
    const fromEqual = t.map((c, i) => c - 100 * i);
    const published = [0, -5.9, -3.9, -2.0, -7.8, 2.0, -7.8, -2.0, -3.9, -5.9, 0, -9.8];
    fromEqual.forEach((c, i) => close(c, published[i]!, 0.1));
  });

  it("Kirnberger III has a pure major third C–E", () => {
    const t = keyCents(TEMPERAMENTS.kirnberger3);
    close(t[4]! - t[0]!, 1200 * Math.log2(5 / 4));
  });
});

describe("frequencies", () => {
  it("anchors A4 to the reference in every temperament", () => {
    for (const id of Object.keys(TEMPERAMENTS) as (keyof typeof TEMPERAMENTS)[]) {
      close(keyFrequency(69, { referenceA4: 415, system: "tempered", temperament: id }), 415, 1e-9);
    }
  });

  it("computes equal-tempered middle C at A = 440", () => {
    close(pitchFrequency(pitch("C", 0, 4)), 261.6256, 1e-3);
    close(keyFrequency(57), 220, 1e-9);
  });
});

describe("just intonation", () => {
  const inC = { referenceA4: 440, system: "just", tonic: 0 } as const;
  const inA = { referenceA4: 440, system: "just", tonic: 9 } as const;

  it("anchors the tonic at its equal-tempered frequency", () => {
    close(keyFrequency(60, inC), 261.6256, 1e-3);
    close(keyFrequency(69, inA), 440, 1e-9);
  });

  it("tunes the triad on the tonic pure", () => {
    const c = keyFrequency(60, inC);
    expect(keyFrequency(64, inC) / c).toBeCloseTo(5 / 4, 12);
    expect(keyFrequency(67, inC) / c).toBeCloseTo(3 / 2, 12);
  });

  it("repeats the same ratios in every octave and key", () => {
    expect(keyFrequency(76, inC) / keyFrequency(72, inC)).toBeCloseTo(5 / 4, 12);
    expect(keyFrequency(73, inA) / keyFrequency(69, inA)).toBeCloseTo(5 / 4, 12);
    expect(JUST_RATIOS).toHaveLength(12);
  });

  it("puts keys below the tonic in the octave below", () => {
    // B3 with tonic C is the major seventh above C3.
    close(keyFrequency(59, inC), (261.6256 / 2) * (15 / 8), 1e-3);
  });
});

describe("explicit and intentional mistuning", () => {
  it("applies a part offset and a per-note offset", () => {
    const flat = { referenceA4: 440, system: "tempered", temperament: "equal", offsetCents: -20 } as const;
    close(keyFrequency(69, flat), 440 * 2 ** (-20 / 1200), 1e-9);
    close(keyFrequency(69, flat, 20), 440, 1e-9);
  });

  it("tunes just intonation to whatever tonic is declared, even the wrong one", () => {
    const inEb = { referenceA4: 440, system: "just", tonic: 3 } as const;
    // C–E is no longer a pure third when the declared tonic is E♭.
    const third = keyFrequency(64, inEb) / keyFrequency(60, inEb);
    expect(Math.abs(third - 5 / 4)).toBeGreaterThan(1e-3);
  });

  it("accepts custom ratio tables", () => {
    const septimal = [...JUST_RATIOS];
    septimal[10] = 7 / 4;
    const t = { referenceA4: 440, system: "just", tonic: 0, ratios: septimal } as const;
    expect(keyFrequency(70, t) / keyFrequency(60, t)).toBeCloseTo(7 / 4, 12);
  });

  it("accepts free cents tables, including detuned unisons", () => {
    const cents = [0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100].map((c, i) => (i === 7 ? c + 15 : c));
    const t = { referenceA4: 440, system: "cents", anchor: 0, cents } as const;
    expect(keyFrequency(67, t) / keyFrequency(60, t)).toBeCloseTo(2 ** (715 / 1200), 12);
  });

  it("accepts custom temperaments", () => {
    const pythagorean = { id: "pythagorean", name: "Pythagorean", fifths: [0, 0, 0, 0, 0, 0, 0, 0, null, 0, 0, 0] };
    const t = { referenceA4: 440, system: "tempered", temperament: pythagorean } as const;
    expect(keyFrequency(76, t) / keyFrequency(69, t)).toBeCloseTo(3 / 2, 12);
  });

  it("rejects malformed tables", () => {
    expect(() => keyFrequency(60, { referenceA4: 440, system: "cents", anchor: 0, cents: [0] })).toThrow();
    expect(() => keyFrequency(60, { referenceA4: 0, system: "tempered", temperament: "equal" })).toThrow();
  });
});
