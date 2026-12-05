/**
 * Edit operations on a score. Every change, from a person or an agent, is a
 * list of ops applied as one transaction: either all apply and the result has
 * no errors, or nothing changes. See docs/methodology/edit-ops.md.
 */
import {
  firstBar,
  keyNumber,
  lastBar,
  parse,
  parseInterval,
  serialize,
  transposePitch,
  validate,
  compare,
  type BarLine,
  type Diagnostic,
  type Directive,
  type LyricLine,
  type MusicEvent,
  type Score,
} from "@musica/format";

export type Op =
  /** Upserts bar lines ("12 S: …"), lyric lines ("12 S ly: …") and placed directives ("at 12 tempo q=60"). An empty bar line ("12 S:") deletes that line. */
  | { readonly op: "write"; readonly text: string }
  /** Upserts header statements: title/composer…, part, voice, pickup, and opening key/time/tempo/tuning. */
  | { readonly op: "header"; readonly text: string }
  /** Clears the music (and lyrics) of bars from…to, for all voices or the listed ones. The bars remain, as rests. */
  | { readonly op: "clear"; readonly from: number; readonly to: number; readonly voices?: readonly string[] }
  /** Inserts empty bars before a bar number, shifting later bars. */
  | { readonly op: "insert_bars"; readonly before: number; readonly count: number }
  /** Removes bars from…to entirely, shifting later bars back. */
  | { readonly op: "remove_bars"; readonly from: number; readonly to: number }
  /** Transposes notes in bars from…to by an interval such as "M2" or "-P5". Key signatures are not changed. */
  | { readonly op: "transpose"; readonly from: number; readonly to: number; readonly interval: string; readonly voices?: readonly string[] }
  | { readonly op: "remove_voice"; readonly voice: string }
  | { readonly op: "remove_part"; readonly part: string }
  /** Replaces the whole score. */
  | { readonly op: "replace"; readonly source: string };

export class OpError extends Error {
  constructor(
    message: string,
    readonly diagnostics: readonly Diagnostic[] = [],
  ) {
    super(message);
  }
}

function snippet(text: string): Score {
  const { score, diagnostics } = parse(`musica 0.1\n${text}`);
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (errors.length) throw new OpError(errors.map((d) => `${d.line ? `line ${d.line - 1}: ` : ""}${d.message}`).join("; "), errors);
  return score;
}

const sameAt = (a: Directive, b: Directive) => a.kind === b.kind && a.at.bar === b.at.bar && compare(a.at.offset, b.at.offset) === 0;
const inRange = (bar: number, from: number, to: number) => bar >= from && bar <= to;

function shiftBars(score: Score, from: number, by: number): Score {
  const shift = (bar: number) => (bar >= from ? bar + by : bar);
  return {
    ...score,
    lines: score.lines.map((l) => ({ ...l, bar: shift(l.bar) })),
    lyrics: score.lyrics.map((l) => ({ ...l, bar: shift(l.bar) })),
    directives: score.directives.map((d) => {
      const at = { ...d.at, bar: shift(d.at.bar) };
      return d.kind === "rit" || d.kind === "accel" ? { ...d, at, until: shift(d.until) } : { ...d, at };
    }),
  };
}

