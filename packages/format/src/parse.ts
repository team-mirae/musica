/**
 * Parser for .musica 0.1 text. Produces a Score plus diagnostics; it keeps
 * going after an error so every problem in a file is reported at once.
 */

import { ZERO, type Rational } from "./rational.ts";
import {
  ARTICULATIONS,
  CLEFS,
  DYNAMICS,
  META_KEYS,
  type Articulation,
  type BarLine,
  type ChordNote,
  type Clef,
  type Directive,
  type Dynamic,
  type LyricLine,
  type MusicEvent,
  type Part,
  type Position,
  type Score,
  type TempoMark,
  type TimeSignature,
  type TuningSpec,
  type Tuplet,
  type Voice,
} from "./score.ts";
import { ID, parseDuration, parseFraction, parsePitch, parsePitchClass, parseUnit, scanString, unquote, VERSION, words } from "./syntax.ts";
import { instrument } from "./instruments.ts";

export interface Diagnostic {
  readonly severity: "error" | "warning";
  /** 1-based line number in the source, when known. */
  readonly line?: number;
  readonly bar?: number;
  readonly voice?: string;
  readonly message: string;
}

export interface ParseResult {
  readonly score: Score;
  readonly diagnostics: Diagnostic[];
}

const TEMPERAMENT_IDS = new Set(["equal", "meantone", "werckmeister3", "vallotti", "kirnberger3"]);

function attrs(ws: string[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const w of ws) {
    const eq = w.indexOf("=");
    if (eq <= 0) throw new SyntaxError(`expected key=value, got "${w}"`);
    m.set(w.slice(0, eq), w.slice(eq + 1));
  }
  return m;
}

function parsePosition(text: string): Position {
  const m = /^(\d+)(?:\+(\d+(?:\/\d+)?))?$/.exec(text);
  if (!m) throw new SyntaxError(`invalid position "${text}" (examples: 5, 5+1/2)`);
  return { bar: Number(m[1]), offset: m[2] ? parseFraction(m[2]) : ZERO };
}

function parseTempoMark(ws: string[]): TempoMark {
  let unit = parseUnit("q");
  let bpm: number | undefined;
  let text: string | undefined;
  for (const w of ws) {
    if (w.startsWith('"')) text = unquote(w);
    else {
      const m = /^([whqes]\.*)=(\d+(?:\.\d+)?)$/.exec(w);
      if (!m) throw new SyntaxError(`invalid tempo "${w}" (example: q=72, q.=60)`);
      unit = parseUnit(m[1]!);
      bpm = Number(m[2]);
      if (!(bpm > 0 && bpm < 1000)) throw new SyntaxError(`tempo ${bpm} out of range`);
    }
  }
  if (bpm === undefined && text === undefined) throw new SyntaxError("tempo needs a value (q=72), a text (\"Allegro\") or both");
  return { unit, ...(bpm !== undefined ? { bpm } : {}), ...(text !== undefined ? { text } : {}) };
}

function parseTime(w: string | undefined): TimeSignature {
  if (w === "c") return { groups: [4], den: 4, symbol: "common" };
  if (w === "c|") return { groups: [2], den: 2, symbol: "cut" };
  const m = /^(\d+(?:\+\d+)*)\/(\d+)$/.exec(w ?? "");
  if (!m) throw new SyntaxError(`invalid time signature "${w}" (examples: 4/4, 6/8, 3+2+3/8, c, c|)`);
  const groups = m[1]!.split("+").map(Number);
  const den = Number(m[2]);
  if (![1, 2, 4, 8, 16, 32].includes(den) || groups.some((g) => g < 1 || g > 32)) throw new SyntaxError(`invalid time signature "${w}"`);
  return { groups, den };
}

