import { describe, expect, it } from "vitest";
import { add, compare, noteValue, rational, sub, toString, tuplet } from "./rational.ts";

describe("rational", () => {
  it("reduces to lowest terms with a positive denominator", () => {
    expect(rational(2, 4)).toEqual({ num: 1, den: 2 });
    expect(rational(3, -6)).toEqual({ num: -1, den: 2 });
    expect(rational(0, 5)).toEqual({ num: 0, den: 1 });
  });

  it("rejects zero denominators and non-integers", () => {
    expect(() => rational(1, 0)).toThrow();
    expect(() => rational(0.5, 1)).toThrow();
  });

  it("keeps triplets exact across a bar", () => {
    const eighthTriplet = tuplet(noteValue(8), 3, 2);
    expect(toString(eighthTriplet)).toBe("1/12");
    let bar = rational(0);
    for (let i = 0; i < 12; i++) bar = add(bar, eighthTriplet);
    expect(bar).toEqual(rational(1));
  });

  it("computes dotted values", () => {
    expect(noteValue(4, 1)).toEqual(rational(3, 8));
    expect(noteValue(4, 2)).toEqual(rational(7, 16));
    expect(noteValue(1)).toEqual(rational(1));
  });

  it("orders values", () => {
    expect(compare(rational(1, 3), rational(1, 4))).toBeGreaterThan(0);
    expect(sub(rational(3, 4), rational(1, 4))).toEqual(rational(1, 2));
  });
});
