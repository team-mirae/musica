import { errorResponse, json } from "@/lib/server/http";
import { saveSource, SessionError } from "@/lib/server/sessions";
import { countMiss, guard } from "../guard";

/** The browser saves the score: { source, baseVersion }. 409 if it changed meanwhile. */
export async function PUT(req: Request) {
  try {
    const p = await guard(req);
    const body = (await req.json().catch(() => null)) as { source?: unknown; baseVersion?: unknown } | null;
    if (typeof body?.source !== "string" || typeof body.baseVersion !== "number") throw new SessionError("Send { source, baseVersion }.", 400);
    return json(await saveSource(p, body.source, body.baseVersion));
  } catch (e) {
    await countMiss(req, e);
    return errorResponse(e);
  }
}
