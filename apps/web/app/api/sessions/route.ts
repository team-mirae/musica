import { clientIp, errorResponse, json, limit } from "@/lib/server/http";
import { createSession, SessionError } from "@/lib/server/sessions";

/** Creates a session for the score in the body and returns its passphrase. */
export async function POST(req: Request) {
  try {
    await limit(`create:${clientIp(req)}`, 20);
    const body = (await req.json().catch(() => null)) as { source?: unknown } | null;
    if (typeof body?.source !== "string") throw new SessionError("Send { source } with the score text.", 400);
    const { passphrase, doc } = await createSession(body.source);
    return json({ passphrase, version: doc.version }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
