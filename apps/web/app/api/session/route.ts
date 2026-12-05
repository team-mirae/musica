import { errorResponse, json } from "@/lib/server/http";
import { endSession, readSession, SessionError, setAgentDirect } from "@/lib/server/sessions";
import { countMiss, guard } from "./guard";

/** The full session state for the browser. */
export async function GET(req: Request) {
  try {
    const p = await guard(req);
    const { doc, rev } = await readSession(p);
    return json({ ...doc, rev });
  } catch (e) {
    await countMiss(req, e);
    return errorResponse(e);
  }
}

/** Settings: { agentDirect: boolean }. */
export async function PATCH(req: Request) {
  try {
    const p = await guard(req);
    const body = (await req.json().catch(() => null)) as { agentDirect?: unknown } | null;
    if (typeof body?.agentDirect !== "boolean") throw new SessionError("Send { agentDirect: true|false }.", 400);
    return json(await setAgentDirect(p, body.agentDirect));
  } catch (e) {
    await countMiss(req, e);
    return errorResponse(e);
  }
}

/** Ends the session: the server copy is deleted at once. */
export async function DELETE(req: Request) {
  try {
    const p = await guard(req);
    await endSession(p);
    return json({ ended: true });
  } catch (e) {
    return errorResponse(e);
  }
}