function applyOne(score: Score, op: Op): Score {
  switch (op.op) {
    case "write": {
      const s = snippet(op.text);
      if (s.parts.length || s.voices.length || Object.keys(s.meta).length) throw new OpError("write takes bar lines, lyric lines and at-directives; use header for parts, voices and titles");
      const placed = s.directives.filter((d) => /^\s*at\s/m.test(op.text));
      if (placed.length !== s.directives.length) throw new OpError('write: directives need a position, for example "at 9 tempo q=60"');
      let lines: BarLine[] = [...score.lines];
      for (const l of s.lines) {
        lines = lines.filter((x) => !(x.bar === l.bar && x.voice === l.voice));
        if (l.events.length) lines.push(l);
      }
      let lyrics: LyricLine[] = [...score.lyrics];
      for (const l of s.lyrics) {
        lyrics = lyrics.filter((x) => !(x.bar === l.bar && x.voice === l.voice && x.verse === l.verse));
        if (l.syllables.length) lyrics.push(l);
      }
      let directives = [...score.directives];
      for (const d of s.directives) directives = [...directives.filter((x) => !sameAt(x, d)), d];
      return { ...score, lines, lyrics, directives };
    }
    case "header": {
      const s = snippet(op.text);
      if (s.lines.length || s.lyrics.length) throw new OpError("header takes header statements only; use write for bars");
      const start = s.pickup ? 0 : firstBar(score);
      const parts = [...score.parts];
      for (const p of s.parts) {
        const i = parts.findIndex((x) => x.id === p.id);
        if (i >= 0) parts[i] = p;
        else parts.push(p);
      }
      const voices = [...score.voices];
      for (const v of s.voices) {
        const i = voices.findIndex((x) => x.id === v.id);
        if (i >= 0) voices[i] = v;
        else voices.push(v);
      }
      let directives = [...score.directives];
      for (const raw of s.directives) {
        const d = { ...raw, at: { ...raw.at, bar: start } } as Directive;
        directives = [...directives.filter((x) => !sameAt(x, d)), d];
      }
      return { ...score, meta: { ...score.meta, ...s.meta }, parts, voices, directives, ...(s.pickup ? { pickup: s.pickup } : {}) };
    }
    case "clear": {
      const hit = (bar: number, voice: string) => inRange(bar, op.from, op.to) && (!op.voices || op.voices.includes(voice));
      return { ...score, lines: score.lines.filter((l) => !hit(l.bar, l.voice)), lyrics: score.lyrics.filter((l) => !hit(l.bar, l.voice)) };
    }
    case "insert_bars": {
      if (!Number.isInteger(op.count) || op.count < 1 || op.count > 500) throw new OpError("insert_bars: count must be 1 to 500");
      if (op.before < Math.max(1, firstBar(score))) throw new OpError(`insert_bars: cannot insert before bar ${op.before}`);
      return shiftBars(score, op.before, op.count);
    }
    case "remove_bars": {
      if (op.from > op.to || op.from < Math.max(1, firstBar(score))) throw new OpError("remove_bars: invalid range");
      const n = op.to - op.from + 1;
      const kept: Score = {
        ...score,
        lines: score.lines.filter((l) => !inRange(l.bar, op.from, op.to)),
        lyrics: score.lyrics.filter((l) => !inRange(l.bar, op.from, op.to)),
        directives: score.directives.filter((d) => !inRange(d.at.bar, op.from, op.to)),
      };
      return shiftBars(kept, op.to + 1, -n);
    }
    case "transpose": {
      const iv = parseInterval(op.interval);
      const tr = (e: MusicEvent): MusicEvent => (e.kind === "note" ? { ...e, notes: e.notes.map((n) => ({ ...n, pitch: transposePitch(n.pitch, iv) })) } : e);
      return {
        ...score,
        lines: score.lines.map((l) => (inRange(l.bar, op.from, op.to) && (!op.voices || op.voices.includes(l.voice)) ? { ...l, events: l.events.map(tr) } : l)),
      };
    }
    case "remove_voice":
      if (!score.voices.some((v) => v.id === op.voice)) throw new OpError(`no voice "${op.voice}"`);
      return { ...score, voices: score.voices.filter((v) => v.id !== op.voice), lines: score.lines.filter((l) => l.voice !== op.voice), lyrics: score.lyrics.filter((l) => l.voice !== op.voice) };
    case "remove_part": {
      if (!score.parts.some((p) => p.id === op.part)) throw new OpError(`no part "${op.part}"`);
      const gone = new Set(score.voices.filter((v) => v.part === op.part).map((v) => v.id));
      return {
        ...score,
        parts: score.parts.filter((p) => p.id !== op.part),
        voices: score.voices.filter((v) => !gone.has(v.id)),
        lines: score.lines.filter((l) => !gone.has(l.voice)),
        lyrics: score.lyrics.filter((l) => !gone.has(l.voice)),
      };
    }
    case "replace": {
      const { score: s, diagnostics } = parse(op.source);
      const errors = diagnostics.filter((d) => d.severity === "error");
      if (errors.length) throw new OpError(`replace: ${errors.map((d) => `line ${d.line}: ${d.message}`).join("; ")}`, errors);
      return s;
    }
  }
}

