/**
 * Session storage. Production uses Upstash Redis (Vercel Marketplace); local
 * development without Redis credentials uses an in-process map.
 * Each session is one JSON document plus a revision counter, updated with a
 * compare-and-set script so concurrent writers never overwrite each other.
 * See docs/methodology/sessions.md.
 */
import { Redis } from "@upstash/redis";

export const SESSION_TTL_SECONDS = 12 * 60 * 60;

export interface Store {
  /** Returns the document and its revision, or null if missing/expired. */
  get(key: string): Promise<{ data: string; rev: number } | null>;
  /** Current revision only (cheap, for polling). 0 if missing. */
  rev(key: string): Promise<number>;
  /** Creates a document. Returns false if the key exists. */
  create(key: string, data: string): Promise<boolean>;
  /** Writes if the revision still matches. Returns the new revision, or -1 on conflict, -2 if missing. */
  cas(key: string, rev: number, data: string): Promise<number>;
  delete(key: string): Promise<void>;
  /** Fixed-window counter for rate limiting. Returns the count in the window. */
  hit(bucket: string, windowSeconds: number): Promise<number>;
}

const CAS_SCRIPT = `
local cur = redis.call('GET', KEYS[2])
if not cur then return -2 end
if tonumber(cur) ~= tonumber(ARGV[1]) then return -1 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
local n = redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[2], ARGV[3])
return n
`;

class RedisStore implements Store {
  constructor(private readonly redis: Redis) {}
  private k = (key: string) => [`ms:${key}`, `ms:${key}:rev`] as const;

  async get(key: string) {
    const [d, r] = this.k(key);
    const [data, rev] = await this.redis.mget<[string | null, number | null]>(d, r);
    if (data === null || rev === null) return null;
    // Reading counts as activity: extend both keys.
    await Promise.all([this.redis.expire(d, SESSION_TTL_SECONDS), this.redis.expire(r, SESSION_TTL_SECONDS)]);
    return { data: typeof data === "string" ? data : JSON.stringify(data), rev: Number(rev) };
  }

  async rev(key: string) {
    const v = await this.redis.get<number>(this.k(key)[1]);
    return v === null ? 0 : Number(v);
  }

  async create(key: string, data: string) {
    const [d, r] = this.k(key);
    const ok = await this.redis.set(r, 1, { nx: true, ex: SESSION_TTL_SECONDS });
    if (ok === null) return false;
    await this.redis.set(d, data, { ex: SESSION_TTL_SECONDS });
    return true;
  }

  async cas(key: string, rev: number, data: string) {
    const [d, r] = this.k(key);
    return Number(await this.redis.eval(CAS_SCRIPT, [d, r], [String(rev), data, String(SESSION_TTL_SECONDS)]));
  }

  async delete(key: string) {
    await this.redis.del(...this.k(key));
  }

  async hit(bucket: string, windowSeconds: number) {
    const k = `rl:${bucket}:${Math.floor(Date.now() / 1000 / windowSeconds)}`;
    const n = await this.redis.incr(k);
    if (n === 1) await this.redis.expire(k, windowSeconds + 1);
    return n;
  }
}

class MemoryStore implements Store {
  private docs = new Map<string, { data: string; rev: number; expires: number }>();
  private counters = new Map<string, number>();
  private live(key: string) {
    const d = this.docs.get(key);
    if (d && d.expires < Date.now()) {
      this.docs.delete(key);
      return undefined;
    }
    return d;
  }
  async get(key: string) {
    const d = this.live(key);
    if (!d) return null;
    d.expires = Date.now() + SESSION_TTL_SECONDS * 1000;
    return { data: d.data, rev: d.rev };
  }
  async rev(key: string) {
    return this.live(key)?.rev ?? 0;
  }
  async create(key: string, data: string) {
    if (this.live(key)) return false;
    this.docs.set(key, { data, rev: 1, expires: Date.now() + SESSION_TTL_SECONDS * 1000 });
    return true;
  }
  async cas(key: string, rev: number, data: string) {
    const d = this.live(key);
    if (!d) return -2;
    if (d.rev !== rev) return -1;
    d.data = data;
    d.rev++;
    d.expires = Date.now() + SESSION_TTL_SECONDS * 1000;
    return d.rev;
  }
  async delete(key: string) {
    this.docs.delete(key);
  }
  async hit(bucket: string, windowSeconds: number) {
    const k = `${bucket}:${Math.floor(Date.now() / 1000 / windowSeconds)}`;
    const n = (this.counters.get(k) ?? 0) + 1;
    this.counters.set(k, n);
    return n;
  }
}

/** Thrown when production has no session storage configured. */
export class StoreUnavailable extends Error {}

let store: Store | undefined;

/** Lazily created so builds never need credentials. */
export function getStore(): Store {
  if (store) return store;
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (url && token) store = new RedisStore(new Redis({ url, token, automaticDeserialization: false }));
  else if (process.env.VERCEL_ENV === "production") throw new StoreUnavailable("Sessions are not available yet: session storage is not configured.");
  else store = new MemoryStore();
  return store;
}

export function setStoreForTests(s: Store) {
  store = s;
}

export { MemoryStore };
