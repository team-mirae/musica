import { unstable_rethrow } from "next/navigation";
import { clientIp, limit, passphraseFrom } from "@/lib/server/http";
import { SessionError } from "@/lib/server/sessions";

/** Rate-limits by IP and returns the request's passphrase; failed lookups count separately. */
export async function guard(req: Request): Promise<string> {
  const ip = clientIp(req);
  await limit(`api:${ip}`, 300);
  return passphraseFrom(req);
}

export async function countMiss(req: Request, e: unknown) {
  unstable_rethrow(e);
  if (e instanceof SessionError && e.status === 404) await limit(`miss:${clientIp(req)}`, 30).catch(() => undefined);
}