function parseTuning(ws: string[]): TuningSpec {
  const [system, ...rest] = ws;
  const plain = rest.filter((w) => !w.includes("="));
  const a = attrs(rest.filter((w) => w.includes("=")));
  const a4 = Number(a.get("a4") ?? 440);
  const offset = Number(a.get("offset") ?? 0);
  if (!(a4 > 0) || !Number.isFinite(offset)) throw new SyntaxError("tuning a4 must be positive and offset a number");
  switch (system) {
    case "tempered": {
      const t = plain[0] ?? "equal";
      if (!TEMPERAMENT_IDS.has(t)) throw new SyntaxError(`unknown temperament "${t}" (${[...TEMPERAMENT_IDS].join(", ")})`);
      return { system, temperament: t, a4, offset };
    }
    case "just": {
      const tonic = a.get("tonic");
      if (!tonic) throw new SyntaxError("just intonation needs an explicit tonic=… (for example tonic=c)");
      return { system, tonic: parsePitchClass(tonic), a4, offset };
    }
    case "cents": {
      const anchor = a.get("anchor") ?? "c";
      const cents = plain.map(Number);
      if (cents.length !== 12 || cents.some((c) => !Number.isFinite(c))) throw new SyntaxError("a cents tuning needs twelve numbers");
      return { system, anchor: parsePitchClass(anchor), cents, a4, offset };
    }
    default:
      throw new SyntaxError(`unknown tuning system "${system}" (tempered, just, cents)`);
  }
}

function parseDirective(ws: string[], at: Position): Directive {
  const [kind, ...rest] = ws;
  switch (kind) {
    case "key": {
      if (rest[0] === "none") return { kind, at, key: "none" };
      const [tonic, mode] = rest;
      if (!tonic || (mode !== "major" && mode !== "minor")) throw new SyntaxError("key needs a tonic and major or minor (key ef major), or none");
      return { kind, at, key: { tonic: parsePitchClass(tonic), mode } };
    }
    case "time":
      return { kind, at, time: parseTime(rest[0]) };
    case "tempo":
      return { kind, at, tempo: parseTempoMark(rest) };
    case "rit":
    case "accel": {
      const untilIndex = rest.indexOf("until");
      if (untilIndex < 0 || !rest[untilIndex + 1]) throw new SyntaxError(`${kind} needs a target and an end bar: ${kind} q=50 until 12`);
      const until = Number(rest[untilIndex + 1]);
      if (!Number.isInteger(until)) throw new SyntaxError(`invalid bar "${rest[untilIndex + 1]}"`);
      return { kind, at, target: parseTempoMark(rest.slice(0, untilIndex)), until };
    }
    case "tuning":
      return { kind, at, tuning: parseTuning(rest) };
    default:
      throw new SyntaxError(`unknown directive "${kind}"`);
  }
}

