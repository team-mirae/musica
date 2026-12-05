/**
 * Intervals and diatonic transposition with correct spelling.
 * An interval is written like "M3", "-m3", "P8", "A4", "d5", "M9".
 */
import { keyNumber, pitch, STEPS, type Pitch } from "./pitch.ts";

export interface Interval {
  /** Letter steps (a third is 2). Negative is downwards. */
  readonly steps: number;
  readonly semitones: number;
}

const MAJOR_OR_PERFECT = [0, 2, 4, 5, 7, 9, 11]; // semitones for unison … seventh
const PERFECT_CLASS = new Set([0, 3, 4]); // unison, fourth, fifth

export function parseInterval(text: string): Interval {
  const m = /^([+-]?)(P|M|m|A|d)(\d+)$/.exec(text.trim());
  if (!m) throw new SyntaxError(`invalid interval "${text}" (examples: M3, -m3, P5, A4, P8)`);
  const [, sign, quality, num] = m as unknown as [string, string, string, string];
  const n = Number(num);
  if (n < 1) throw new SyntaxError(`invalid interval number in "${text}"`);
  const steps = n - 1;
  const cls = steps % 7;
  const octaves = Math.floor(steps / 7);
  let semis = MAJOR_OR_PERFECT[cls]! + 12 * octaves;
  const perfect = PERFECT_CLASS.has(cls);
  if (perfect && (quality === "M" || quality === "m")) throw new SyntaxError(`"${text}": unisons, fourths, fifths and octaves are P, A or d`);
  if (!perfect && quality === "P") throw new SyntaxError(`"${text}": seconds, thirds, sixths and sevenths are M, m, A or d`);
  if (quality === "m") semis -= 1;
  if (quality === "A") semis += 1;
  if (quality === "d") semis -= perfect ? 1 : 2;
  const dir = sign === "-" ? -1 : 1;
  return { steps: dir * steps, semitones: dir * semis };
}

/** Transposes a spelled pitch by an interval, keeping the spelling diatonic. */
export function transposePitch(p: Pitch, iv: Interval): Pitch {
  const index = STEPS.indexOf(p.step) + iv.steps;
  const octave = p.octave + Math.floor(index / 7);
  const step = STEPS[((index % 7) + 7) % 7]!;
  const natural = keyNumber(pitch(step, 0, octave));
  const alter = keyNumber(p) + iv.semitones - natural;
  if (Math.abs(alter) > 2) throw new RangeError(`transposing ${p.step}${p.octave} by ${iv.steps} steps needs more than a double accidental`);
  return pitch(step, alter, octave);
}
