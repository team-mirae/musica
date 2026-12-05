/**
 * The in-memory model of a .musica score (format version 0.1).
 * The text syntax is specified in team-mirae/musica-file spec/musica-0.1.md;
 * docs/methodology/format.md explains the design.
 */
import type { Rational } from "./rational.ts";
import type { Pitch } from "./pitch.ts";

export type Clef = "treble" | "bass" | "alto" | "tenor" | "treble_8";
export const CLEFS: readonly Clef[] = ["treble", "bass", "alto", "tenor", "treble_8"];

export type Dynamic = "ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff" | "sf" | "sfz" | "fp" | "rfz";
export const DYNAMICS: readonly Dynamic[] = ["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff", "sf", "sfz", "fp", "rfz"];

export type Articulation = "stacc" | "ten" | "acc" | "marc" | "ferm" | "trill" | "mord" | "turn" | "arp";
export const ARTICULATIONS: readonly Articulation[] = ["stacc", "ten", "acc", "marc", "ferm", "trill", "mord", "turn", "arp"];

export interface Duration {
  /** Note value denominator: 1 whole, 2 half, 4 quarter … 64. */
  readonly base: number;
  readonly dots: number;
}

export interface ChordNote {
  readonly pitch: Pitch;
  /** Tied to the same key in the next event of this voice. */
  readonly tie: boolean;
}

export interface Tuplet {
  /** `actual` notes in the time of `normal`: a triplet is 3:2. */
  readonly actual: number;
  readonly normal: number;
  /** Groups events of one tuplet within a bar line (0, 1, 2…). */
  readonly group: number;
}

export interface Modifiers {
  readonly slurStart: boolean;
  readonly slurEnd: boolean;
  readonly articulations: readonly Articulation[];
  readonly dynamic?: Dynamic;
  /** "<" starts a crescendo hairpin, ">" a diminuendo, "." ends the current hairpin. */
  readonly hairpin?: "<" | ">" | ".";
  /** Per-note tuning offset in cents. Explicit, never inferred. */
  readonly cents?: number;
  readonly text?: string;
}

export type MusicEvent =
  | ({ readonly kind: "note"; readonly notes: readonly ChordNote[]; readonly duration: Duration; readonly grace: boolean; readonly tuplet?: Tuplet } & Modifiers)
  | ({ readonly kind: "rest"; readonly duration: Duration; readonly tuplet?: Tuplet } & Modifiers)
  /** Invisible spacer: takes time, draws nothing. */
  | { readonly kind: "space"; readonly duration: Duration; readonly tuplet?: Tuplet }
  /** Rest filling the whole bar, whatever its length. */
  | ({ readonly kind: "barRest"; readonly tuplet?: undefined } & Modifiers);

export interface Part {
  readonly id: string;
  readonly name: string;
  readonly instrument: string;
  readonly staves: number;
  readonly clefs: readonly Clef[];
  /** Written-to-sounding transposition. Undefined: the instrument's default. */
  readonly transpose?: { readonly semitones: number; readonly steps: number };
  /** Tuning offset for this part in cents. */
  readonly tune?: number;
}

export interface Voice {
  readonly id: string;
  readonly part: string;
  readonly staff: number;
  readonly name?: string;
}

export interface Position {
  readonly bar: number;
  /** Offset into the bar, in whole notes. */
  readonly offset: Rational;
}

export type Key = { readonly tonic: Pitch; readonly mode: "major" | "minor" } | "none";

export interface TimeSignature {
  /** Beat groups of the numerator: [3,2,3] for 3+2+3/8, [4] for 4/4. */
  readonly groups: readonly number[];
  readonly den: number;
  readonly symbol?: "common" | "cut";
}

export interface TempoMark {
  readonly unit: Duration;
  readonly bpm?: number;
  readonly text?: string;
}

export type TuningSpec =
  | { readonly system: "tempered"; readonly temperament: string; readonly a4: number; readonly offset: number }
  | { readonly system: "just"; readonly tonic: Pitch; readonly a4: number; readonly offset: number }
  | { readonly system: "cents"; readonly anchor: Pitch; readonly cents: readonly number[]; readonly a4: number; readonly offset: number };

export type Directive =
  | { readonly kind: "key"; readonly at: Position; readonly key: Key }
  | { readonly kind: "time"; readonly at: Position; readonly time: TimeSignature }
  | { readonly kind: "tempo"; readonly at: Position; readonly tempo: TempoMark }
  | { readonly kind: "rit" | "accel"; readonly at: Position; readonly target: TempoMark; readonly until: number }
  | { readonly kind: "tuning"; readonly at: Position; readonly tuning: TuningSpec };

export interface BarLine {
  readonly bar: number;
  readonly voice: string;
  readonly events: readonly MusicEvent[];
}

export interface LyricLine {
  readonly bar: number;
  readonly voice: string;
  /** Verse number, from 1. */
  readonly verse: number;
  /** Syllables in order; "-" suffix continues the word, "_" holds a melisma. */
  readonly syllables: readonly string[];
}

export interface Score {
  readonly version: string;
  readonly meta: Readonly<Record<string, string>>;
  readonly parts: readonly Part[];
  readonly voices: readonly Voice[];
  /** Length of bar 0 (an anacrusis) if the score starts with a pickup. */
  readonly pickup?: Rational;
  readonly directives: readonly Directive[];
  readonly lines: readonly BarLine[];
  readonly lyrics: readonly LyricLine[];
}

export const META_KEYS = ["title", "subtitle", "composer", "arranger", "lyricist", "copyright"] as const;
