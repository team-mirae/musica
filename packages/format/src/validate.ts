/**
 * Semantic checks on a parsed Score. Errors make a score unusable (bars that
 * don't add up, references to unknown voices); warnings flag likely mistakes
 * (out-of-range notes, unfinished slurs) without blocking.
 */
import { keyNumber } from "./pitch.ts";
import { add, compare, toString as ratText, ZERO, type Rational } from "./rational.ts";
import type { Diagnostic } from "./parse.ts";
import type { Score } from "./score.ts";
import { instrument } from "./instruments.ts";
import { barLength, firstBar, lastBar } from "./query.ts";
import { eventLength, ID, VERSION } from "./syntax.ts";

export function validate(score: Score): Diagnostic[] {
  const out: Diagnostic[] = [];
  const error = (message: string, extra: Partial<Diagnostic> = {}) => out.push({ severity: "error", message, ...extra });
  const warn = (message: string, extra: Partial<Diagnostic> = {}) => out.push({ severity: "warning", message, ...extra });

  if (score.version !== VERSION) error(`unsupported version ${score.version}`);
  if (score.parts.length === 0) error("the score has no parts");

  const partIds = new Set<string>();
  for (const p of score.parts) {
    if (partIds.has(p.id)) error(`part id "${p.id}" is used twice`);
    partIds.add(p.id);
    if (!instrument(p.instrument)) warn(`unknown instrument "${p.instrument}" for part ${p.id}; it will have no range check and a default sound`);
  }
  const voiceIds = new Set<string>();
  for (const v of score.voices) {
    if (!ID.test(v.id)) error(`invalid voice id "${v.id}"`);
    if (voiceIds.has(v.id)) error(`voice id "${v.id}" is used twice`);
    voiceIds.add(v.id);
    const part = score.parts.find((p) => p.id === v.part);
    if (!part) error(`voice ${v.id} belongs to unknown part "${v.part}"`);
    else if (!Number.isInteger(v.staff) || v.staff < 1 || v.staff > part.staves) error(`voice ${v.id}: staff ${v.staff} does not exist in part ${part.id} (it has ${part.staves})`);
  }
  if (score.voices.length === 0 && score.parts.length > 0) error("the score has no voices; declare at least one: voice v1 <part> staff=1");

  const start = firstBar(score);
  const end = lastBar(score);
  for (const d of score.directives) {
    if (d.at.bar < start || d.at.bar > end) error(`${d.kind} at bar ${d.at.bar} is outside the score (bars ${start}–${end})`);
    else if (compare(d.at.offset, barLength(score, d.at.bar)) >= 0) error(`${d.kind} at bar ${d.at.bar}+${ratText(d.at.offset)} is past the end of the bar`);
    if ((d.kind === "rit" || d.kind === "accel") && d.until <= d.at.bar) error(`${d.kind} at bar ${d.at.bar} must end at a later bar (until ${d.until})`);
  }
  if (score.pickup && compare(score.pickup, ZERO) <= 0) error("pickup must be longer than zero");

  // Bars.
  for (const l of score.lines) {
    const ctx = { bar: l.bar, voice: l.voice };
    if (!voiceIds.has(l.voice)) {
      error(`bar ${l.bar}: unknown voice "${l.voice}"`, ctx);
      continue;
    }
    if (l.bar < start) {
      error(`bar ${l.bar} is before the first bar (${start})${l.bar === 0 ? "; declare a pickup to use bar 0" : ""}`, ctx);
      continue;
    }
    const len = barLength(score, l.bar);
    let total: Rational = ZERO;
    for (const e of l.events) total = add(total, eventLength(e, len));
    const hasBarRest = l.events.some((e) => e.kind === "barRest");
    if (hasBarRest && l.events.length > 1) error(`bar ${l.bar} ${l.voice}: R must be the only event in its bar`, ctx);
    else if (compare(total, len) !== 0) error(`bar ${l.bar} ${l.voice}: events add up to ${ratText(total)} of a whole note, but the bar is ${ratText(len)}`, ctx);
  }

  // Per voice, in bar order: ties, slurs, hairpins, ranges, lyrics.
  for (const v of score.voices) {
    const part = score.parts.find((p) => p.id === v.part);
    const instr = part ? instrument(part.instrument) : undefined;
    const t = part?.transpose ?? instr?.transpose ?? { semitones: 0, steps: 0 };
    const ls = score.lines.filter((l) => l.voice === v.id).sort((a, b) => a.bar - b.bar);
    let slurOpen = 0;
    let hairpinOpen = false;
    let pendingTies: { keys: Set<number>; bar: number } | undefined;
    for (const l of ls) {
      const ctx = { bar: l.bar, voice: v.id };
      for (const e of l.events) {
        if (e.kind === "note" && e.grace) continue;
        if (pendingTies) {
          const keys = e.kind === "note" ? new Set(e.notes.map((n) => keyNumber(n.pitch))) : new Set<number>();
          for (const k of pendingTies.keys) if (!keys.has(k)) error(`bar ${pendingTies.bar} ${v.id}: a tie is not followed by the same note`, { bar: pendingTies.bar, voice: v.id });
          pendingTies = undefined;
        }
        if (e.kind === "space") continue;
        if (e.slurEnd) {
          if (slurOpen === 0) warn(`bar ${l.bar} ${v.id}: slur ends without starting`, ctx);
          else slurOpen--;
        }
        if (e.slurStart) slurOpen++;
        if (e.hairpin === ".") {
          if (!hairpinOpen) warn(`bar ${l.bar} ${v.id}: hairpin ends without starting`, ctx);
          hairpinOpen = false;
        } else if (e.hairpin) hairpinOpen = true;
        if (e.kind === "note") {
          const tied = e.notes.filter((n) => n.tie).map((n) => keyNumber(n.pitch));
          if (tied.length) pendingTies = { keys: new Set(tied), bar: l.bar };
          if (instr) {
            for (const n of e.notes) {
              const sounding = keyNumber(n.pitch) + t.semitones;
              if (sounding < instr.range[0] || sounding > instr.range[1]) warn(`bar ${l.bar} ${v.id}: ${n.pitch.step}${n.pitch.alter > 0 ? "♯".repeat(n.pitch.alter) : "♭".repeat(-n.pitch.alter)}${n.pitch.octave} is outside the usual range of ${instr.name}`, ctx);
            }
          }
        }
      }
    }
    if (pendingTies) warn(`bar ${pendingTies.bar} ${v.id}: the last tie has no note to tie to`, { bar: pendingTies.bar, voice: v.id });
    if (slurOpen > 0) warn(`voice ${v.id}: ${slurOpen} slur(s) never end`);
    if (hairpinOpen) warn(`voice ${v.id}: a hairpin never ends`);
  }

  for (const ly of score.lyrics) {
    const line = score.lines.find((l) => l.bar === ly.bar && l.voice === ly.voice);
    if (!voiceIds.has(ly.voice)) error(`lyrics in bar ${ly.bar}: unknown voice "${ly.voice}"`, { bar: ly.bar });
    const onsets = line ? line.events.filter((e) => e.kind === "note" && !e.grace).length : 0;
    if (ly.syllables.length > onsets) warn(`bar ${ly.bar} ${ly.voice}: ${ly.syllables.length} syllables for ${onsets} notes`, { bar: ly.bar, voice: ly.voice });
  }

  for (let bar = start; bar <= end; bar++) {
    if (!score.lines.some((l) => l.bar === bar) && score.voices.length) warn(`bar ${bar} has no music in any voice; it will be shown as rests`, { bar });
  }
  return out;
}
