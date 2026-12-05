import { applyOps, OpError, summarize, type Op } from "@musica/core";
import { engrave } from "@musica/engrave";
import { lastBar, parse, firstBar } from "@musica/format";
import { perform } from "@musica/audio";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { GUIDE, INSTRUCTIONS } from "@/lib/server/guide";
import { normalizePassphrase } from "@/lib/server/passphrase";
import { agentEdit, readSession, SessionError } from "@/lib/server/sessions";
import { StoreUnavailable } from "@/lib/server/store";

const session = z.string().describe("The session passphrase shown in musica: seven words joined by hyphens.");
const range = {
  from: z.number().int().optional().describe("First bar (default: the first)."),
  to: z.number().int().optional().describe("Last bar (default: the last)."),
};

const opSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("write"), text: z.string() }),
  z.object({ op: z.literal("header"), text: z.string() }),
  z.object({ op: z.literal("clear"), from: z.number().int(), to: z.number().int(), voices: z.array(z.string()).optional() }),
  z.object({ op: z.literal("insert_bars"), before: z.number().int(), count: z.number().int() }),
  z.object({ op: z.literal("remove_bars"), from: z.number().int(), to: z.number().int() }),
  z.object({ op: z.literal("transpose"), from: z.number().int(), to: z.number().int(), interval: z.string(), voices: z.array(z.string()).optional() }),
  z.object({ op: z.literal("remove_voice"), voice: z.string() }),
  z.object({ op: z.literal("remove_part"), part: z.string() }),
  z.object({ op: z.literal("replace"), source: z.string() }),
]);

type Content = { content: { type: "text"; text: string }[]; isError?: boolean };
const ok = (data: unknown): Content => ({ content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }] });
const fail = (message: string): Content => ({ content: [{ type: "text", text: message }], isError: true });

/** Runs a tool body with the passphrase checked; errors become tool errors, never leaking the passphrase. */
async function withSession(raw: string, fn: (passphrase: string) => Promise<Content>): Promise<Content> {
  const p = normalizePassphrase(raw);
  if (!p) return fail("That is not a session passphrase (seven words joined by hyphens). Ask the person to copy it from musica.");
  try {
    return await fn(p);
  } catch (e) {
    if (e instanceof SessionError || e instanceof OpError || e instanceof StoreUnavailable) return fail(e.message);
    console.error("musica mcp: unexpected error", e instanceof Error ? e.message : e);
    return fail("Something went wrong on the server.");
  }
}

function sliceSource(source: string, from?: number, to?: number): string {
  if (from === undefined && to === undefined) return source;
  return source
    .split("\n")
    .filter((line) => {
      const m = /^(?:at\s+)?(\d+)[\s+:]/.exec(line);
      if (!m) return !/^\d/.test(line);
      const bar = Number(m[1]);
      return (from === undefined || bar >= from) && (to === undefined || bar <= to);
    })
    .join("\n");
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "guide",
      { title: "Format guide", description: "The .musica text format and the edit ops, with an example. Read this once before editing.", inputSchema: z.object({}) },
      async () => ok(GUIDE),
    );

    server.registerTool(
      "read_score",
      {
        title: "Read the score",
        description: "Returns the session's score as .musica text (optionally only bars from…to, plus the header), its version, an overview and pending proposals.",
        inputSchema: z.object({ session, ...range }),
      },
      async ({ session: s, from, to }) =>
        withSession(s, async (p) => {
          const { doc } = await readSession(p);
          return ok({
            version: doc.version,
            agentEditsApplyDirectly: doc.agentDirect,
            overview: summarize(parse(doc.source).score),
            pendingProposals: doc.proposals.map((x) => ({ id: x.id, summary: x.summary, changedBars: x.changedBars })),
            source: sliceSource(doc.source, from, to),
          });
        }),
    );

    server.registerTool(
      "edit_score",
      {
        title: "Edit the score",
        description:
          "Applies a list of ops as one change. Unless the person allowed direct edits, this creates a proposal they accept or reject in musica. Give a one-line summary of the musical change. Pass base_version (from read_score) to refuse the edit if the score changed meanwhile.",
        inputSchema: z.object({ session, ops: z.array(opSchema).min(1).max(200), summary: z.string().max(500), base_version: z.number().int().optional() }),
      },
      async ({ session: s, ops, summary, base_version }) =>
        withSession(s, async (p) => {
          const r = await agentEdit(p, ops as Op[], summary, base_version);
          return ok({
            ...(r.applied ? { applied: true, version: r.version } : { applied: false, proposal: r.proposalId, note: "Waiting for the person to accept or reject it in musica." }),
            changedBars: r.changedBars,
            warnings: r.warnings.map((w) => w.message),
          });
        }),
    );

    server.registerTool(
      "check_edit",
      {
        title: "Check an edit",
        description: "Dry run: validates ops against the current score without changing anything. Returns the bars that would change, warnings, and the resulting text of those bars.",
        inputSchema: z.object({ session, ops: z.array(opSchema).min(1).max(200) }),
      },
      async ({ session: s, ops }) =>
        withSession(s, async (p) => {
          const { doc } = await readSession(p);
          const r = applyOps(parse(doc.source).score, ops as Op[]);
          const bars = r.changedBars;
          return ok({ valid: true, changedBars: bars, warnings: r.warnings.map((w) => w.message), result: bars.length ? sliceSource(r.source, Math.min(...bars), Math.max(...bars)) : "" });
        }),
    );

    server.registerTool(
      "render",
      {
        title: "Render bars",
        description: "Engraves bars from…to as an SVG image (text). Pending proposals are not included.",
        inputSchema: z.object({ session, ...range, width: z.number().int().min(300).max(2400).optional() }),
      },
      async ({ session: s, from, to, width }) =>
        withSession(s, async (p) => {
          const { doc } = await readSession(p);
          const score = parse(doc.source).score;
          const r = engrave(score, { width: width ?? 1000, ...(from !== undefined ? { from } : {}), ...(to !== undefined ? { to } : {}), fontUrl: "https://musica.teammirae.com/fonts/Bravura.woff2" });
          return ok(r.svg);
        }),
    );

    server.registerTool(
      "perform",
      {
        title: "Inspect the performance",
        description:
          "How the bars will sound: each note's start and length in seconds, frequency in Hz (after tuning), sounding key, expression level, voice and bar. Data only; audio is generated on the person's device.",
        inputSchema: z.object({ session, ...range, limit: z.number().int().min(1).max(2000).optional() }),
      },
      async ({ session: s, from, to, limit }) =>
        withSession(s, async (p) => {
          const { doc } = await readSession(p);
          const score = parse(doc.source).score;
          const perf = perform(score, { from: from ?? firstBar(score), to: to ?? lastBar(score) });
          const r3 = (n: number) => Math.round(n * 1000) / 1000;
          return ok({
            duration: r3(perf.duration),
            barStarts: Object.fromEntries([...perf.barStarts].map(([b, t]) => [b, r3(t)])),
            notes: perf.notes.slice(0, limit ?? 400).map((n) => ({ t: r3(n.start), dur: r3(n.duration), hz: Math.round(n.frequency * 100) / 100, key: n.key, gain: r3(n.gain), voice: n.voice, bar: n.bar })),
            truncated: perf.notes.length > (limit ?? 400),
          });
        }),
    );
  },
  { serverInfo: { name: "musica", version: "0.1.0" }, instructions: INSTRUCTIONS },
);

export { handler as GET, handler as POST, handler as DELETE };

