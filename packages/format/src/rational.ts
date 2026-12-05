/**
 * Exact rational numbers for musical time.
 *
 * Durations and positions in a score are always exact fractions of a whole
 * note (a quarter note is 1/4, a triplet eighth is 1/12). Floating point is
 * never used for musical time, so bar lengths add up exactly and tuplets
 * never drift. See docs/methodology/format-time-and-pitch.md.
 */
export interface Rational {
  readonly num: number;
  readonly den: number;
}

function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b !== 0) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

/** Builds a rational in lowest terms with a positive denominator. */
export function rational(num: number, den = 1): Rational {
  if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den)) {
    throw new RangeError(`rational parts must be safe integers, got ${num}/${den}`);
  }
  if (den === 0) throw new RangeError("rational denominator cannot be zero");
  const sign = den < 0 ? -1 : 1;
  const g = gcd(num, den) || 1;
  return { num: (sign * num) / g, den: (sign * den) / g };
}

export const ZERO = rational(0);

export function add(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function sub(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function mul(a: Rational, b: Rational): Rational {
  return rational(a.num * b.num, a.den * b.den);
}

export function div(a: Rational, b: Rational): Rational {
  if (b.num === 0) throw new RangeError("division by zero");
  return rational(a.num * b.den, a.den * b.num);
}

/** Negative if a < b, zero if equal, positive if a > b. */
export function compare(a: Rational, b: Rational): number {
  return a.num * b.den - b.num * a.den;
}

export function equals(a: Rational, b: Rational): boolean {
  return a.num === b.num && a.den === b.den;
}

/** Only for output (audio timing, layout); never feed the result back into musical time. */
export function toNumber(a: Rational): number {
  return a.num / a.den;
}

export function toString(a: Rational): string {
  return a.den === 1 ? `${a.num}` : `${a.num}/${a.den}`;
}

/**
 * Duration of a written note value with dots, as a fraction of a whole note.
 * `base` is the denominator of the note value: 1 whole, 2 half, 4 quarter...
 * Each dot adds half of the previous addition: a dotted quarter is 3/8.
 */
export function noteValue(base: number, dots = 0): Rational {
  if (!Number.isInteger(Math.log2(base))) {
    throw new RangeError(`note value must be a power of two, got ${base}`);
  }
  // value * (2 - 1/2^dots) = (2^(dots+1) - 1) / (base * 2^dots)
  return rational(2 ** (dots + 1) - 1, base * 2 ** dots);
}

/** Scales a duration by a tuplet ratio: a triplet is `tuplet(d, 3, 2)` (3 in the time of 2). */
export function tuplet(d: Rational, actual: number, normal: number): Rational {
  return mul(d, rational(normal, actual));
}
