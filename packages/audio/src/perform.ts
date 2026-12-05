/**
 * Interpretation: score → performance. Turns notation into timed, tuned,
 * shaped notes in seconds. Everything here is deterministic and explicit:
 * the same score always performs the same way.
 * See docs/methodology/audio-interpretation.md.
 */
import {
  add,
  barLength,
  compare,
  eventLength,
  firstBar,
  instrument,
  keyAt,
  keyFifths,
  keyNumber,
  lastBar,

  noteValue,

  sortedDirectives,
  STEPS,

  toNumber,
  durationValue,
  ZERO,
  type Dynamic,
  type MusicEvent,
  type Pitch,
  type Rational,
  type Score,
  type TempoMark,
  type TuningSpec,
} from "@musica/format";
import { ORGAN_STOPS, pipePan } from "./engine.ts";
import { keyFrequency, type Tuning } from "./tuning.ts";

export interface PerformedNote {
  /** Seconds from the start of the performance. */
  readonly start: number;
  readonly duration: number;
  readonly frequency: number;
  /** Sounding key number (after transposition). */
  readonly key: number;
  /** 0–1.4: expression level (dynamics and accents). On the organ this drives the swell box. */
  readonly gain: number;
  readonly stops: number;
  readonly pan: number;
  readonly part: string;
  readonly voice: string;
  readonly bar: number;
}

export interface Performance {
  readonly notes: readonly PerformedNote[];
  /** Seconds at which each bar starts, indexed by bar number. */
  readonly barStarts: ReadonlyMap<number, number>;
  readonly duration: number;
}

export interface PerformOptions {
  /** Multiplies every tempo (1 = as written). */
  readonly tempoScale?: number;
  /**
   * Dynamic range, 0–1. 0 (default) plays the dynamics as written ("Classical");
   * 1 squeezes ppp–fff towards a loud middle ("Compressed"), as streaming apps do for pop music.
   */
  readonly compression?: number;
  /** Only perform bars from…to (inclusive); times still start at 0. */
  readonly from?: number;
  readonly to?: number;
}

/** Tempo words → quarter-note bpm, used when a tempo mark has only text. */
export const TEMPO_WORDS: Readonly<Record<string, number>> = {
  grave: 40, largo: 50, larghetto: 60, lento: 52, adagio: 66, adagietto: 72, andante: 84, andantino: 90,
  moderato: 108, allegretto: 116, allegro: 132, vivace: 156, presto: 176, prestissimo: 200,
};

export const DYNAMIC_LEVEL: Readonly<Record<Dynamic, number>> = {
  ppp: 0.15, pp: 0.25, p: 0.38, mp: 0.5, mf: 0.62, f: 0.75, ff: 0.88, fff: 1, sf: 0.95, sfz: 1, rfz: 0.95, fp: 0.75,
};

/** Level that compression pulls towards: between mf and f. */
export const COMPRESSION_PIVOT = 0.7;
/** Fraction of the distance from the pivot kept at full compression. */
export const COMPRESSION_KEEP = 0.3;

/** Applies the dynamic-range setting (0 = as written, 1 = fully compressed) to an expression level. */
export function compressLevel(level: number, compression: number): number {
  const c = Math.max(0, Math.min(1, compression));
  const keep = 1 - (1 - COMPRESSION_KEEP) * c;
  return COMPRESSION_PIVOT + (level - COMPRESSION_PIVOT) * keep;
}

/** The written marks nearest to the softest (ppp) and loudest (fff) levels at a compression setting. */
export function dynamicSpan(compression: number): [Dynamic, Dynamic] {
  const marks: Dynamic[] = ["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff"];
  const nearest = (l: number) => marks.reduce((a, b) => (Math.abs(DYNAMIC_LEVEL[b] - l) < Math.abs(DYNAMIC_LEVEL[a] - l) ? b : a));
  return [nearest(compressLevel(DYNAMIC_LEVEL.ppp, compression)), nearest(compressLevel(DYNAMIC_LEVEL.fff, compression))];
}

/** Interim organ registration per instrument family, until each family has its own model. */
const FAMILY_STOPS: Readonly<Record<string, number>> = {
  strings: ORGAN_STOPS.principal8,
  woodwinds: ORGAN_STOPS.stoppedFlute8,
  brass: ORGAN_STOPS.principal8 | ORGAN_STOPS.octave4 | ORGAN_STOPS.fifteenth2,
  percussion: ORGAN_STOPS.octave4,
  keyboards: ORGAN_STOPS.principal8 | ORGAN_STOPS.octave4,
  plucked: ORGAN_STOPS.stoppedFlute8 | ORGAN_STOPS.octave4,
  voices: ORGAN_STOPS.stoppedFlute8,
};

