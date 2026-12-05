/**
 * Spelled pitch.
 *
 * A pitch is stored as the musician writes it: a letter (step), an
 * alteration in semitones, and an octave in scientific pitch notation
 * (middle C is C4). C♯4 and D♭4 are different pitches in the score even
 * though they share a piano key. Spelling decides how the note is
 * engraved; the key number decides how a fixed-pitch instrument sounds.
 * See docs/methodology/format-time-and-pitch.md.
 */
export type Step = "C" | "D" | "E" | "F" | "G" | "A" | "B";

export interface Pitch {
  readonly step: Step;
  /** Semitones: -2 double flat, -1 flat, 0 natural, 1 sharp, 2 double sharp. */
  readonly alter: number;
  /** Scientific octave: C4 is middle C. B♯3 and C4 share a key but not an octave number. */
  readonly octave: number;
}

export const STEPS: readonly Step[] = ["C", "D", "E", "F", "G", "A", "B"];

const STEP_SEMITONES: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Position of each natural on the line of fifths, with C at 0 (F = -1, G = 1). */
const STEP_FIFTHS: Record<Step, number> = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };

export function pitch(step: Step, alter = 0, octave = 4): Pitch {
  if (!Number.isInteger(alter) || Math.abs(alter) > 2) {
    throw new RangeError(`alter must be an integer from -2 to 2, got ${alter}`);
  }
  if (!Number.isInteger(octave)) throw new RangeError(`octave must be an integer, got ${octave}`);
  return { step, alter, octave };
}

/**
 * Key number on the MIDI scale (middle C = 60, A4 = 69). Enharmonic
 * spellings share a key number: C♯4 and D♭4 are both 61, B♯3 is 60.
 */
export function keyNumber(p: Pitch): number {
  return 12 * (p.octave + 1) + STEP_SEMITONES[p.step] + p.alter;
}

/** Pitch class of the key, 0 (C) to 11 (B). */
export function keyClass(p: Pitch): number {
  return ((keyNumber(p) % 12) + 12) % 12;
}

/**
 * Position on the line of fifths (C = 0, G = 1, F = -1, F♯ = 6, B♭ = -2).
 * Two spellings of one key differ by 12 here, which is how the format keeps
 * C♯ and D♭ apart for tuning systems that distinguish them.
 */
export function fifths(p: Pitch): number {
  return STEP_FIFTHS[p.step] + 7 * p.alter;
}

/** Diatonic step index counting letters from C0 (C4 = 28). Used for staff positions. */
export function diatonicIndex(p: Pitch): number {
  return 7 * p.octave + STEPS.indexOf(p.step);
}

export function transposeOctaves(p: Pitch, octaves: number): Pitch {
  return { ...p, octave: p.octave + octaves };
}
