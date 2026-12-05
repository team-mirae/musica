import { errorResponse, json } from "@/lib/server/http";
import { resolveProposal, SessionError } from "@/lib/server/sessions";
import { countMiss, guard } from "../guard";

/** Accept or reject a proposal: { id, accept }. */
export async function POST(req: Request) {
  try {
    const p = await guard(req);
    const body = (await req.json().catch(() => null)) as { id?: unknown; accept?: unknown } | null;
    if (typeof body?.id !== "string" || typeof body.accept !== "boolean") throw new SessionError("Send { id, accept }.", 400);
    return json(await resolveProposal(p, body.id, body.accept));
  } catch (e) {
    await countMiss(req, e);
    return errorResponse(e);
  }
}
