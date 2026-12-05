import { errorResponse, json } from "@/lib/server/http";
import { NOT_FOUND, SessionError, sessionRev } from "@/lib/server/sessions";
import { countMiss, guard } from "../guard";

/** Cheap change check for polling: the session's revision number. */
export async function GET(req: Request) {
  try {
    const p = await guard(req);
    const rev = await sessionRev(p);
    if (rev === 0) throw new SessionError(NOT_FOUND, 404);
    return json({ rev });
  } catch (e) {
    await countMiss(req, e);
    return errorResponse(e);
  }
}
