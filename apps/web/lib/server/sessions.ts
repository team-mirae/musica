/**
 * Accountless sessions. A session is one score shared between a person's
 * browser and their agents, unlocked by a random passphrase. The server keeps
 * only a short-lived copy keyed by the passphrase's hash.
 * See docs/methodology/sessions.md.
 */
import { applyOps, OpError, summarize, type Op } from "@musica/core";
import { parse, validate } from "@musica/format";
import { newPassphrase, sessionKey } from "./passphrase";
import { getStore } from "./store";

export const MAX_SOURCE_BYTES = 512 * 1024;
export const MAX_PENDING = 20;

export interface Proposal {
  readonly id: string;
  readonly summary: string;
  readonly ops: readonly Op[];
  readonly changedBars: readonly number[];
  readonly baseVersion: number;
  readonly createdAt: number;
}

export interface SessionDoc {
  readonly source: string;
  /** Score version: increases on every change to the score itself. */
  readonly version: number;
  /** When on, agent edits apply directly instead of becoming proposals. */
  readonly agentDirect: boolean;
  readonly proposals: readonly Proposal[];
  readonly createdAt: number;
  readonly updatedAt: number;
  /** Who made the last change: "browser" or "agent". */
  readonly lastAuthor: "browser" | "agent";
}

export class SessionError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** One message for every lookup failure, so responses never reveal which sessions exist. */
export const NOT_FOUND = "No live session matches this passphrase. It may have expired or been ended.";

function checkSource(source: string) {
  if (new TextEncoder().encode(source).length > MAX_SOURCE_BYTES) throw new SessionError("The score is larger than the 512 KB session limit.", 413);
  const { score, diagnostics } = parse(source);
  const errors = [...diagnostics, ...validate(score)].filter((d) => d.severity === "error");
  if (errors.length) throw new SessionError(`The score has errors: ${errors.slice(0, 5).map((d) => d.message).join("; ")}`, 422);
  return score;
}

export async function createSession(source: string): Promise<{ passphrase: string; doc: SessionDoc }> {
  checkSource(source);
  const now = Date.now();
  const doc: SessionDoc = { source, version: 1, agentDirect: false, proposals: [], createdAt: now, updatedAt: now, lastAuthor: "browser" };
  for (let attempt = 0; attempt < 5; attempt++) {
    const passphrase = newPassphrase();
    if (await getStore().create(sessionKey(passphrase), JSON.stringify(doc))) return { passphrase, doc };
  }
  throw new SessionError("Could not create a session; try again.", 503);
}

export async function readSession(passphrase: string): Promise<{ doc: SessionDoc; rev: number }> {
  const got = await getStore().get(sessionKey(passphrase));
  if (!got) throw new SessionError(NOT_FOUND, 404);
  return { doc: JSON.parse(got.data) as SessionDoc, rev: got.rev };
}

export async function sessionRev(passphrase: string): Promise<number> {
  return getStore().rev(sessionKey(passphrase));
}

/** Read-modify-write with compare-and-set, retried on concurrent changes. */
async function mutate<T>(passphrase: string, fn: (doc: SessionDoc) => { doc: SessionDoc; result: T }): Promise<T & { rev: number }> {
  const key = sessionKey(passphrase);
  for (let attempt = 0; attempt < 6; attempt++) {
    const { doc, rev } = await readSession(passphrase);
    const { doc: next, result } = fn(doc);
    const newRev = await getStore().cas(key, rev, JSON.stringify({ ...next, updatedAt: Date.now() }));
    if (newRev === -2) throw new SessionError(NOT_FOUND, 404);
    if (newRev > 0) return { ...result, rev: newRev };
    await new Promise((r) => setTimeout(r, 20 * (attempt + 1)));
  }
  throw new SessionError("The session is busy; try again.", 409);
}

/** The browser saves its score. Fails with 409 if the score changed since baseVersion. */
export function saveSource(passphrase: string, source: string, baseVersion: number) {
  checkSource(source);
  return mutate(passphrase, (doc) => {
    if (doc.version !== baseVersion) throw new SessionError(`The score changed (now version ${doc.version}); reload it before saving.`, 409);
    if (doc.source === source) return { doc, result: { version: doc.version } };
    return { doc: { ...doc, source, version: doc.version + 1, lastAuthor: "browser" }, result: { version: doc.version + 1 } };
  });
}

export function setAgentDirect(passphrase: string, agentDirect: boolean) {
  return mutate(passphrase, (doc) => ({ doc: { ...doc, agentDirect }, result: { agentDirect } }));
}

function apply(source: string, ops: readonly Op[]) {
  try {
    return applyOps(parse(source).score, ops);
  } catch (e) {
    if (e instanceof OpError) throw new SessionError(e.message, 422);
    throw e;
  }
}

/**
 * An agent edit. Applied directly when the session allows it, otherwise
 * stored as a proposal for the person to accept or reject. Either way the
 * ops are validated against the current score first.
 */
export function agentEdit(passphrase: string, ops: readonly Op[], summary: string, baseVersion?: number) {
  return mutate(passphrase, (doc) => {
    if (baseVersion !== undefined && baseVersion !== doc.version) {
      throw new SessionError(`The score changed since version ${baseVersion} (now ${doc.version}). Read it again and redo the edit.`, 409);
    }
    const result = apply(doc.source, ops);
    if (doc.agentDirect) {
      return {
        doc: { ...doc, source: result.source, version: doc.version + 1, lastAuthor: "agent" as const },
        result: { applied: true, version: doc.version + 1, changedBars: result.changedBars, warnings: result.warnings, proposalId: undefined as string | undefined },
      };
    }
    if (doc.proposals.length >= MAX_PENDING) throw new SessionError(`There are already ${MAX_PENDING} pending proposals; wait for the person to review them.`, 429);
    const proposal: Proposal = { id: crypto.randomUUID().slice(0, 8), summary: summary.slice(0, 500), ops, changedBars: result.changedBars, baseVersion: doc.version, createdAt: Date.now() };
    return {
      doc: { ...doc, proposals: [...doc.proposals, proposal] },
      result: { applied: false, version: doc.version, changedBars: result.changedBars, warnings: result.warnings, proposalId: proposal.id },
    };
  });
}

/** Accepts (re-applying the ops to the current score) or rejects a proposal. */
export function resolveProposal(passphrase: string, id: string, accept: boolean) {
  return mutate(passphrase, (doc) => {
    const p = doc.proposals.find((x) => x.id === id);
    if (!p) throw new SessionError("No pending proposal with that id.", 404);
    const rest = doc.proposals.filter((x) => x.id !== id);
    if (!accept) return { doc: { ...doc, proposals: rest }, result: { version: doc.version } };
    const result = apply(doc.source, p.ops);
    return { doc: { ...doc, source: result.source, version: doc.version + 1, proposals: rest, lastAuthor: "agent" as const }, result: { version: doc.version + 1 } };
  });
}

/** Moves the session to a new passphrase; the old one stops working at once. */
export async function rotateSession(passphrase: string): Promise<string> {
  const { doc } = await readSession(passphrase);
  for (let attempt = 0; attempt < 5; attempt++) {
    const next = newPassphrase();
    if (await getStore().create(sessionKey(next), JSON.stringify(doc))) {
      await getStore().delete(sessionKey(passphrase));
      return next;
    }
  }
  throw new SessionError("Could not rotate the passphrase; try again.", 503);
}

export async function endSession(passphrase: string) {
  await getStore().delete(sessionKey(passphrase));
}

export function overview(doc: SessionDoc) {
  return summarize(parse(doc.source).score);
}