/** Parses the event list of one bar line. */
export function parseEvents(src: string): MusicEvent[] {
  const events: MusicEvent[] = [];
  let i = 0;
  let tuplet: Tuplet | undefined;
  let group = 0;
  const peek = () => src[i];
  const fail = (msg: string): never => {
    throw new SyntaxError(`${msg} at column ${i + 1}`);
  };
  const skipSpace = () => {
    while (i < src.length && /\s/.test(src[i]!)) i++;
  };
  const readWhile = (re: RegExp) => {
    const start = i;
    while (i < src.length && re.test(src[i]!)) i++;
    return src.slice(start, i);
  };

  while (true) {
    skipSpace();
    if (i >= src.length) break;
    if (peek() === "#") break;
    if (peek() === "{") {
      if (tuplet) fail("tuplets cannot be nested in format 0.1");
      i++;
      const m = /^(\d+):(\d+)/.exec(src.slice(i));
      if (!m) fail("a tuplet starts with its ratio, like {3:2");
      i += m![0].length;
      tuplet = { actual: Number(m![1]), normal: Number(m![2]), group: group++ };
      if (tuplet.actual < 1 || tuplet.normal < 1) fail("invalid tuplet ratio");
      continue;
    }
    if (peek() === "}") {
      if (!tuplet) fail("} without a tuplet");
      tuplet = undefined;
      i++;
      continue;
    }

    const grace = peek() === "^";
    if (grace) i++;
    let notes: ChordNote[] | undefined;
    let kind: "note" | "rest" | "space" | "barRest";
    if (peek() === "<") {
      i++;
      notes = [];
      while (true) {
        skipSpace();
        if (peek() === ">") {
          i++;
          break;
        }
        if (i >= src.length) fail("unclosed chord <");
        const t = readWhile(/[a-g0-9sfn\-]/);
        if (!t) fail(`unexpected "${peek()}" in chord`);
        const tie = peek() === "~";
        if (tie) i++;
        notes.push({ pitch: parsePitch(t), tie });
      }
      if (notes.length === 0) fail("empty chord");
      kind = "note";
    } else if (peek() === "R") {
      i++;
      kind = "barRest";
    } else if (peek() === "r" || (peek() === "s" && !/[a-g]/.test(src[i - 1] ?? " "))) {
      kind = peek() === "r" ? "rest" : "space";
      i++;
    } else {
      const t = readWhile(/[a-g0-9sfn\-]/);
      if (!t) fail(`unexpected "${peek()}"`);
      const tie = peek() === "~";
      if (tie) i++;
      notes = [{ pitch: parsePitch(t), tie }];
      kind = "note";
    }
    if (grace && kind !== "note") fail("only notes and chords can be grace notes");

    let duration;
    if (kind !== "barRest") {
      if (peek() !== "/") fail("expected a duration such as /4");
      i++;
      duration = parseDuration(readWhile(/[\d.]/));
    }

    // Modifiers.
    let tieAll = false;
    let slurStart = false;
    let slurEnd = false;
    const articulations: Articulation[] = [];
    let dynamic: Dynamic | undefined;
    let hairpin: "<" | ">" | "." | undefined;
    let cents: number | undefined;
    let text: string | undefined;
    while (i < src.length && !/\s/.test(src[i]!) && src[i] !== "}") {
      const c = src[i]!;
      if (c === "~") {
        tieAll = true;
        i++;
      } else if (c === "(") {
        slurStart = true;
        i++;
      } else if (c === ")") {
        slurEnd = true;
        i++;
      } else if (c === "!") {
        i++;
        if (peek() === "<" || peek() === ">" || peek() === ".") {
          hairpin = src[i++] as "<" | ">" | ".";
        } else {
          const d = readWhile(/[a-z]/);
          if (!DYNAMICS.includes(d as Dynamic)) fail(`unknown dynamic "!${d}" (${DYNAMICS.join(" ")})`);
          dynamic = d as Dynamic;
        }
      } else if (c === "'") {
        i++;
        const a = readWhile(/[a-z]/);
        if (!ARTICULATIONS.includes(a as Articulation)) fail(`unknown articulation "'${a}" (${ARTICULATIONS.join(" ")})`);
        if (!articulations.includes(a as Articulation)) articulations.push(a as Articulation);
      } else if (c === "@") {
        i++;
        const n = readWhile(/[+\-\d.]/);
        cents = Number(n);
        if (!n || !Number.isFinite(cents)) fail(`invalid cents offset "@${n}"`);
      } else if (c === '"') {
        const end = scanString(src, i);
        text = unquote(src.slice(i, end));
        i = end;
      } else {
        fail(`unexpected "${c}"`);
      }
    }
    const mods = {
      slurStart,
      slurEnd,
      articulations,
      ...(dynamic ? { dynamic } : {}),
      ...(hairpin ? { hairpin } : {}),
      ...(cents !== undefined ? { cents } : {}),
      ...(text !== undefined ? { text } : {}),
    };
    if (tuplet && kind === "barRest") fail("R cannot be inside a tuplet");
    const tup = tuplet ? { tuplet } : {};
    if (kind === "note") {
      events.push({ kind, notes: notes!.map((n) => (tieAll ? { ...n, tie: true } : n)), duration: duration!, grace, ...tup, ...mods });
    } else if (kind === "rest") {
      events.push({ kind, duration: duration!, ...tup, ...mods });
    } else if (kind === "space") {
      events.push({ kind, duration: duration!, ...tup });
    } else {
      events.push({ kind, ...mods });
    }
  }
  if (tuplet) throw new SyntaxError("unclosed tuplet {");
  return events;
}

