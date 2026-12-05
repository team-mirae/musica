/**
 * Tuning: reference pitch and keyboard temperaments.
 *
 * A temperament is defined the way historical sources define it: as the
 * sizes of the twelve fifths around the circle C–G–D–A–E–B–F♯–C♯–G♯–D♯–A♯–F–C,
 * each given as a pure fifth (3:2) narrowed by a fraction of a comma. The
 * cents of every key are derived by stacking those fifths, never typed in
 * from a table. One fifth may be left open (the "wolf"); it absorbs whatever
 * is needed for the circle to close at exactly seven octaves.
 *
 * The full derivation, with sources, is in docs/methodology/audio-tuning.md.
 */
import { keyNumber, type Pitch } from "@musica/format";

const cents = (ratio: number) => 1200 * Math.log2(ratio);

/** A pure fifth, 3:2, about 701.955 cents. */
export const PURE_FIFTH = cents(3 / 2);
/** Pythagorean comma: twelve pure fifths minus seven octaves, about 23.460 cents. */
export const PYTHAGOREAN_COMMA = 12 * PURE_FIFTH - 7 * 1200;
/** Syntonic comma, 81:80, about 21.506 cents. */
export const SYNTONIC_COMMA = cents(81 / 80);
/** Schisma: Pythagorean minus syntonic comma, about 1.954 cents. */
export const SCHISMA = PYTHAGOREAN_COMMA - SYNTONIC_COMMA;

/**
 * Narrowing of each fifth in cents, in circle order starting at C–G.
 * `null` marks the single fifth that closes the circle.
 */
type FifthTempering = readonly (number | null)[];

export interface Temperament {
  readonly id: string;
  readonly name: string;
  readonly fifths: FifthTempering;
}

const P = PYTHAGOREAN_COMMA;
const S = SYNTONIC_COMMA;

// Circle order:      C-G     G-D     D-A     A-E     E-B     B-F#    F#-C#   C#-G#   G#-D#   D#-A#   A#-F    F-C
export const TEMPERAMENTS = {
  equal: { id: "equal", name: "Equal temperament", fifths: [P / 12, P / 12, P / 12, P / 12, P / 12, P / 12, P / 12, P / 12, P / 12, P / 12, P / 12, P / 12] },
  // Eleven fifths from E♭ to G♯ narrowed by 1/4 syntonic comma, giving pure major thirds; G♯–E♭ is the wolf.
  meantone: { id: "meantone", name: "Quarter-comma meantone", fifths: [S / 4, S / 4, S / 4, S / 4, S / 4, S / 4, S / 4, S / 4, null, S / 4, S / 4, S / 4] },
  // Werckmeister (1691), "correct temperament no. 1" (usually called III): C–G, G–D, D–A and B–F♯ narrowed by 1/4 Pythagorean comma.
  werckmeister3: { id: "werckmeister3", name: "Werckmeister III", fifths: [P / 4, P / 4, P / 4, 0, 0, P / 4, 0, 0, 0, 0, 0, 0] },
  // Vallotti: the six fifths F–C–G–D–A–E–B narrowed by 1/6 Pythagorean comma, the rest pure.
  vallotti: { id: "vallotti", name: "Vallotti", fifths: [P / 6, P / 6, P / 6, P / 6, P / 6, 0, 0, 0, 0, 0, 0, P / 6] },
  // Kirnberger III (1779): C–G–D–A–E narrowed by 1/4 syntonic comma, F♯–C♯ by a schisma, the rest pure.
  kirnberger3: { id: "kirnberger3", name: "Kirnberger III", fifths: [S / 4, S / 4, S / 4, S / 4, 0, 0, SCHISMA, 0, 0, 0, 0, 0] },
} as const satisfies Record<string, Temperament>;

export type TemperamentId = keyof typeof TEMPERAMENTS;

/** Key classes in circle-of-fifths order, starting at C. */
const CIRCLE = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5] as const;

/**
 * Cents of each key class above C (index 0 = C, 11 = B), derived by
 * stacking the temperament's fifths around the circle.
 */
export function keyCents(t: Temperament): number[] {
  if (t.fifths.length !== 12) throw new Error(`${t.id}: a temperament needs 12 fifths`);
  const open = t.fifths.filter((f) => f === null).length;
  if (open > 1) throw new Error(`${t.id}: at most one fifth may close the circle`);

  const sizes = t.fifths.map((f) => (f === null ? null : PURE_FIFTH - f));
  const known = sizes.reduce<number>((sum, s) => sum + (s ?? 0), 0);
  const filled = sizes.map((s) => s ?? 7 * 1200 - known);
  const total = filled.reduce((a, b) => a + b, 0);
  if (Math.abs(total - 7 * 1200) > 1e-6) {
    throw new Error(`${t.id}: fifths add to ${total.toFixed(4)} cents, not seven octaves`);
  }

  const out = new Array<number>(12).fill(0);
  let position = 0;
  for (let i = 0; i < 12; i++) {
    out[CIRCLE[i]!] = ((position % 1200) + 1200) % 1200;
    position += filled[i]!;
  }
  return out;
}

