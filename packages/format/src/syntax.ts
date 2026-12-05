/** Shared lexical helpers for the .musica text format. */
import { pitch, type Pitch, type Step } from "./pitch.ts";
import { noteValue, rational, toString as ratToString, tuplet as tupletOf, type Rational, ZERO } from "./rational.ts";
import type { Duration, MusicEvent } from "./score.ts";

export const VERSION = "0.1";
export const ID = /^[A-Za-z][A-Za-z0-9_-]*$/;

const ALTER_TEXT: Record<string, number> = { "": 0, n: 0, s: 1, ss: 2, f: -1, ff: -2 };
const TEXT_ALTER: Record<number, string> = { 0: "", 1: "s", 2: "ss", [-1]: "f", [-2]: "ff" };

/** Parses "c4", "fs5", "bf3", "eff2", "cn4" (explicit natural), octave may be negative. */
export function parsePitch(text: string): Pitch {
  const m = /^([a-g])(ss|s|ff|f|n)?(-?\d)$/.exec(text);
  if (!m) throw new SyntaxError(`invalid pitch "${text}" (examples: c4, fs5, bf3)`);
  return pitch(m[1]!.toUpperCase() as Step, ALTER_TEXT[m[2] ?? ""]!, Number(m[3]));
}

export function pitchText(p: Pitch): string {
  return `${p.step.toLowerCase()}${TEXT_ALTER[p.alter]}${p.octave}`;
}

/** Pitch class without octave: "c", "fs", "bf". Returned with octave 4. */
export function parsePitchClass(text: string): Pitch {
  return parsePitch(`${text}4`);
}

export function pitchClassText(p: Pitch): string {
  return `${p.step.toLowerCase()}${TEXT_ALTER[p.alter]}`;
}

const BASES = new Set([1, 2, 4, 8, 16, 32, 64]);

/** Parses the part after "/": "4", "8.", "2..". */
export function parseDuration(text: string): Duration {
  const m = /^(\d+)(\.*)$/.exec(text);
  if (!m || !BASES.has(Number(m[1]))) throw new SyntaxError(`invalid duration "/${text}" (use 1, 2, 4, 8, 16, 32 or 64, with dots)`);
  return { base: Number(m[1]), dots: m[2]!.length };
}

export function durationText(d: Duration): string {
  return `${d.base}${".".repeat(d.dots)}`;
}

/** Tempo units: w h q e s (whole … sixteenth), optionally dotted: "q." */
const UNIT_BASE: Record<string, number> = { w: 1, h: 2, q: 4, e: 8, s: 16 };
const BASE_UNIT: Record<number, string> = { 1: "w", 2: "h", 4: "q", 8: "e", 16: "s" };

export function parseUnit(text: string): Duration {
  const m = /^([whqes])(\.*)$/.exec(text);
  if (!m) throw new SyntaxError(`invalid tempo unit "${text}" (w, h, q, e, s, optionally dotted: q.)`);
  return { base: UNIT_BASE[m[1]!]!, dots: m[2]!.length };
}

export function unitText(d: Duration): string {
  return `${BASE_UNIT[d.base]}${".".repeat(d.dots)}`;
}

export function durationValue(d: Duration): Rational {
  return noteValue(d.base, d.dots);
}

/** Time the event takes in the bar, in whole notes. Grace notes take none. */
export function eventLength(e: MusicEvent, barLength: Rational): Rational {
  if (e.kind === "barRest") return barLength;
  if (e.kind === "note" && e.grace) return ZERO;
  const v = durationValue(e.duration);
  return e.tuplet ? tupletOf(v, e.tuplet.actual, e.tuplet.normal) : v;
}

/** "1/4" or "3/8" or "1" as a rational number of whole notes. */
export function parseFraction(text: string): Rational {
  const m = /^(\d+)(?:\/(\d+))?$/.exec(text);
  if (!m) throw new SyntaxError(`invalid fraction "${text}" (examples: 1/4, 3/8)`);
  return rational(Number(m[1]), Number(m[2] ?? 1));
}

export function fractionText(r: Rational): string {
  return ratToString(r);
}

/** Quotes a string for output: "…" with \" and \\ escaped. */
export function quote(s: string): string {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * Splits a line into words, keeping quoted strings (with escapes) as single
 * words and removing a trailing "#" comment.
 */
export function words(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i]!;
    if (c === "#") break;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    let w = "";
    while (i < line.length && !/\s/.test(line[i]!)) {
      if (line[i] === '"') {
        const end = scanString(line, i);
        w += line.slice(i, end);
        i = end;
      } else if (line[i] === "#" && w === "") {
        return out;
      } else {
        w += line[i++];
      }
    }
    out.push(w);
  }
  return out;
}

/** Index just past the closing quote of the string starting at `start`. */
export function scanString(s: string, start: number): number {
  let i = start + 1;
  while (i < s.length) {
    if (s[i] === "\\") i += 2;
    else if (s[i] === '"') return i + 1;
    else i++;
  }
  throw new SyntaxError("unterminated string");
}

export function unquote(w: string): string {
  if (!/^".*"$/.test(w)) throw new SyntaxError(`expected a quoted string, got ${w}`);
  return w.slice(1, -1).replace(/\\(.)/g, "$1");
}