/** Rate in whole notes per second for a tempo mark. */
function rateOf(t: TempoMark, fallback: number): number {
  let bpm = t.bpm;
  if (bpm === undefined && t.text) {
    const word = t.text.toLowerCase().match(/[a-z]+/g)?.find((w) => TEMPO_WORDS[w] !== undefined);
    if (word) return (TEMPO_WORDS[word]! * toNumber(noteValue(4))) / 60;
  }
  if (bpm === undefined) return fallback;
  return (bpm * toNumber(durationValue(t.unit))) / 60;
}

interface Segment {
  /** Score position (whole notes from the start) where the segment begins. */
  readonly s0: number;
  readonly r0: number;
  /** Rate change per whole note (0 for constant tempo). */
  readonly k: number;
}

export function toTuning(spec: TuningSpec | undefined, partTune = 0): Tuning {
  if (!spec) return { referenceA4: 440, system: "tempered", temperament: "equal", offsetCents: partTune };
  const offsetCents = spec.offset + partTune;
  const pc = (p: Pitch) => ((keyNumber({ ...p, octave: 4 }) % 12) + 12) % 12;
  switch (spec.system) {
    case "tempered":
      return { referenceA4: spec.a4, system: "tempered", temperament: spec.temperament as "equal", offsetCents };
    case "just":
      return { referenceA4: spec.a4, system: "just", tonic: pc(spec.tonic), offsetCents };
    case "cents":
      return { referenceA4: spec.a4, system: "cents", anchor: pc(spec.anchor), cents: spec.cents, offsetCents };
  }
}