/**
 * Default ratios for five-limit just intonation relative to a tonic, indexed
 * by semitones above the tonic: thirds are 5:4, fifths 3:2. A score may
 * replace this table with its own ratios.
 */
export const JUST_RATIOS = [
  1, // unison
  16 / 15, // minor second
  9 / 8, // major second
  6 / 5, // minor third
  5 / 4, // major third
  4 / 3, // perfect fourth
  45 / 32, // augmented fourth
  3 / 2, // perfect fifth
  8 / 5, // minor sixth
  5 / 3, // major sixth
  9 / 5, // minor seventh (makes the fifth on the minor third pure)
  15 / 8, // major seventh
] as const;

/**
 * How a part is tuned. Tuning is always explicit: it is declared in the
 * score (for the whole score, a part, or from a given bar) and is never
 * inferred from key signatures or corrected by the engine. Any value is
 * allowed, including ones that sound "wrong", so intentional mistuning
 * (a flat oboe, just intonation in the wrong key, a custom out-of-tune
 * table) is always possible.
 */
export type Tuning = {
  /** Frequency of A4 in hertz before any temperament: 440 modern, 415 Baroque, 430 Classical, 466 Venetian. Any positive value. */
  readonly referenceA4: number;
  /** Offset for everything this tuning applies to, in cents. Positive is sharp. */
  readonly offsetCents?: number;
} & (
  | {
      /** A keyboard temperament: built in by id, or custom fifths. Anchored so A4 = reference. */
      readonly system: "tempered";
      readonly temperament: TemperamentId | Temperament;
    }
  | {
      /** Pure ratios above an explicitly declared tonic. */
      readonly system: "just";
      /** Key class of the tonic, 0 (C) to 11 (B). Not taken from the key signature. */
      readonly tonic: number;
      /** Twelve ratios above the tonic. Defaults to JUST_RATIOS. */
      readonly ratios?: readonly number[];
    }
  | {
      /** A free table: cents above an anchor key for each of the twelve keys. */
      readonly system: "cents";
      /** Key class whose equal-tempered pitch (from the reference) is the table's zero. */
      readonly anchor: number;
      /** Twelve values, cents above the anchor for 0 to 11 semitones up. */
      readonly cents: readonly number[];
    }
);

export const DEFAULT_TUNING: Tuning = { referenceA4: 440, system: "tempered", temperament: "equal" };

const mod12 = (n: number) => ((n % 12) + 12) % 12;

function twelve(name: string, values: readonly number[]): readonly number[] {
  if (values.length !== 12 || values.some((v) => !Number.isFinite(v))) {
    throw new RangeError(`${name} must be twelve finite numbers`);
  }
  return values;
}

/** Equal-tempered frequency of a key from the reference. */
const equalFrequency = (key: number, referenceA4: number) => referenceA4 * 2 ** ((key - 69) / 12);

/**
 * Frequency in hertz of a key, with an optional per-note offset in cents
 * (from the score, for a deliberately inflected note).
 *
 * - tempered: the temperament is anchored so that A4 sounds at the reference.
 * - just: the tonic nearest at or below the key sounds at its equal-tempered
 *   frequency, and the key at its ratio above that tonic. Anchoring the tonic
 *   to equal temperament keeps pitch from drifting when the declared tonic
 *   changes.
 * - cents: the anchor nearest at or below the key sounds at its
 *   equal-tempered frequency, and the key at the table's cents above it.
 */
export function keyFrequency(key: number, tuning: Tuning = DEFAULT_TUNING, noteCents = 0): number {
  if (!(tuning.referenceA4 > 0)) throw new RangeError("referenceA4 must be positive");
  const offset = (tuning.offsetCents ?? 0) + noteCents;
  let base: number;
  switch (tuning.system) {
    case "just": {
      const ratios = twelve("ratios", tuning.ratios ?? JUST_RATIOS);
      if (ratios.some((r) => r <= 0)) throw new RangeError("ratios must be positive");
      const above = mod12(key - tuning.tonic);
      base = equalFrequency(key - above, tuning.referenceA4) * ratios[above]!;
      break;
    }
    case "cents": {
      const table = twelve("cents", tuning.cents);
      const above = mod12(key - tuning.anchor);
      base = equalFrequency(key - above, tuning.referenceA4) * 2 ** (table[above]! / 1200);
      break;
    }
    case "tempered": {
      const t = typeof tuning.temperament === "string" ? TEMPERAMENTS[tuning.temperament] : tuning.temperament;
      const table = keyCents(t);
      const octave = Math.floor(key / 12) - Math.floor(69 / 12);
      base = tuning.referenceA4 * 2 ** ((table[mod12(key)]! - table[9]! + 1200 * octave) / 1200);
      break;
    }
  }
  return base * 2 ** (offset / 1200);
}

export function pitchFrequency(p: Pitch, tuning: Tuning = DEFAULT_TUNING, noteCents = 0): number {
  return keyFrequency(keyNumber(p), tuning, noteCents);
}