export function parse(source: string): ParseResult {
  const diagnostics: Diagnostic[] = [];
  const meta: Record<string, string> = {};
  const parts: Part[] = [];
  const voices: Voice[] = [];
  const directives: Directive[] = [];
  const lines: BarLine[] = [];
  const lyrics: LyricLine[] = [];
  let pickup: Rational | undefined;
  let version = "";
  const seenLines = new Set<string>();

  const srcLines = source.split(/\r?\n/);
  srcLines.forEach((raw, index) => {
    const line = index + 1;
    const err = (message: string, extra: Partial<Diagnostic> = {}) => diagnostics.push({ severity: "error", line, message, ...extra });
    try {
      const barMatch = /^\s*(\d+)\s+([A-Za-z][A-Za-z0-9_-]*)(?:\s+ly(\d*))?\s*:(.*)$/.exec(raw);
      if (barMatch) {
        const bar = Number(barMatch[1]);
        const voice = barMatch[2]!;
        if (barMatch[3] !== undefined) {
          const verse = barMatch[3] === "" ? 1 : Number(barMatch[3]);
          const syllables = words(barMatch[4]!).map((w) => (w.startsWith('"') ? unquote(w) : w));
          lyrics.push({ bar, voice, verse, syllables });
          return;
        }
        const key = `${bar} ${voice}`;
        if (seenLines.has(key)) {
          err(`bar ${bar} of voice ${voice} is written twice`, { bar, voice });
          return;
        }
        seenLines.add(key);
        try {
          lines.push({ bar, voice, events: parseEvents(barMatch[4]!) });
        } catch (e) {
          err(`bar ${bar} ${voice}: ${(e as Error).message}`, { bar, voice });
        }
        return;
      }

      const ws = words(raw);
      if (ws.length === 0) return;
      const [head, ...rest] = ws;
      if (!version) {
        if (head !== "musica") throw new SyntaxError('a .musica file starts with "musica 0.1"');
        version = rest[0] ?? "";
        if (version !== VERSION) err(`unsupported format version "${version}" (this reader supports ${VERSION})`);
        return;
      }
      if ((META_KEYS as readonly string[]).includes(head!)) {
        meta[head!] = unquote(rest.join(" "));
        return;
      }
      switch (head) {
        case "part": {
          const [id, name, ...kv] = rest;
          if (!id || !ID.test(id)) throw new SyntaxError(`invalid part id "${id ?? ""}"`);
          const a = attrs(kv);
          const instr = a.get("instrument") ?? "piano";
          const def = instrument(instr);
          const staves = Number(a.get("staves") ?? def?.clefs.length ?? 1);
          if (!Number.isInteger(staves) || staves < 1 || staves > 4) throw new SyntaxError("staves must be 1 to 4");
          const clefs = (a.get("clefs")?.split(",") ?? def?.clefs.slice(0, staves) ?? ["treble"]) as Clef[];
          for (const c of clefs) if (!CLEFS.includes(c)) throw new SyntaxError(`unknown clef "${c}" (${CLEFS.join(", ")})`);
          while (clefs.length < staves) clefs.push(clefs.length === 0 ? "treble" : "bass");
          const t = a.get("transpose");
          let transpose;
          if (t !== undefined) {
            const m = /^(-?\d+)\/(-?\d+)$/.exec(t);
            if (!m) throw new SyntaxError(`transpose is semitones/steps, for example -2/-1, got "${t}"`);
            transpose = { semitones: Number(m[1]), steps: Number(m[2]) };
          }
          const tune = a.get("tune") !== undefined ? Number(a.get("tune")) : undefined;
          if (tune !== undefined && !Number.isFinite(tune)) throw new SyntaxError("tune must be a number of cents");
          parts.push({
            id,
            name: name ? unquote(name) : id,
            instrument: instr,
            staves,
            clefs: clefs.slice(0, staves),
            ...(transpose ? { transpose } : {}),
            ...(tune !== undefined ? { tune } : {}),
          });
          return;
        }
        case "voice": {
          const [id, part, ...more] = rest;
          if (!id || !ID.test(id) || !part) throw new SyntaxError("voice needs an id and a part: voice S choir staff=1");
          const name = more.find((w) => w.startsWith('"'));
          const a = attrs(more.filter((w) => !w.startsWith('"')));
          voices.push({ id, part, staff: Number(a.get("staff") ?? 1), ...(name ? { name: unquote(name) } : {}) });
          return;
        }
        case "pickup":
          pickup = parseFraction(rest[0] ?? "");
          return;
        case "at": {
          const [pos, ...d] = rest;
          directives.push(parseDirective(d, parsePosition(pos ?? "")));
          return;
        }
        case "key":
        case "time":
        case "tempo":
        case "rit":
        case "accel":
        case "tuning":
          directives.push(parseDirective(ws, { bar: -1, offset: ZERO }));
          return;
        default:
          throw new SyntaxError(`unknown statement "${head}"`);
      }
    } catch (e) {
      err((e as Error).message);
    }
  });

  if (!version) diagnostics.push({ severity: "error", message: 'empty file: a .musica file starts with "musica 0.1"' });
  const first = pickup ? 0 : 1;
  const fixed = directives.map((d) => (d.at.bar === -1 ? { ...d, at: { bar: first, offset: d.at.offset } } : d));
  const score: Score = {
    version: version || VERSION,
    meta,
    parts,
    voices,
    ...(pickup ? { pickup } : {}),
    directives: fixed,
    lines,
    lyrics,
  };
  return { score, diagnostics };
}

