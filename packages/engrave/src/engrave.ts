/**
 * The musica engraver: lays out a Score and draws it as SVG with the Bravura
 * (SMuFL) music font. Everything is measured in staff spaces (sp) and
 * converted to pixels once, so the same layout scales to any size.
 * The methods are documented in docs/methodology/engraving.md.
 */
import {
  add,
  barLength,
  diatonicIndex,
  eventLength,
  firstBar,
  keyAt,
  keyFifths,
  keyNumber,
  lastBar,
  sortedDirectives,
  STEPS,
  timeAt,
  toNumber,
  ZERO,
  type Clef,
  type Directive,
  type MusicEvent,
  type Pitch,
  type Rational,
  type Score,
  type TimeSignature,
} from "@musica/format";
import { ch, G, M } from "./glyphs.ts";

export interface EngraveOptions {
  /** Page width in pixels. */
  readonly width?: number;
  /** Pixels per staff space. */
  readonly sp?: number;
  /** Bars drawn in the proposal colour (signal orange). */
  readonly highlightBars?: ReadonlySet<number>;
  /** URL of Bravura for the embedded @font-face (standalone SVG files). */
  readonly fontUrl?: string;
  /** Draw the title and composer above the music. Default true. */
  readonly header?: boolean;
  /** Only engrave bars from…to (inclusive). */
  readonly from?: number;
  readonly to?: number;
}

export interface BarBox {
  readonly bar: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface EngraveResult {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
  readonly bars: readonly BarBox[];
}

const INK = "#0E1330";
const SIGNAL = "#FF5A36";

/** Diatonic index of each clef's bottom staff line (E4 for treble). */
const CLEF_BOTTOM: Record<Clef, number> = { treble: 30, bass: 18, alto: 24, tenor: 22, treble_8: 23 };
/** Staff position of the clef's reference line, and its glyph. */
const CLEF_GLYPH: Record<Clef, { glyph: number; p: number }> = {
  treble: { glyph: G.gClef, p: 2 },
  treble_8: { glyph: G.gClef8vb, p: 2 },
  bass: { glyph: G.fClef, p: 6 },
  alto: { glyph: G.cClef, p: 4 },
  tenor: { glyph: G.cClef, p: 6 },
};
/** Key signature staff positions (0 = bottom line), sharps then flats. */
const KEY_POS: Record<Clef, { sharps: number[]; flats: number[] }> = {
  treble: { sharps: [8, 5, 9, 6, 3, 7, 4], flats: [4, 7, 3, 6, 2, 5, 1] },
  treble_8: { sharps: [8, 5, 9, 6, 3, 7, 4], flats: [4, 7, 3, 6, 2, 5, 1] },
  bass: { sharps: [6, 3, 7, 4, 1, 5, 2], flats: [2, 5, 1, 4, 0, 3, -1] },
  alto: { sharps: [7, 4, 8, 5, 2, 6, 3], flats: [3, 6, 2, 5, 1, 4, 0] },
  tenor: { sharps: [2, 6, 3, 7, 4, 8, 5], flats: [5, 8, 4, 7, 3, 6, 2] },
};
const SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "B"];

interface StaffInfo {
  readonly part: string;
  readonly staff: number;
  readonly clef: Clef;
  readonly voices: readonly string[];
  readonly firstOfPart: boolean;
  readonly lastOfPart: boolean;
  readonly partStaves: number;
}

interface Placed {
  readonly e: MusicEvent;
  readonly offset: number;
  readonly length: number;
  readonly voice: string;
  readonly index: number;
}

