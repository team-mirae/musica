/** Derived facts about a Score: bar range, bar lengths, the active key and time. */
import { compare, rational, ZERO, type Rational } from "./rational.ts";
import type { BarLine, Directive, Key, Score, TimeSignature } from "./score.ts";

export const DEFAULT_TIME: TimeSignature = { groups: [4], den: 4 };

export function firstBar(score: Score): number {
  return score.pickup ? 0 : 1;
}

export function lastBar(score: Score): number {
  let last = firstBar(score);
  for (const l of score.lines) last = Math.max(last, l.bar);
  for (const d of score.directives) last = Math.max(last, d.at.bar, d.kind === "rit" || d.kind === "accel" ? d.until - 1 : 0);
  for (const l of score.lyrics) last = Math.max(last, l.bar);
  return last;
}

const KIND_ORDER = ["key", "time", "tempo", "rit", "accel", "tuning"];

export function sortedDirectives(score: Score): Directive[] {
  return [...score.directives].sort((a, b) => a.at.bar - b.at.bar || compare(a.at.offset, b.at.offset) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

/** The time signature in force at the start of `bar`. */
export function timeAt(score: Score, bar: number): TimeSignature {
  let t = DEFAULT_TIME;
  for (const d of sortedDirectives(score)) {
    if (d.kind === "time" && d.at.bar <= bar) t = d.time;
  }
  return t;
}

export function keyAt(score: Score, bar: number): Key {
  let k: Key = "none";
  for (const d of sortedDirectives(score)) if (d.kind === "key" && d.at.bar <= bar) k = d.key;
  return k;
}

export function timeLength(t: TimeSignature): Rational {
  return rational(t.groups.reduce((a, b) => a + b, 0), t.den);
}

/** Length of a bar in whole notes: the pickup for bar 0, else its time signature. */
export function barLength(score: Score, bar: number): Rational {
  if (bar === 0 && score.pickup) return score.pickup;
  return timeLength(timeAt(score, bar));
}

/** Key signature as a count of sharps (positive) or flats (negative). */
export function keyFifths(k: Key): number {
  if (k === "none") return 0;
  const step = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 }[k.tonic.step];
  return step + 7 * k.tonic.alter - (k.mode === "minor" ? 3 : 0);
}

export function linesOf(score: Score, bar: number): BarLine[] {
  return score.lines.filter((l) => l.bar === bar);
}

export function lineOf(score: Score, bar: number, voice: string): BarLine | undefined {
  return score.lines.find((l) => l.bar === bar && l.voice === voice);
}

export function positionCompare(a: { bar: number; offset: Rational }, b: { bar: number; offset: Rational }): number {
  return a.bar - b.bar || compare(a.offset, b.offset);
}

export { ZERO };