export interface ApplyResult {
  readonly score: Score;
  readonly source: string;
  readonly warnings: readonly Diagnostic[];
  /** Bars whose music or directives differ from the input. */
  readonly changedBars: readonly number[];
}

/** Text of each bar (directives, lines, lyrics), for change detection. */
export function barTexts(source: string): Map<number, string> {
  const out = new Map<number, string>();
  let current: number | undefined;
  for (const line of source.split("\n")) {
    const m = /^(?:at\s+)?(\d+)[\s+]/.exec(line);
    if (m) current = Number(m[1]);
    else if (!line.trim()) continue;
    else current = undefined;
    if (current !== undefined) out.set(current, `${out.get(current) ?? ""}${line}\n`);
  }
  return out;
}

export function changedBars(before: string, after: string): number[] {
  const a = barTexts(before);
  const b = barTexts(after);
  const bars = new Set([...a.keys(), ...b.keys()]);
  return [...bars].filter((bar) => a.get(bar) !== b.get(bar)).sort((x, y) => x - y);
}

/**
 * Applies ops as one transaction. Throws OpError (with diagnostics) if any op
 * is invalid or the result has errors; the input is never modified.
 */
export function applyOps(score: Score, ops: readonly Op[]): ApplyResult {
  if (ops.length === 0) throw new OpError("no ops");
  if (ops.length > 200) throw new OpError("at most 200 ops per transaction");
  let next = score;
  ops.forEach((op, i) => {
    try {
      next = applyOne(next, op);
    } catch (e) {
      if (e instanceof OpError) throw new OpError(`op ${i + 1} (${op.op}): ${e.message}`, e.diagnostics);
      throw new OpError(`op ${i + 1} (${op.op}): ${(e as Error).message}`);
    }
  });
  // Round-trip through text so the result is exactly what the canonical source says.
  const source = serialize(next);
  const reparsed = parse(source);
  const diagnostics = [...reparsed.diagnostics, ...validate(reparsed.score)];
  const errors = diagnostics.filter((d) => d.severity === "error");
  if (errors.length) throw new OpError(`the result would have errors: ${errors.map((d) => d.message).join("; ")}`, errors);
  return { score: reparsed.score, source, warnings: diagnostics.filter((d) => d.severity === "warning"), changedBars: changedBars(serialize(score), source) };
}

/** A compact overview of a score for agents and the UI. */
export function summarize(score: Score) {
  const keys = new Set<number>();
  for (const l of score.lines) for (const e of l.events) if (e.kind === "note") for (const n of e.notes) keys.add(keyNumber(n.pitch));
  return {
    title: score.meta.title ?? "Untitled",
    composer: score.meta.composer,
    bars: { first: firstBar(score), last: lastBar(score) },
    parts: score.parts.map((p) => ({ id: p.id, name: p.name, instrument: p.instrument, staves: p.staves, clefs: p.clefs })),
    voices: score.voices.map((v) => ({ id: v.id, part: v.part, staff: v.staff, name: v.name })),
    directives: score.directives.length,
    noteCount: score.lines.reduce((n, l) => n + l.events.filter((e) => e.kind === "note").length, 0),
    distinctPitches: keys.size,
  };
}
