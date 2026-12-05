import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { normalizePassphrase } from "./passphrase";
import { SessionError } from "./sessions";
import { getStore, StoreUnavailable } from "./store";

/** Client IP as Vercel reports it. Used only as a rate-limit bucket, never stored. */
export function clientIp(req: Request): string {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

/** Fixed-window rate limit. Throws a 429 SessionError when exceeded. */
export async function limit(bucket: string, max: number, windowSeconds = 60) {
  const n = await getStore().hit(bucket, windowSeconds);
  if (n > max) throw new SessionError("Too many requests; slow down and try again in a minute.", 429);
}

/** The passphrase travels in a header, never in the URL. */
export function passphraseFrom(req: Request): string {
  const p = normalizePassphrase(req.headers.get("x-musica-session") ?? "");
  if (!p) throw new SessionError("Send the session passphrase in the x-musica-session header.", 400);
  return p;
}

export function errorResponse(e: unknown) {
  // Let Next.js see its own control-flow errors (such as "this route is dynamic").
  unstable_rethrow(e);
  if (e instanceof StoreUnavailable) return NextResponse.json({ error: e.message }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (e instanceof SessionError) return NextResponse.json({ error: e.message }, { status: e.status, headers: { "Cache-Control": "no-store" } });
  console.error("musica: unexpected error", e instanceof Error ? e.message : e);
  return NextResponse.json({ error: "Something went wrong on the server." }, { status: 500 });
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
