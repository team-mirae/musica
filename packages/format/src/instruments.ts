/**
 * Instrument definitions: default staves and clefs, written-to-sounding
 * transposition, and practical sounding range (MIDI key numbers).
 * Ranges are the usual orchestration-manual ranges for professional players;
 * the validator warns (never errors) outside them.
 */
import type { Clef } from "./score.ts";

export type Family = "strings" | "woodwinds" | "brass" | "percussion" | "keyboards" | "plucked" | "voices";

export interface Instrument {
  readonly id: string;
  readonly name: string;
  readonly family: Family;
  readonly clefs: readonly Clef[];
  /** Sounding = written + semitones (diatonic steps for spelling). */
  readonly transpose: { readonly semitones: number; readonly steps: number };
  /** Sounding range, MIDI key numbers. */
  readonly range: readonly [number, number];
}

const none = { semitones: 0, steps: 0 };
const i = (id: string, name: string, family: Family, clefs: Clef[], range: [number, number], transpose = none): Instrument => ({ id, name, family, clefs, transpose, range });

export const INSTRUMENTS: readonly Instrument[] = [
  // Strings
  i("violin", "Violin", "strings", ["treble"], [55, 103]),
  i("viola", "Viola", "strings", ["alto"], [48, 91]),
  i("cello", "Violoncello", "strings", ["bass"], [36, 84]),
  i("contrabass", "Double bass", "strings", ["bass"], [28, 67], { semitones: -12, steps: -7 }),
  // Woodwinds
  i("piccolo", "Piccolo", "woodwinds", ["treble"], [74, 108], { semitones: 12, steps: 7 }),
  i("flute", "Flute", "woodwinds", ["treble"], [60, 96]),
  i("alto-flute", "Alto flute", "woodwinds", ["treble"], [55, 91], { semitones: -5, steps: -3 }),
  i("oboe", "Oboe", "woodwinds", ["treble"], [58, 91]),
  i("oboe-damore", "Oboe d'amore", "woodwinds", ["treble"], [56, 86], { semitones: -3, steps: -2 }),
  i("cor-anglais", "Cor anglais", "woodwinds", ["treble"], [52, 84], { semitones: -7, steps: -4 }),
  i("clarinet-bb", "Clarinet in B♭", "woodwinds", ["treble"], [50, 94], { semitones: -2, steps: -1 }),
  i("clarinet-a", "Clarinet in A", "woodwinds", ["treble"], [49, 93], { semitones: -3, steps: -2 }),
  i("clarinet-eb", "Clarinet in E♭", "woodwinds", ["treble"], [55, 98], { semitones: 3, steps: 2 }),
  i("bass-clarinet", "Bass clarinet", "woodwinds", ["treble"], [34, 77], { semitones: -14, steps: -8 }),
  i("bassoon", "Bassoon", "woodwinds", ["bass"], [34, 75]),
  i("contrabassoon", "Contrabassoon", "woodwinds", ["bass"], [22, 53], { semitones: -12, steps: -7 }),
  i("recorder", "Recorder", "woodwinds", ["treble"], [72, 98], { semitones: 12, steps: 7 }),
  // Brass
  i("horn", "Horn in F", "brass", ["treble"], [34, 77], { semitones: -7, steps: -4 }),
  i("natural-horn", "Natural horn", "brass", ["treble"], [34, 77], { semitones: -7, steps: -4 }),
  i("trumpet-bb", "Trumpet in B♭", "brass", ["treble"], [52, 82], { semitones: -2, steps: -1 }),
  i("trumpet-c", "Trumpet in C", "brass", ["treble"], [54, 84]),
  i("trumpet-d", "Trumpet in D", "brass", ["treble"], [56, 86], { semitones: 2, steps: 1 }),
  i("piccolo-trumpet", "Piccolo trumpet in B♭", "brass", ["treble"], [61, 89], { semitones: 10, steps: 6 }),
  i("natural-trumpet", "Natural trumpet", "brass", ["treble"], [60, 84]),
  i("cornet", "Cornet in B♭", "brass", ["treble"], [52, 82], { semitones: -2, steps: -1 }),
  i("alto-trombone", "Alto trombone", "brass", ["alto"], [45, 77]),
  i("trombone", "Trombone", "brass", ["bass"], [40, 72]),
  i("bass-trombone", "Bass trombone", "brass", ["bass"], [34, 67]),
  i("tuba", "Tuba", "brass", ["bass"], [26, 65]),
  i("wagner-tuba", "Wagner tuba", "brass", ["treble"], [34, 70], { semitones: -7, steps: -4 }),
  // Percussion (pitched)
  i("timpani", "Timpani", "percussion", ["bass"], [38, 57]),
  i("glockenspiel", "Glockenspiel", "percussion", ["treble"], [79, 108], { semitones: 24, steps: 14 }),
  i("xylophone", "Xylophone", "percussion", ["treble"], [65, 108], { semitones: 12, steps: 7 }),
  i("marimba", "Marimba", "percussion", ["treble", "bass"], [45, 96]),
  i("vibraphone", "Vibraphone", "percussion", ["treble"], [53, 89]),
  i("tubular-bells", "Tubular bells", "percussion", ["treble"], [60, 77]),
  i("celesta", "Celesta", "percussion", ["treble", "bass"], [60, 108], { semitones: 12, steps: 7 }),
  // Keyboards
  i("piano", "Piano", "keyboards", ["treble", "bass"], [21, 108]),
  i("fortepiano", "Fortepiano", "keyboards", ["treble", "bass"], [29, 89]),
  i("harpsichord", "Harpsichord", "keyboards", ["treble", "bass"], [29, 89]),
  i("clavichord", "Clavichord", "keyboards", ["treble", "bass"], [36, 89]),
  i("organ", "Organ", "keyboards", ["treble", "bass", "bass"], [24, 96]),
  i("harmonium", "Harmonium", "keyboards", ["treble", "bass"], [29, 89]),
  // Plucked
  i("harp", "Harp", "plucked", ["treble", "bass"], [24, 103]),
  i("guitar", "Classical guitar", "plucked", ["treble_8"], [40, 83], { semitones: -12, steps: -7 }),
  i("lute", "Lute", "plucked", ["treble_8"], [40, 77], { semitones: -12, steps: -7 }),
  i("theorbo", "Theorbo", "plucked", ["bass"], [31, 69]),
  // Voices
  i("soprano", "Soprano", "voices", ["treble"], [60, 84]),
  i("mezzo", "Mezzo-soprano", "voices", ["treble"], [57, 81]),
  i("alto", "Alto", "voices", ["treble"], [53, 77]),
  i("tenor", "Tenor", "voices", ["treble_8"], [48, 72]),
  i("baritone", "Baritone", "voices", ["bass"], [43, 67]),
  i("bass", "Bass", "voices", ["bass"], [40, 64]),
  i("choir", "Choir", "voices", ["treble", "bass"], [40, 84]),
];

const BY_ID = new Map(INSTRUMENTS.map((x) => [x.id, x]));

export function instrument(id: string): Instrument | undefined {
  return BY_ID.get(id);
}
