/**
 * Canonical serializer: the same Score always produces the same text, so
 * diffs are minimal and deterministic. Order: header, meta, pickup, parts,
 * voices, opening directives, then each bar (its directives, then voice
 * lines in declaration order, each followed by its lyric lines).
 */
import { compare, ZERO } from "./rational.ts";
import type { Directive, MusicEvent, Score, TempoMark, TimeSignature, TuningSpec } from "./score.ts";
import { META_KEYS } from "./score.ts";
import { firstBar, lastBar, sortedDirectives } from "./query.ts";
import { durationText, fractionText, pitchClassText, pitchText, quote, unitText, VERSION } from "./syntax.ts";

function tempoText(t: TempoMark): string {
  const parts: string[] = [];
  if (t.bpm !== undefined) parts.push(`${unitText(t.unit)}=${t.bpm}`);
  if (t.text !== undefined) parts.push(quote(t.text));
  return parts.join(" ");
}

function timeText(t: TimeSignature): string {
  if (t.symbol === "common") return "c";
  if (t.symbol === "cut") return "c|";
  return `${t.groups.join("+")}/${t.den}`;
}

function tuningText(t: TuningSpec): string {
  const tail = `${t.a4 !== 440 ? ` a4=${t.a4}` : ""}${t.offset !== 0 ? ` offset=${t.offset}` : ""}`;
  switch (t.system) {
    case "tempered":
      return `tuning tempered ${t.temperament}${tail}`;
    case "just":
      return `tuning just tonic=${pitchClassText(t.tonic)}${tail}`;
    case "cents":
      return `tuning cents anchor=${pitchClassText(t.anchor)} ${t.cents.join(" ")}${tail}`;
  }
}

export function directiveText(d: Directive): string {
  switch (d.kind) {
    case "key":
      return d.key === "none" ? "key none" : `key ${pitchClassText(d.key.tonic)} ${d.key.mode}`;
    case "time":
      return `time ${timeText(d.time)}`;
    case "tempo":
      return `tempo ${tempoText(d.tempo)}`;
    case "rit":
    case "accel":
      return `${d.kind} ${tempoText(d.target)} until ${d.until}`;
    case "tuning":
      return tuningText(d.tuning);
  }
}

export function eventText(e: MusicEvent): string {
  let s: string;
  if (e.kind === "space") return `s/${durationText(e.duration)}`;
  if (e.kind === "barRest") s = "R";
  else if (e.kind === "rest") s = `r/${durationText(e.duration)}`;
  else {
    const allTied = e.notes.every((n) => n.tie);
    const body =
      e.notes.length === 1
        ? pitchText(e.notes[0]!.pitch)
        : `<${e.notes.map((n) => `${pitchText(n.pitch)}${n.tie && !allTied ? "~" : ""}`).join(" ")}>`;
    s = `${e.grace ? "^" : ""}${body}/${durationText(e.duration)}${allTied ? "~" : ""}`;
  }
  if (e.slurEnd) s += ")";
  if (e.slurStart) s += "(";
  for (const a of e.articulations) s += `'${a}`;
  if (e.dynamic) s += `!${e.dynamic}`;
  if (e.hairpin) s += `!${e.hairpin}`;
  if (e.cents !== undefined) s += `@${e.cents >= 0 ? "+" : ""}${e.cents}`;
  if (e.text !== undefined) s += quote(e.text);
  return s;
}

export function eventsText(events: readonly MusicEvent[]): string {
  const out: string[] = [];
  let group: number | undefined;
  for (const e of events) {
    const g = e.tuplet?.group;
    if (g !== group) {
      if (group !== undefined) out[out.length - 1] += "}";
      if (g !== undefined && e.tuplet) out.push(`{${e.tuplet.actual}:${e.tuplet.normal} ${eventText(e)}`);
      else out.push(eventText(e));
      group = g;
    } else out.push(eventText(e));
  }
  if (group !== undefined) out[out.length - 1] += "}";
  return out.join(" ");
}

export function serialize(score: Score): string {
  const out: string[] = [`musica ${VERSION}`];
  for (const k of META_KEYS) if (score.meta[k] !== undefined) out.push(`${k} ${quote(score.meta[k]!)}`);
  if (score.pickup) out.push(`pickup ${fractionText(score.pickup)}`);
  out.push("");
  for (const p of score.parts) {
    let s = `part ${p.id} ${quote(p.name)} instrument=${p.instrument} staves=${p.staves} clefs=${p.clefs.join(",")}`;
    if (p.transpose) s += ` transpose=${p.transpose.semitones}/${p.transpose.steps}`;
    if (p.tune !== undefined) s += ` tune=${p.tune}`;
    out.push(s);
  }
  for (const v of score.voices) out.push(`voice ${v.id} ${v.part} staff=${v.staff}${v.name !== undefined ? ` ${quote(v.name)}` : ""}`);

  const start = firstBar(score);
  const dirs = sortedDirectives(score);
  const opening = dirs.filter((d) => d.at.bar === start && compare(d.at.offset, ZERO) === 0);
  const later = dirs.filter((d) => !opening.includes(d));
  for (const d of opening) out.push(directiveText(d));

  const voiceOrder = new Map(score.voices.map((v, i) => [v.id, i]));
  const order = (id: string) => voiceOrder.get(id) ?? Number.MAX_SAFE_INTEGER;
  for (let bar = start; bar <= lastBar(score); bar++) {
    const block: string[] = [];
    for (const d of later.filter((x) => x.at.bar === bar)) {
      const pos = compare(d.at.offset, ZERO) === 0 ? `${bar}` : `${bar}+${fractionText(d.at.offset)}`;
      block.push(`at ${pos} ${directiveText(d)}`);
    }
    const ls = score.lines.filter((l) => l.bar === bar).sort((a, b) => order(a.voice) - order(b.voice) || a.voice.localeCompare(b.voice));
    for (const l of ls) {
      block.push(`${bar} ${l.voice}: ${eventsText(l.events)}`.trimEnd());
      for (const ly of score.lyrics.filter((x) => x.bar === bar && x.voice === l.voice).sort((a, b) => a.verse - b.verse)) {
        block.push(`${bar} ${l.voice} ly${ly.verse === 1 ? "" : ly.verse}: ${ly.syllables.map((s) => (/[\s"#]/.test(s) ? quote(s) : s)).join(" ")}`);
      }
    }
    // Lyrics for voices without a bar line in this bar.
    for (const ly of score.lyrics.filter((x) => x.bar === bar && !ls.some((l) => l.voice === x.voice))) {
      block.push(`${bar} ${ly.voice} ly${ly.verse === 1 ? "" : ly.verse}: ${ly.syllables.join(" ")}`);
    }
    if (block.length) out.push("", ...block);
  }
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n")}\n`;
}
