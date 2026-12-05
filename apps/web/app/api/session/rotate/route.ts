import { errorResponse, json } from "@/lib/server/http";
import { rotateSession } from "@/lib/server/sessions";
import { countMiss, guard } from "../guard";

/** Issues a new passphrase and invalidates the old one. */
export async function POST(req: Request) {
  try {
    const p = await guard(req);
    return json({ passphrase: await rotateSession(p) });
  } catch (e) {
    await countMiss(req, e);
    return errorResponse(e);
  }
}
