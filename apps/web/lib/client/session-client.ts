/** Browser side of accountless sessions: the passphrase travels in a header, never in a URL. */
import type { Op } from "@musica/core";

export interface Proposal {
  readonly id: string;
  readonly summary: string;
  readonly ops: readonly Op[];
  readonly changedBars: readonly number[];
  readonly baseVersion: number;
  readonly createdAt: number;
}

export interface SessionState {
  readonly source: string;
  readonly version: number;
  readonly rev: number;
  readonly agentDirect: boolean;
  readonly proposals: readonly Proposal[];
  readonly lastAuthor: "browser" | "agent";
}

export class SessionGone extends Error {}
export class Conflict extends Error {}

async function call<T>(path: string, passphrase: string | null, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(passphrase ? { "x-musica-session": passphrase } : {}), ...init.headers },
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 404) throw new SessionGone(body.error ?? "Session not found");
  if (res.status === 409) throw new Conflict(body.error ?? "Conflict");
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}

export const createSession = (source: string) => call<{ passphrase: string; version: number }>("/api/sessions", null, { method: "POST", body: JSON.stringify({ source }) });
export const getSession = (p: string) => call<SessionState>("/api/session", p);
export const getRev = (p: string) => call<{ rev: number }>("/api/session/rev", p);
export const saveSource = (p: string, source: string, baseVersion: number) =>
  call<{ version: number; rev: number }>("/api/session/source", p, { method: "PUT", body: JSON.stringify({ source, baseVersion }) });
export const resolveProposal = (p: string, id: string, accept: boolean) =>
  call<{ version: number }>("/api/session/proposals", p, { method: "POST", body: JSON.stringify({ id, accept }) });
export const setAgentDirect = (p: string, agentDirect: boolean) => call<{ agentDirect: boolean }>("/api/session", p, { method: "PATCH", body: JSON.stringify({ agentDirect }) });
export const rotate = (p: string) => call<{ passphrase: string }>("/api/session/rotate", p, { method: "POST" });
export const endSession = (p: string) => call<{ ended: boolean }>("/api/session", p, { method: "DELETE" });