export function perform(score: Score, options: PerformOptions = {}): Performance {
  const scale = options.tempoScale ?? 1;
  const compression = options.compression ?? 0;
  const start = firstBar(score);
  const end = lastBar(score);

  // Score position of every bar start, in whole notes (exact, then as numbers).
  const barPos = new Map<number, Rational>();
  let pos: Rational = ZERO;
  for (let b = start; b <= end + 1; b++) {
    barPos.set(b, pos);
    pos = add(pos, barLength(score, b));
  }
  const at = (bar: number, offset: Rational) => toNumber(add(barPos.get(bar) ?? pos, offset));

  // Tempo map: piecewise constant or linear (in rate) segments.
  const defaultRate = (100 * 0.25) / 60;
  const segments: Segment[] = [{ s0: 0, r0: defaultRate * scale, k: 0 }];
  const rateAt = (s: number) => {
    const seg = [...segments].reverse().find((g) => g.s0 <= s)!;
    return seg.r0 + seg.k * (s - seg.s0);
  };
  for (const d of sortedDirectives(score)) {
    const s = at(d.at.bar, d.at.offset);
    if (d.kind === "tempo") segments.push({ s0: s, r0: rateOf(d.tempo, rateAt(s) / scale) * scale, k: 0 });
    else if (d.kind === "rit" || d.kind === "accel") {
      const s1 = at(d.until, ZERO);
      const r0 = rateAt(s);
      const r1 = rateOf(d.target, r0 / scale) * scale;
      if (s1 > s) {
        segments.push({ s0: s, r0, k: (r1 - r0) / (s1 - s) });
        segments.push({ s0: s1, r0: r1, k: 0 });
      }
    }
  }
  segments.sort((a, b) => a.s0 - b.s0);
  /** Seconds from score position 0 to s, integrating 1/rate. */
  const baseSeconds = (s: number) => {
    let t = 0;
    for (let i = 0; i < segments.length; i++) {
      const g = segments[i]!;
      if (g.s0 >= s) break;
      const e = Math.min(s, segments[i + 1]?.s0 ?? Infinity);
      const len = e - g.s0;
      if (g.k === 0) t += len / g.r0;
      else t += Math.log((g.r0 + g.k * len) / g.r0) / g.k;
    }
    return t;
  };

  // Fermatas: each adds a pause equal to the held event's own length, after it.
  const pauses = new Map<number, number>();
  for (const l of score.lines) {
    let o: Rational = ZERO;
    const len = barLength(score, l.bar);
    for (const e of l.events) {
      const el = eventLength(e, len);
      if (e.kind !== "space" && e.articulations.includes("ferm")) {
        const s0 = at(l.bar, o);
        const s1 = at(l.bar, add(o, el));
        pauses.set(s1, Math.max(pauses.get(s1) ?? 0, baseSeconds(s1) - baseSeconds(s0)));
      }
      o = add(o, el);
    }
  }
  const pauseList = [...pauses].sort((a, b) => a[0] - b[0]);
  const seconds = (s: number) => baseSeconds(s) + pauseList.filter(([p]) => p <= s + 1e-9).reduce((t, [, x]) => t + x, 0);

  // Tuning timeline.
  const tunings = sortedDirectives(score).filter((d) => d.kind === "tuning");
  const tuningAt = (s: number) => {
    let spec: TuningSpec | undefined;
    for (const d of tunings) if (d.kind === "tuning" && at(d.at.bar, d.at.offset) <= s + 1e-9) spec = d.tuning;
    return spec;
  };

  const from = options.from ?? start;
  const to = options.to ?? end;
  const t0 = seconds(at(from, ZERO));
  const notes: PerformedNote[] = [];
  const partIndex = new Map(score.parts.map((p, i) => [p.id, i]));

  for (const v of score.voices) {
    const part = score.parts.find((p) => p.id === v.part);
    if (!part) continue;
    const instr = instrument(part.instrument);
    const transpose = part.transpose ?? instr?.transpose ?? { semitones: 0, steps: 0 };
    const stops = FAMILY_STOPS[instr?.family ?? "keyboards"] ?? ORGAN_STOPS.principal8;
    const n = score.parts.length;
    const partPan = n === 1 ? 0 : -0.6 + (1.2 * (partIndex.get(part.id) ?? 0)) / (n - 1);

    // Flatten the voice into timed events.
    interface Timed { e: MusicEvent; s: number; len: number; bar: number }
    const timed: Timed[] = [];
    for (const l of score.lines.filter((x) => x.voice === v.id).sort((a, b) => a.bar - b.bar)) {
      let o: Rational = ZERO;
      const len = barLength(score, l.bar);
      for (const e of l.events) {
        const el = eventLength(e, len);
        timed.push({ e, s: at(l.bar, o), len: toNumber(el), bar: l.bar });
        o = add(o, el);
      }
      if (compare(o, ZERO) === 0) timed.push({ e: { kind: "barRest", slurStart: false, slurEnd: false, articulations: [] }, s: at(l.bar, ZERO), len: toNumber(len), bar: l.bar });
    }

    // Dynamics: levels at event positions, with hairpins ramping to the next mark.
    let level = DYNAMIC_LEVEL.mf;
    const levels: number[] = [];
    let ramp: { s0: number; l0: number; dir: 1 | -1; idx: number } | undefined;
    const rampEnds: { idx: number; s1: number; l1: number }[] = [];
    timed.forEach((t, i) => {
      if (t.e.kind === "space") {
        levels.push(level);
        return;
      }
      if (t.e.dynamic) level = DYNAMIC_LEVEL[t.e.dynamic];
      levels.push(level);
      if (t.e.dynamic === "fp" || t.e.dynamic === "sf" || t.e.dynamic === "sfz" || t.e.dynamic === "rfz") level = t.e.dynamic === "fp" ? DYNAMIC_LEVEL.p : Math.min(level, DYNAMIC_LEVEL.f);
      if (t.e.hairpin === "<" || t.e.hairpin === ">") ramp = { s0: t.s, l0: level, dir: t.e.hairpin === "<" ? 1 : -1, idx: i };
      else if (t.e.hairpin === "." && ramp) {
        const next = timed.slice(i + 1).find((x) => x.e.kind !== "space" && x.e.dynamic);
        const target = next && next.e.kind !== "space" && next.e.dynamic ? DYNAMIC_LEVEL[next.e.dynamic] : Math.max(0.1, Math.min(1, ramp.l0 + 0.2 * ramp.dir));
        rampEnds.push({ idx: ramp.idx, s1: t.s + t.len, l1: target });
        ramp = undefined;
      }
    });
    for (const r of rampEnds) {
      const s0 = timed[r.idx]!.s;
      const l0 = levels[r.idx]!;
      for (let i = r.idx; i < timed.length && timed[i]!.s < r.s1; i++) levels[i] = l0 + ((r.l1 - l0) * (timed[i]!.s - s0)) / (r.s1 - s0);
    }

    // Notes, with ties merged.
    const open = new Map<number, { note: PerformedNote; tie: boolean }>();
    let slurDepth = 0;
    const key = keyAt(score, start);
    timed.forEach((t, i) => {
      const e = t.e;
      if (e.kind !== "space") {
        if (e.slurStart) slurDepth++;
      }
      if (e.kind !== "note") {
        if (e.kind !== "space" && e.slurEnd) slurDepth = Math.max(0, slurDepth - 1);
        return;
      }
      const sStart = seconds(t.s);
      const sEnd = seconds(t.s + t.len);
      const inSlur = slurDepth > 0 && !e.slurEnd;
      let factor = inSlur ? 1 : 0.9;
      if (e.articulations.includes("stacc")) factor = 0.45;
      if (e.articulations.includes("ten")) factor = 1;
      let gain = compressLevel(levels[i] ?? level, compression);
      if (e.articulations.includes("acc")) gain *= 1.25;
      if (e.articulations.includes("marc")) gain *= 1.4;
      gain = Math.min(1.4, gain);
      const bar = t.bar;
      const tuning = (cents: number) => toTuning(tuningAt(t.s), (part.tune ?? 0) + cents);

      const emit = (key: number, s: number, d: number, cents: number) => {
        const freq = keyFrequency(key, tuning(cents));
        const note: PerformedNote = { start: s - t0, duration: d, frequency: freq, key, gain, stops, pan: Math.max(-1, Math.min(1, partPan + 0.15 * Math.sign(pipePan(key)))), part: part.id, voice: v.id, bar };
        notes.push(note);
        return note;
      };

      if (e.grace) {
        // Played just before the beat, taking time from the previous note.
        const graceCount = timed.slice(i).findIndex((x) => !(x.e.kind === "note" && x.e.grace));
        const sNext = seconds(timed[i + graceCount]?.s ?? t.s);
        const g = 0.07;
        for (const nn of e.notes) emit(keyNumber(nn.pitch) + transpose.semitones, sNext - g * graceCount, g * 0.95, e.cents ?? 0);
        return;
      }

      const arp = e.articulations.includes("arp");
      e.notes.forEach((nn, j) => {
        const k = keyNumber(nn.pitch) + transpose.semitones;
        const prev = open.get(k);
        const dur = (sEnd - sStart) * factor;
        if (prev?.tie) {
          // Continue the tied note.
          const extended = { ...prev.note, duration: sStart - (prev.note.start + t0) + dur };
          notes[notes.indexOf(prev.note)] = extended;
          open.set(k, { note: extended, tie: nn.tie });
          return;
        }
        const delay = arp ? 0.04 * j : 0;
        const trill = e.articulations.includes("trill");
        const mord = e.articulations.includes("mord");
        const turn = e.articulations.includes("turn");
        if ((trill || mord || turn) && e.notes.length === 1) {
          // Ornaments in score time: 32nd notes against the tempo.
          const step = (seconds(t.s + 1 / 32) - sStart) || 0.06;
          const upper = neighbour(nn.pitch, 1, keyFifths(key)) + transpose.semitones;
          const lower = neighbour(nn.pitch, -1, keyFifths(key)) + transpose.semitones;
          const seq = trill ? [] : mord ? [k, lower, k] : [upper, k, lower, k];
          let s = sStart;
          if (trill) {
            let alt = false;
            while (s + step < sStart + dur - step * 0.5) {
              emit(alt ? upper : k, s, step * 0.95, e.cents ?? 0);
              alt = !alt;
              s += step;
            }
            emit(k, s, sStart + dur - s, e.cents ?? 0);
          } else {
            for (const x of seq.slice(0, -1)) {
              emit(x, s, step * 0.95, e.cents ?? 0);
              s += step;
            }
            emit(seq[seq.length - 1]!, s, Math.max(step, sStart + dur - s), e.cents ?? 0);
          }
          return;
        }
        const note = emit(k, sStart + delay, dur - delay, e.cents ?? 0);
        open.set(k, { note, tie: nn.tie });
      });
      for (const [k, o] of open) if (!e.notes.some((nn) => keyNumber(nn.pitch) + transpose.semitones === k)) if (!o.tie) open.delete(k);
      if (e.slurEnd) slurDepth = Math.max(0, slurDepth - 1);
    });
  }

  const barStarts = new Map<number, number>();
  for (let b = start; b <= end + 1; b++) barStarts.set(b, seconds(toNumber(barPos.get(b)!)) - t0);
  const inRange = notes.filter((n) => n.bar >= from && n.bar <= to).sort((a, b) => a.start - b.start || a.key - b.key);
  const duration = barStarts.get(to + 1) ?? 0;
  return { notes: inRange, barStarts, duration: Math.max(duration, ...inRange.map((n) => n.start + n.duration)) };
}

/** Key number of the diatonic neighbour above (+1) or below (-1), following the key signature. */
function neighbour(p: Pitch, dir: 1 | -1, fifths: number): number {
  const idx = STEPS.indexOf(p.step) + dir;
  const step = STEPS[((idx % 7) + 7) % 7]!;
  const octave = p.octave + Math.floor(idx / 7);
  const sharps = ["F", "C", "G", "D", "A", "E", "B"];
  const alter = fifths > 0 && sharps.slice(0, fifths).includes(step) ? 1 : fifths < 0 && [...sharps].reverse().slice(0, -fifths).includes(step) ? -1 : 0;
  return keyNumber({ step, alter, octave });
}