interface BarPlan {
  readonly bar: number;
  readonly columns: number[];
  readonly widths: number[];
  readonly accSpace: number[];
  readonly header: number;
  readonly minWidth: number;
  readonly keyChange?: number;
  readonly timeChange?: TimeSignature;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const r2 = (n: number) => Math.round(n * 100) / 100;
const flags = (base: number) => (base >= 64 ? 4 : base >= 32 ? 3 : base >= 16 ? 2 : base >= 8 ? 1 : 0);
const keyOf = (n: number) => Math.round(n * 1e6);

/** Accidental glyph for an alteration. */
const ACC_GLYPH: Record<number, number> = { [-2]: G.doubleFlat, [-1]: G.flat, 0: G.natural, 1: G.sharp, 2: G.doubleSharp };

function keyAlter(fifths: number, step: string): number {
  if (fifths > 0) return SHARP_ORDER.slice(0, fifths).includes(step) ? 1 : 0;
  if (fifths < 0) return [...SHARP_ORDER].reverse().slice(0, -fifths).includes(step) ? -1 : 0;
  return 0;
}

function timeGlyphs(t: TimeSignature): { num: string; den: string; symbol?: string } {
  if (t.symbol === "common") return { num: "", den: "", symbol: ch(G.timeSigCommon) };
  if (t.symbol === "cut") return { num: "", den: "", symbol: ch(G.timeSigCut) };
  const digits = (n: number) => [...String(n)].map((d) => ch(G.timeSig0 + Number(d))).join("");
  return { num: t.groups.map(digits).join(ch(G.timeSigPlus)), den: digits(t.den) };
}

function dynamicGlyphs(d: string): string {
  return [...d].map((c) => ch(G.dynamic[c] ?? G.dynamic.f!)).join("");
}

export function engrave(score: Score, options: EngraveOptions = {}): EngraveResult {
  const width = options.width ?? 1000;
  const sp = options.sp ?? 8;
  const hi = options.highlightBars ?? new Set<number>();
  const out: string[] = [];
  const boxes: BarBox[] = [];
  const S = (n: number) => r2(n * sp);

  // ---- Staves --------------------------------------------------------------
  const staves: StaffInfo[] = [];
  for (const p of score.parts) {
    for (let s = 1; s <= p.staves; s++) {
      staves.push({
        part: p.id,
        staff: s,
        clef: p.clefs[s - 1] ?? "treble",
        voices: score.voices.filter((v) => v.part === p.id && v.staff === s).map((v) => v.id),
        firstOfPart: s === 1,
        lastOfPart: s === p.staves,
        partStaves: p.staves,
      });
    }
  }
  const staffOfVoice = new Map<string, number>();
  staves.forEach((st, i) => st.voices.forEach((v) => staffOfVoice.set(v, i)));

  const start = Math.max(firstBar(score), options.from ?? -Infinity);
  const end = Math.min(lastBar(score), options.to ?? Infinity);
  const dirs = sortedDirectives(score);

  // ---- Events per bar --------------------------------------------------------
  const placedByBar = new Map<number, Placed[]>();
  for (let bar = start; bar <= end; bar++) {
    const len = barLength(score, bar);
    const placed: Placed[] = [];
    for (const l of score.lines.filter((x) => x.bar === bar)) {
      let o: Rational = ZERO;
      l.events.forEach((e, index) => {
        const el = eventLength(e, len);
        placed.push({ e, offset: toNumber(o), length: toNumber(el), voice: l.voice, index });
        o = add(o, el);
      });
    }
    placedByBar.set(bar, placed);
  }

  // ---- Accidentals (per staff, per bar, carried across ties) -----------------
  const shownAcc = new Map<string, (number | null)[]>(); // `${bar}|${voice}|${index}` → per chord note
  const tiedInto = new Set<string>(); // `${voice}|${key}` pending ties
  for (let bar = start; bar <= end; bar++) {
    const fifths = keyFifths(keyAt(score, bar));
    const placed = placedByBar.get(bar)!;
    staves.forEach((st, si) => {
      const state = new Map<number, number>(); // diatonic index → current alteration
      const evs = placed.filter((p) => staffOfVoice.get(p.voice) === si).sort((a, b) => a.offset - b.offset);
      for (const p of evs) {
        if (p.e.kind !== "note") continue;
        const shown: (number | null)[] = [];
        for (const n of p.e.notes) {
          const di = diatonicIndex(n.pitch);
          const current = state.get(di) ?? keyAlter(fifths, n.pitch.step);
          const k = `${p.voice}|${keyNumber(n.pitch)}`;
          if (tiedInto.has(k)) {
            tiedInto.delete(k);
            shown.push(null);
          } else shown.push(current === n.pitch.alter ? null : n.pitch.alter);
          state.set(di, n.pitch.alter);
          if (n.tie) tiedInto.add(k);
        }
        shownAcc.set(`${bar}|${p.voice}|${p.index}`, shown);
      }
    });
  }

  // ---- Horizontal spacing ----------------------------------------------------
  const plans: BarPlan[] = [];
  let prevKey = keyFifths(keyAt(score, start));
  let prevTime = timeAt(score, start);
  for (let bar = start; bar <= end; bar++) {
    const placed = placedByBar.get(bar)!;
    const len = toNumber(barLength(score, bar));
    const onsets = [...new Set([0, ...placed.filter((p) => p.e.kind !== "barRest").map((p) => keyOf(p.offset))])].sort((a, b) => a - b).map((k) => k / 1e6);
    const widths: number[] = [];
    const accSpace: number[] = [];
    onsets.forEach((o, i) => {
      const next = onsets[i + 1] ?? len;
      const d = Math.max(next - o, 1 / 64);
      let w = 1.4 + 1.6 * Math.log2(1 + d * 16);
      const at = placed.filter((p) => keyOf(p.offset) === keyOf(o));
      const hasAcc = at.some((p) => (shownAcc.get(`${bar}|${p.voice}|${p.index}`) ?? []).some((a) => a !== null));
      const graces = at.filter((p) => p.e.kind === "note" && p.e.grace).length;
      const dotted = at.some((p) => p.e.kind !== "barRest" && "duration" in p.e && p.e.duration.dots > 0);
      const acc = (hasAcc ? 1.3 : 0) + graces * 1.6;
      if (dotted) w += 0.6;
      widths.push(w + acc);
      accSpace.push(acc);
    });
    const fifths = keyFifths(keyAt(score, bar));
    const time = timeAt(score, bar);
    const keyChange = bar !== start && fifths !== prevKey ? fifths : undefined;
    const timeChange = bar !== start && JSON.stringify(time) !== JSON.stringify(prevTime) ? time : undefined;
    let header = 0;
    if (keyChange !== undefined) header += Math.abs(keyChange) * 1.05 + 1;
    if (timeChange) header += 3;
    prevKey = fifths;
    prevTime = time;
    const pad = 1.4;
    plans.push({
      bar,
      columns: onsets,
      widths,
      accSpace,
      header,
      minWidth: header + pad + widths.reduce((a, b) => a + b, 0) + 0.6,
      ...(keyChange !== undefined ? { keyChange } : {}),
      ...(timeChange ? { timeChange } : {}),
    });
  }

  // ---- Line breaking ---------------------------------------------------------
  const nameWidth = Math.max(0, ...score.parts.map((p) => p.name.length)) * 0.58 * 1.5;
  const hasBrace = score.parts.some((p) => p.staves > 1);
  const margin = 1.5;
  const totalW = width / sp - 2 * margin;
  const showsTime = (bar: number, first: boolean) => first || plans.find((p) => p.bar === bar)?.timeChange !== undefined;
  const systemHeader = (bar: number, first: boolean) => {
    const fifths = keyFifths(keyAt(score, bar));
    return 3.6 + (fifths ? Math.abs(fifths) * 1.05 + 1 : 0) + (showsTime(bar, first) ? 3.2 : 0) + 0.8;
  };
  const leftOf = (first: boolean) => (first ? nameWidth + 1.2 : 0) + (hasBrace ? 1.4 : 0.4);
  const systems: { plans: BarPlan[]; first: boolean; left: number; header: number; stretch: number }[] = [];
  let i = 0;
  while (i < plans.length) {
    const first = systems.length === 0;
    const left = leftOf(first);
    const header = systemHeader(plans[i]!.bar, first);
    const avail = totalW - left - header;
    const sys: BarPlan[] = [];
    let used = 0;
    while (i < plans.length) {
      // A system starts with a fresh header, so a key/time change at its first bar costs nothing extra.
      const w = plans[i]!.minWidth - (sys.length === 0 ? plans[i]!.header : 0);
      if (sys.length > 0 && used + w > avail) break;
      sys.push(plans[i]!);
      used += w;
      i++;
    }
    const last = i >= plans.length;
    let stretch = avail / used;
    if (last && used < avail * 0.65) stretch = Math.min(stretch, 1.35);
    systems.push({ plans: sys, first, left, header, stretch });
  }

  // ---- Vertical layout -------------------------------------------------------
  const voicesWithLyrics = new Map<string, number>();
  for (const l of score.lyrics) voicesWithLyrics.set(l.voice, Math.max(voicesWithLyrics.get(l.voice) ?? 0, l.verse));
  const hasDynamics = (si: number) =>
    score.lines.some((l) => staffOfVoice.get(l.voice) === si && l.events.some((e) => e.kind !== "space" && (e.dynamic || e.hairpin)));
  const staffTops: number[] = [];
  /** Room under each staff for its dynamics and lyrics, in staff spaces. */
  const staffBelow: number[] = [];
  /** Usual space from each staff's bottom line to the next staff's top line. */
  const staffGapAfter: number[] = [];
  let y = 0;
  staves.forEach((st, si) => {
    staffTops.push(y);
    const lyricVerses = Math.max(0, ...st.voices.map((v) => voicesWithLyrics.get(v) ?? 0));
    const multiVoice = st.voices.length > 1;
    const below = (hasDynamics(si) ? (multiVoice ? 4.2 : 2.6) : 0) + lyricVerses * 2.4;
    const gap = st.lastOfPart ? 7 : 5.5;
    staffBelow.push(below);
    staffGapAfter.push(gap + below);
    y += 4 + gap + below;
  });
  const systemStaffHeight = y - (staves.length ? 7 - 4 : 0);
  const topPad = 6;
  const systemGap = 4;
  const headerH = options.header === false ? 0 : score.meta.title ? 7 + (score.meta.composer ? 1 : 0) : 2;

  // ---- Drawing helpers -------------------------------------------------------
  let color = INK;
  const glyph = (x: number, yy: number, cp: number | string, size = 1, extra = "") =>
    out.push(`<text class="m" x="${S(x)}" y="${S(yy)}"${size !== 1 ? ` style="font-size:${S(4 * size)}px"` : ""}${color !== INK ? ` fill="${color}"` : ""}${extra}>${typeof cp === "number" ? ch(cp) : cp}</text>`);
  const line = (x1: number, y1: number, x2: number, y2: number, w: number) =>
    out.push(`<line x1="${S(x1)}" y1="${S(y1)}" x2="${S(x2)}" y2="${S(y2)}" stroke="${color}" stroke-width="${S(w)}"/>`);
  const text = (x: number, yy: number, s: string, cls: string, anchor = "start") =>
    out.push(`<text class="${cls}" x="${S(x)}" y="${S(yy)}"${anchor !== "start" ? ` text-anchor="${anchor}"` : ""}${color !== INK ? ` fill="${color}"` : ""}>${esc(s)}</text>`);
  const curve = (x1: number, y1: number, x2: number, y2: number, up: boolean, thick: number) => {
    const h = Math.min(2.2, 0.6 + (x2 - x1) * 0.08) * (up ? -1 : 1);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 + h;
    const t = thick * (up ? -1 : 1);
    out.push(
      `<path d="M${S(x1)} ${S(y1)} Q${S(mx)} ${S(my)} ${S(x2)} ${S(y2)} Q${S(mx)} ${S(my + t)} ${S(x1)} ${S(y1)}Z" fill="${color}"/>`,
    );
  };

  // Cross-system spanner state.
  const openTies = new Map<string, { x: number; y: number; up: boolean; system: number }>();
  const openSlurs = new Map<string, { x: number; y: number; up: boolean; system: number }[]>();
  const openHairpins = new Map<string, { x: number; y: number; kind: "<" | ">"; system: number }>();
  const lyricHyphens = new Map<string, { x: number; y: number; system: number }>();

  let cursorY = 1 + headerH;
  if (options.header !== false && score.meta.title) {
    out.push(`<text class="title" x="${r2(width / 2)}" y="${S(4)}" text-anchor="middle">${esc(score.meta.title)}</text>`);
    if (score.meta.composer) out.push(`<text class="composer" x="${S(totalW + margin)}" y="${S(6.5)}" text-anchor="end">${esc(score.meta.composer)}</text>`);
  }

  systems.forEach((sys, sysIndex) => {
    let reach = 8;
    for (const plan of sys.plans) {
      for (const p of placedByBar.get(plan.bar)!) {
        if (staffOfVoice.get(p.voice) !== 0 || p.e.kind !== "note") continue;
        for (const n of p.e.notes) reach = Math.max(reach, diatonicIndex(n.pitch) - CLEF_BOTTOM[staves[0]!.clef] + 7);
      }
    }
    const top = cursorY + Math.max(topPad, (reach - 8) / 2 + 3.5);
    const x0 = margin + sys.left;
    const systemRight = margin + totalW;
    // Staves are spread per system: a gap grows when notes on ledger lines
    // above a staff, or below the one over it, would reach into it.
    const hiP = staves.map(() => 8);
    const loP = staves.map(() => 0);
    for (const plan of sys.plans) {
      for (const p of placedByBar.get(plan.bar)!) {
        const si = staffOfVoice.get(p.voice);
        if (si === undefined || p.e.kind !== "note") continue;
        for (const n of p.e.notes) {
          const pp = diatonicIndex(n.pitch) - CLEF_BOTTOM[staves[si]!.clef];
          hiP[si] = Math.max(hiP[si]!, pp);
          loP[si] = Math.min(loP[si]!, pp);
        }
      }
    }
    const NOTE_CLEARANCE = 1.2;
    const sysTops: number[] = [0];
    for (let si = 1; si < staves.length; si++) {
      const under = Math.max(staffBelow[si - 1]!, -loP[si - 1]! / 2 + 0.6);
      const over = Math.max(0, (hiP[si]! - 8) / 2 + 0.6);
      sysTops.push(sysTops[si - 1]! + 4 + Math.max(staffGapAfter[si - 1]!, under + over + NOTE_CLEARANCE));
    }
    const lastSi = staves.length - 1;
    const sysStaffHeight = staves.length
      ? sysTops[lastSi]! + Math.max(systemStaffHeight - staffTops[lastSi]!, 4 + Math.max(staffBelow[lastSi]!, -loP[lastSi]! / 2 + 0.6) + 1)
      : systemStaffHeight;
    const staffY = (si: number) => top + sysTops[si]!;
    // Highest staff position on the first staff in this system, for marks above it.
    let highP = 8;
    for (const plan of sys.plans) {
      for (const p of placedByBar.get(plan.bar)!) {
        if (staffOfVoice.get(p.voice) !== 0 || p.e.kind !== "note") continue;
        for (const n of p.e.notes) highP = Math.max(highP, diatonicIndex(n.pitch) - CLEF_BOTTOM[staves[0]!.clef] + 7);
      }
    }
    const markY = Math.min(top - 1.2, top + (8 - highP) / 2 - 1.2);
    const posY = (si: number, p: number) => staffY(si) + (8 - p) / 2;
    const firstBarOfSystem = sys.plans[0]!.bar;

    // Staff lines, names, brace, system barline.
    const systemEnd = x0 + sys.header + sys.plans.reduce((w, plan, k) => w + (plan.minWidth - (k === 0 ? plan.header : 0)) * sys.stretch, 0);
    staves.forEach((st, si) => {
      for (let l = 0; l < 5; l++) line(x0, staffY(si) + l, systemEnd, staffY(si) + l, M.staffLine);
      const part = score.parts.find((p) => p.id === st.part)!;
      if (sys.first && st.firstOfPart) {
        const midY = st.partStaves > 1 ? (staffY(si) + staffY(si + st.partStaves - 1) + 4) / 2 : staffY(si) + 2;
        text(x0 - (hasBrace ? 1.6 : 0.6), midY + 0.5, part.name, "name", "end");
      }
      if (st.firstOfPart && st.partStaves > 1) {
        const h = staffY(si + st.partStaves - 1) + 4 - staffY(si);
        out.push(`<text class="m" transform="translate(${S(x0 - 1.1)} ${S(staffY(si) + h)}) scale(1 ${r2(h / 4)})">${ch(G.brace)}</text>`);
      }
    });
    line(x0, staffY(0), x0, staffY(staves.length - 1) + 4, M.thinBarline);
    if (sysIndex > 0) text(x0, staffY(0) - 1.6, String(firstBarOfSystem), "barnum");

    // Clef, key, time at system start.
    const fifths0 = keyFifths(keyAt(score, firstBarOfSystem));
    staves.forEach((st, si) => {
      const c = CLEF_GLYPH[st.clef];
      glyph(x0 + 0.8, posY(si, c.p), c.glyph);
      let kx = x0 + 4.2;
      const kp = KEY_POS[st.clef];
      for (let k = 0; k < Math.abs(fifths0); k++) {
        glyph(kx, posY(si, (fifths0 > 0 ? kp.sharps : kp.flats)[k]!), fifths0 > 0 ? G.sharp : G.flat);
        kx += 1.05;
      }
      if (showsTime(firstBarOfSystem, sys.first)) {
        const t = timeGlyphs(timeAt(score, firstBarOfSystem));
        const tx = x0 + 4.2 + (fifths0 ? Math.abs(fifths0) * 1.05 + 1 : 0.2);
        if (t.symbol) glyph(tx, posY(si, 4), t.symbol);
        else {
          glyph(tx, posY(si, 6), t.num);
          glyph(tx, posY(si, 2), t.den);
        }
      }
    });

    // Bars.
    let bx = x0 + sys.header;
    const sysBottom = staffY(staves.length - 1) + 4;
    sys.plans.forEach((plan, planIndex) => {
      const extraHeader = planIndex === 0 ? 0 : plan.header;
      const barW = (plan.minWidth - (planIndex === 0 ? plan.header : 0)) * sys.stretch;
      const barStart = bx;
      const barEnd = bx + barW;
      const highlighted = hi.has(plan.bar);
      boxes.push({ bar: plan.bar, x: S(barStart), y: S(staffY(0) - 2), width: S(barW), height: S(sysBottom - staffY(0) + 4) });
      if (highlighted) out.push(`<rect x="${S(barStart)}" y="${S(staffY(0) - 2)}" width="${S(barW)}" height="${S(sysBottom - staffY(0) + 4)}" fill="${SIGNAL}" fill-opacity="0.1" rx="${S(0.4)}"/>`);

      // Mid-system key/time changes.
      let hx = barStart + 0.6;
      if (extraHeader) {
        staves.forEach((st, si) => {
          let kx = hx;
          if (plan.keyChange !== undefined) {
            const kp = KEY_POS[st.clef];
            for (let k = 0; k < Math.abs(plan.keyChange); k++) {
              glyph(kx, posY(si, (plan.keyChange > 0 ? kp.sharps : kp.flats)[k]!), plan.keyChange > 0 ? G.sharp : G.flat);
              kx += 1.05;
            }
            kx += 1;
          }
          if (plan.timeChange) {
            const t = timeGlyphs(plan.timeChange);
            if (t.symbol) glyph(kx, posY(si, 4), t.symbol);
            else {
              glyph(kx, posY(si, 6), t.num);
              glyph(kx, posY(si, 2), t.den);
            }
          }
        });
        hx += extraHeader * sys.stretch;
      }

      // Column x positions.
      const colX = new Map<number, number>();
      const colAcc = new Map<number, number>();
      let cx = hx + 1.4 * sys.stretch;
      plan.columns.forEach((o, ci) => {
        colX.set(keyOf(o), cx + plan.accSpace[ci]!);
        colAcc.set(keyOf(o), plan.accSpace[ci]!);
        cx += plan.widths[ci]! * sys.stretch;
      });

      // Directives placed in this bar: tempo, rit./accel., tuning.
      for (const d of dirs.filter((x) => x.at.bar === plan.bar)) {
        const dx = colX.get(keyOf(toNumber(d.at.offset))) ?? barStart + 1;
        const ty = markY;
        if (d.kind === "tempo") drawTempo(d, dx, ty);
        else if (d.kind === "rit" || d.kind === "accel") text(dx, ty, d.kind === "rit" ? "rit." : "accel.", "expr");
        else if (d.kind === "tuning" && !(plan.bar === start && toNumber(d.at.offset) === 0)) text(dx, ty, `tuning: ${d.tuning.system}`, "small");
      }

      // Music, staff by staff.
      staves.forEach((st, si) => {
        const placed = placedByBar.get(plan.bar)!.filter((p) => staffOfVoice.get(p.voice) === si);
        const activeVoices = st.voices.filter((v) => placed.some((p) => p.voice === v && p.e.kind !== "space" && !(p.e.kind === "barRest")));
        const multi = activeVoices.length > 1;
        if (placed.length === 0) {
          // No music on this staff in this bar: a whole-bar rest.
          glyph((barStart + barEnd) / 2 - 0.8, posY(si, 6), G.restWhole);
          return;
        }
        for (const v of st.voices) {
          const vp = placed.filter((p) => p.voice === v);
          if (!vp.length) continue;
          const vIndex = activeVoices.indexOf(v);
          const forcedUp = multi ? vIndex % 2 === 0 : undefined;
          drawVoice(vp, si, v, forcedUp, multi ? (vIndex % 2 === 0 ? 1 : -1) : 0);
        }
      });

      // Barline.
      const isLast = plan.bar === end;
      staves.forEach((st, si) => {
        if (!st.firstOfPart) return;
        const yTop = staffY(si);
        const yBot = staffY(si + st.partStaves - 1) + 4;
        if (isLast) {
          line(barEnd - M.thickBarline - M.barlineSeparation - M.thinBarline / 2, yTop, barEnd - M.thickBarline - M.barlineSeparation - M.thinBarline / 2, yBot, M.thinBarline);
          line(barEnd - M.thickBarline / 2, yTop, barEnd - M.thickBarline / 2, yBot, M.thickBarline);
        } else line(barEnd, yTop, barEnd, yBot, M.thinBarline);
      });
      bx = barEnd;

      function drawTempo(d: Extract<Directive, { kind: "tempo" }>, dx: number, ty: number) {
        let tx = dx;
        if (d.tempo.text) {
          text(tx, ty, d.tempo.text, "tempo");
          tx += d.tempo.text.length * 0.95 + 1;
        }
        if (d.tempo.bpm !== undefined) {
          glyph(tx, ty, (G.metNote[d.tempo.unit.base] ?? G.metNote[4]!) as number, 0.42);
          if (d.tempo.unit.dots) glyph(tx + 1.1, ty, G.metDot, 0.42);
          text(tx + 1.2 + d.tempo.unit.dots * 0.5, ty, `= ${d.tempo.bpm}`, "tempoNum");
        }
      }

      function drawVoice(vp: Placed[], si: number, voice: string, forcedUp: boolean | undefined, restShift: number) {
        const clefBottom = CLEF_BOTTOM[st(si).clef];
        const pOf = (p: Pitch) => diatonicIndex(p) - clefBottom;
        const groupLen = beamGroup(timeAt(score, plan.bar));
        const notes = vp.filter((p) => p.e.kind === "note") as (Placed & { e: Extract<MusicEvent, { kind: "note" }> })[];

        // Beam groups: consecutive flagged notes within one beat group (and tuplet).
        const beams: (typeof notes)[] = [];
        let current: typeof notes = [];
        const flush = () => {
          if (current.length > 1) beams.push(current);
          current = [];
        };
        for (const p of vp) {
          const n = p.e.kind === "note" && !p.e.grace && flags(p.e.duration.base) > 0 ? (p as (typeof notes)[number]) : undefined;
          if (!n) {
            flush();
            continue;
          }
          const prev = current[current.length - 1];
          if (prev) {
            const sameGroup = Math.floor((prev.offset + 1e-9) / groupLen) === Math.floor((n.offset + 1e-9) / groupLen);
            const sameTuplet = prev.e.tuplet?.group === n.e.tuplet?.group;
            if (!(sameGroup || (sameTuplet && n.e.tuplet)) || !(sameTuplet || (!prev.e.tuplet && !n.e.tuplet))) flush();
          }
          current.push(n);
        }
        flush();
        const beamOf = new Map<Placed, (typeof notes)[number][]>();
        for (const b of beams) for (const n of b) beamOf.set(n, b);

        const stemUpFor = (ps: number[]) => {
          if (forcedUp !== undefined) return forcedUp;
          const far = ps.reduce((a, p) => (Math.abs(p - 4) > Math.abs(a - 4) ? p : a), 4);
          return far < 4;
        };

        // Beam geometry first, so stems know where to end.
        const beamY = new Map<Placed, number>();
        const beamDir = new Map<Placed, boolean>();
        for (const b of beams) {
          const all = b.flatMap((n) => n.e.notes.map((x) => pOf(x.pitch)));
          const up = stemUpFor(all);
          const xs = b.map((n) => colX.get(keyOf(n.offset))! + (up ? M.noteheadBlack - M.stem / 2 : M.stem / 2));
          const ends = b.map((n) => {
            const ps = n.e.notes.map((x) => pOf(x.pitch));
            const extreme = up ? Math.max(...ps) : Math.min(...ps);
            return posY(si, extreme) + (up ? -M.stemLength : M.stemLength);
          });
          let slope = (ends[ends.length - 1]! - ends[0]!) / Math.max(1, xs[xs.length - 1]! - xs[0]!);
          slope = Math.max(-0.12, Math.min(0.12, slope));
          let y0 = ends[0]!;
          // Every stem at least 2.75 sp long, measured from its far notehead.
          b.forEach((n, k) => {
            const ps = n.e.notes.map((x) => pOf(x.pitch));
            const yHead = posY(si, up ? Math.max(...ps) : Math.min(...ps));
            const yb = y0 + slope * (xs[k]! - xs[0]!);
            if (up && yb > yHead - 2.75) y0 -= yb - (yHead - 2.75);
            if (!up && yb < yHead + 2.75) y0 += yHead + 2.75 - yb;
          });
          b.forEach((n, k) => {
            beamY.set(n, y0 + slope * (xs[k]! - xs[0]!));
            beamDir.set(n, up);
          });
          // Primary and secondary beams.
          const levels = Math.max(...b.map((n) => flags(n.e.duration.base)));
          const prevColor = color;
          if (b.some(() => highlighted)) color = SIGNAL;
          for (let lv = 1; lv <= levels; lv++) {
            const off = (lv - 1) * (M.beam + M.beamSpacing) * (up ? 1 : -1);
            let run: number[] = [];
            const draw = () => {
              if (!run.length) return;
              const a = run[0]!;
              const z = run[run.length - 1]!;
              let xa = xs[a]! - M.stem / 2;
              let xz = xs[z]! + M.stem / 2;
              if (a === z) {
                // Fractional beam (stub) towards the neighbour.
                if (a > 0) xa = xz - 1.1;
                else xz = xa + 1.1;
              }
              const ya = y0 + slope * (xa - xs[0]!) + off;
              const yz = y0 + slope * (xz - xs[0]!) + off;
              const t = M.beam * (up ? 1 : -1);
              out.push(`<path d="M${S(xa)} ${S(ya)} L${S(xz)} ${S(yz)} L${S(xz)} ${S(yz + t)} L${S(xa)} ${S(ya + t)}Z" fill="${color}"/>`);
              run = [];
            };
            b.forEach((n, k) => {
              if (flags(n.e.duration.base) >= lv) run.push(k);
              else draw();
            });
            draw();
          }
          color = prevColor;
        }

        // Tuplet numbers.
        const tupletGroups = new Map<number, Placed[]>();
        for (const p of vp) if (p.e.kind !== "barRest" && p.e.tuplet) tupletGroups.set(p.e.tuplet.group, [...(tupletGroups.get(p.e.tuplet.group) ?? []), p]);
        for (const [, g] of tupletGroups) {
          const first = g[0]!;
          const last = g[g.length - 1]!;
          const tup = first.e.kind !== "barRest" ? first.e.tuplet! : undefined;
          if (!tup) continue;
          const up = beamDir.get(first) ?? forcedUp ?? true;
          const xa = colX.get(keyOf(first.offset))!;
          const xz = colX.get(keyOf(last.offset))! + M.noteheadBlack;
          const by = beamY.get(first);
          const ty = by !== undefined ? by + (up ? -1.2 : 2) : up ? posY(si, 10) : posY(si, -2) + 1.5;
          text((xa + xz) / 2, ty, String(tup.actual), "tuplet", "middle");
          if (!g.every((p) => beamOf.has(p))) {
            const yb = ty - (up ? 0.6 : -0.6) * -1;
            line(xa, yb, (xa + xz) / 2 - 0.7, yb, 0.1);
            line((xa + xz) / 2 + 0.7, yb, xz, yb, 0.1);
          }
        }

        // Events.
        for (const p of vp) {
          const e = p.e;
          const x = colX.get(keyOf(p.offset)) ?? barStart + 1.5;
          const prevColor = color;
          if (highlighted) color = SIGNAL;
          if (e.kind === "space") {
            color = prevColor;
            continue;
          }
          if (e.kind === "barRest") {
            glyph((barStart + barEnd) / 2 - 0.8, posY(si, 6 + restShift * 2), G.restWhole);
            color = prevColor;
            continue;
          }
          if (e.kind === "rest") {
            const g = [G.restWhole, G.restHalf, G.restQuarter, G.rest8th, G.rest16th, G.rest32nd, G.rest64th][Math.log2(e.duration.base)]!;
            const rp = (e.duration.base === 1 ? 6 : 4) + restShift * 2;
            glyph(x, posY(si, rp), g);
            for (let d = 0; d < e.duration.dots; d++) glyph(x + 1.6 + d * 0.5, posY(si, 5), G.dot);
            drawMarks(e, x, si, true, undefined, posY(si, 8), posY(si, 0));
            color = prevColor;
            continue;
          }

          // Notes and chords.
          const scale = e.grace ? 0.62 : 1;
          const ps = e.notes.map((n) => pOf(n.pitch));
          const up = beamDir.get(p) ?? stemUpFor(ps);
          const base = e.duration.base;
          const head = base === 1 ? G.noteheadWhole : base === 2 ? G.noteheadHalf : G.noteheadBlack;
          const hw = (base === 1 ? M.noteheadWhole : M.noteheadBlack) * scale;
          const order = ps.map((pp, k) => ({ pp, k })).sort((a, b) => a.pp - b.pp);
          const shifted = new Set<number>();
          // Seconds in a chord: alternate noteheads to the other side of the stem.
          for (let k = 1; k < order.length; k++) {
            if (order[k]!.pp - order[k - 1]!.pp === 1 && !shifted.has(order[k - 1]!.k)) shifted.add(up ? order[k]!.k : order[k - 1]!.k);
          }
          const gx = e.grace ? x - (colAcc.get(keyOf(p.offset)) ?? 0) : x;
          const accs = shownAcc.get(`${plan.bar}|${voice}|${p.index}`) ?? [];
          let accCol = 0;
          order
            .slice()
            .reverse()
            .forEach(({ pp, k }) => {
              const a = accs[k];
              const hx2 = gx + (shifted.has(k) ? (up ? hw : -hw) : 0);
              if (a !== null && a !== undefined) {
                const aw = M.accidental[a] ?? 1;
                glyph(gx - 0.25 - aw - accCol * 1.1, posY(si, pp), ACC_GLYPH[a]!, scale);
                accCol = (accCol + 1) % 3;
              }
              glyph(hx2, posY(si, pp), head, scale);
              // Ledger lines.
              const ledgerW = hw + 2 * M.ledgerExtension * scale;
              for (let lp = -2; lp >= pp; lp -= 2) line(hx2 - M.ledgerExtension * scale, posY(si, lp), hx2 - M.ledgerExtension * scale + ledgerW, posY(si, lp), M.ledger);
              for (let lp = 10; lp <= pp; lp += 2) line(hx2 - M.ledgerExtension * scale, posY(si, lp), hx2 - M.ledgerExtension * scale + ledgerW, posY(si, lp), M.ledger);
              for (let d = 0; d < e.duration.dots; d++) glyph(gx + hw + 0.4 + d * 0.5 + (shifted.size && up ? hw : 0), posY(si, pp % 2 === 0 ? pp + 1 : pp), G.dot, scale);
            });

          // Stem and flag.
          const hiP = Math.max(...ps);
          const loP = Math.min(...ps);
          if (base >= 2) {
            const sx = up ? gx + hw - (M.stem / 2) * scale : gx + (M.stem / 2) * scale;
            const yFrom = up ? posY(si, loP) - M.stemUpY : posY(si, hiP) + M.stemUpY;
            let yTo = beamY.get(p);
            if (yTo === undefined) {
              const len = M.stemLength * scale;
              yTo = up ? posY(si, hiP) - len : posY(si, loP) + len;
              // Stems of notes far from the staff reach the middle line.
              if (!e.grace && up && hiP < -1) yTo = Math.min(yTo, posY(si, 4));
              if (!e.grace && !up && loP > 9) yTo = Math.max(yTo, posY(si, 4));
              const fl = flags(base);
              if (fl > 0) glyph(sx - (M.stem / 2) * scale, yTo, (up ? G.flagUp : G.flagDown)[fl - 1]!, scale);
              if (e.grace && fl > 0) line(sx - 0.5, (yFrom + yTo) / 2 + (up ? 0.3 : -0.3), sx + 0.9, (yFrom + yTo) / 2 + (up ? -0.6 : 0.6), 0.1);
            }
            line(sx, yFrom, sx, yTo, M.stem * scale);
          }

          const topY = posY(si, hiP);
          const botY = posY(si, loP);
          drawMarks(e, gx + hw / 2, si, up, e, topY, botY);

          // Ties: close any open tie of this voice into these noteheads, then open new ones.
          for (let k = 0; k < e.notes.length; k++) {
            const kn = `${voice}|${keyNumber(e.notes[k]!.pitch)}`;
            const yN = posY(si, ps[k]!);
            const open = openTies.get(kn);
            if (open) {
              const x1 = open.system === sysIndex ? open.x : x0 + sys.header - 1;
              curve(x1, open.y + (open.up ? 0.6 : -0.6), gx - 0.2, yN + (open.up ? 0.6 : -0.6), !open.up, 0.18);
              openTies.delete(kn);
            }
            if (e.notes[k]!.tie) openTies.set(kn, { x: gx + hw + 0.2, y: yN, up, system: sysIndex });
          }

          // Slurs.
          const slurKey = voice;
          if (e.slurEnd) {
            const st2 = openSlurs.get(slurKey);
            const s = st2?.pop();
            if (s) {
              const x1 = s.system === sysIndex ? s.x : x0 + sys.header - 0.5;
              const yEnd = s.up ? topY - 1.2 : botY + 1.2;
              const y1 = s.system === sysIndex ? s.y : yEnd;
              curve(x1, y1, gx + hw / 2, yEnd, s.up, 0.22);
            }
          }
          if (e.slurStart) {
            const above = !up;
            openSlurs.set(slurKey, [...(openSlurs.get(slurKey) ?? []), { x: gx + hw / 2, y: above ? topY - 1.2 : botY + 1.2, up: above, system: sysIndex }]);
          }

          // Lyrics.
          const syl = lyricFor(plan.bar, voice, p);
          syl.forEach((s, verse) => {
            if (!s || s === "_") return;
            const ly = staffY(si) + 4 + (hasDynamics(si) ? (st(si).voices.length > 1 ? 4.2 : 2.6) : 0) + 2.2 + verse * 2.4;
            const word = s.replace(/-$/, "");
            const hyKey = `${voice}|${verse}`;
            const pending = lyricHyphens.get(hyKey);
            if (pending && pending.system === sysIndex) text((pending.x + gx - word.length * 0.3) / 2 + 0.3, ly, "-", "lyric", "middle");
            lyricHyphens.delete(hyKey);
            text(gx + hw / 2, ly, word, "lyric", "middle");
            if (s.endsWith("-")) lyricHyphens.set(hyKey, { x: gx + hw / 2 + word.length * 0.3, y: ly, system: sysIndex });
          });
          color = prevColor;
        }

        function drawMarks(e: Extract<MusicEvent, { kind: "note" | "rest" }>, cx2: number, si2: number, up: boolean, note: unknown, topY: number, botY: number) {
          const below = up; // articulations go on the notehead side, opposite the stem
          let ay = below ? botY + 1.3 : topY - 1.3;
          if (below && ay < posY(si2, 0) + 0.5 && ay > posY(si2, 8)) ay = Math.max(ay, botY + 1.3);
          for (const a of e.articulations) {
            const map: Record<string, [number, number]> = {
              stacc: [G.staccatoAbove, G.staccatoBelow],
              ten: [G.tenutoAbove, G.tenutoBelow],
              acc: [G.accentAbove, G.accentBelow],
              marc: [G.marcatoAbove, G.marcatoBelow],
            };
            if (map[a]) {
              glyph(cx2 - 0.55, ay, below ? map[a]![1] : map[a]![0]);
              ay += below ? 1.1 : -1.1;
            }
          }
          const fermataUp = !(forcedUp === false);
          if (e.articulations.includes("ferm")) glyph(cx2 - 1.15, fermataUp ? Math.min(topY - 1.6, posY(si2, 10)) : Math.max(botY + 1.6, posY(si2, -2) + 1), fermataUp ? G.fermataAbove : G.fermataBelow);
          const ornY = Math.min(topY - 2.4, posY(si2, 11));
          if (e.articulations.includes("trill")) glyph(cx2 - 0.8, ornY, G.trill);
          if (e.articulations.includes("mord")) glyph(cx2 - 0.8, ornY, G.mordent);
          if (e.articulations.includes("turn")) glyph(cx2 - 0.8, ornY, G.turn);
          if (e.articulations.includes("arp") && note) {
            const y1 = topY - 0.6;
            const y2 = botY + 0.6;
            let d = `M${S(cx2 - 2.2)} ${S(y2)}`;
            for (let yy = y2; yy > y1; yy -= 0.5) d += ` l${S(0.25)} ${S(-0.25)} l${S(-0.25)} ${S(-0.25)}`;
            out.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${S(0.12)}"/>`);
          }
          // Below the staff; further down when a second voice's stems hang there.
          const dynY = posY(si2, 0) + (forcedUp === undefined ? 2.8 : 4.4);
          if (e.dynamic) glyph(cx2 - 1, dynY, dynamicGlyphs(e.dynamic));
          if (e.text) text(cx2 - 0.5, Math.min(topY, posY(si2, 8)) - 1.8, e.text, "expr");
          const hk = voice;
          if (e.hairpin === "<" || e.hairpin === ">") openHairpins.set(hk, { x: cx2 + (e.dynamic ? 2 : 0.4), y: dynY - 0.6, kind: e.hairpin, system: sysIndex });
          else if (e.hairpin === ".") {
            const h = openHairpins.get(hk);
            if (h) {
              const x1 = h.system === sysIndex ? h.x : x0 + sys.header;
              const x2 = cx2 + 1.2;
              const open = 0.9;
              if (h.kind === "<") {
                line(x1, h.y, x2, h.y - open, M.hairpin);
                line(x1, h.y, x2, h.y + open, M.hairpin);
              } else {
                line(x1, h.y - open, x2, h.y, M.hairpin);
                line(x1, h.y + open, x2, h.y, M.hairpin);
              }
              openHairpins.delete(hk);
            }
          }
        }
      }
    });

    // Ties and hairpins still open at the system end run to its edge.
    for (const [, t] of openTies) if (t.system === sysIndex) curve(t.x, t.y + (t.up ? 0.6 : -0.6), systemEnd - 0.3, t.y + (t.up ? 0.6 : -0.6), !t.up, 0.18);
    for (const [, list] of openSlurs) for (const s of list) if (s.system === sysIndex) curve(s.x, s.y, systemEnd - 0.3, s.y, s.up, 0.22);

    cursorY = top + sysStaffHeight + systemGap;
    void markY;
  });

  function st(si: number) {
    return staves[si]!;
  }

  /** Syllables (per verse) for a note event, matching notes in order, skipping graces. */
  function lyricFor(bar: number, voice: string, p: Placed): (string | undefined)[] {
    const ls = score.lyrics.filter((l) => l.bar === bar && l.voice === voice);
    if (!ls.length || p.e.kind !== "note" || p.e.grace) return [];
    const line = score.lines.find((l) => l.bar === bar && l.voice === voice);
    if (!line) return [];
    const idx = line.events.slice(0, p.index).filter((e) => e.kind === "note" && !e.grace).length;
    const outV: (string | undefined)[] = [];
    for (const l of ls) outV[l.verse - 1] = l.syllables[idx];
    return outV;
  }

  const height = Math.ceil(cursorY * sp + sp);
  const font = options.fontUrl ? `@font-face{font-family:Bravura;src:url(${options.fontUrl}) format("woff2");font-display:block}` : "";
  const style = `<style>${font}.m{font-family:Bravura;font-size:${S(4)}px;fill:${INK}}.name,.lyric,.barnum,.small,.tuplet,.title,.composer,.tempo,.tempoNum,.expr{font-family:Inter,system-ui,sans-serif;fill:${INK}}.name{font-size:${S(1.5)}px}.lyric{font-size:${S(1.45)}px}.barnum{font-size:${S(1.1)}px;fill:#4A5070}.small{font-size:${S(1.1)}px;fill:#4A5070}.tuplet{font-size:${S(1.2)}px;font-style:italic}.title{font-size:${S(2.6)}px;font-weight:600}.composer{font-size:${S(1.4)}px}.tempo{font-size:${S(1.5)}px;font-weight:700}.tempoNum{font-size:${S(1.4)}px}.expr{font-size:${S(1.4)}px;font-style:italic}</style>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(score.meta.title ?? "Score")}">${style}${out.join("")}</svg>`;
  return { svg, width, height, bars: boxes };
}

/** Length of a beaming group in whole notes, from the time signature. */
export function beamGroup(t: TimeSignature): number {
  const num = t.groups.reduce((a, b) => a + b, 0);
  if (t.groups.length > 1) return 1 / t.den; // additive metres: beam within each beat unit
  if (t.den === 8 && num % 3 === 0) return 3 / 8;
  if (t.den === 8) return 1 / 4;
  if (t.den === 2) return 1 / 4;
  return 1 / t.den;
}


