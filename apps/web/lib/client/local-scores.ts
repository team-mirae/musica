/**
 * Scores live on the user's device, in IndexedDB. This is their durable home;
 * session copies on the server are temporary.
 */
export interface LocalScore {
  readonly id: string;
  readonly title: string;
  readonly source: string;
  readonly updatedAt: number;
}

const DB = "musica";
const STORE = "scores";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const r = fn(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const listScores = async () => ((await tx("readonly", (s) => s.getAll())) as LocalScore[]).sort((a, b) => b.updatedAt - a.updatedAt);
export const getScore = (id: string) => tx("readonly", (s) => s.get(id)) as Promise<LocalScore | undefined>;
export const putScore = (score: LocalScore) => tx("readwrite", (s) => s.put(score)).then(() => score);
export const deleteScore = (id: string) => tx("readwrite", (s) => s.delete(id)).then(() => undefined);

export function titleOf(source: string): string {
  return /^title\s+"((?:[^"\\]|\\.)*)"/m.exec(source)?.[1]?.replace(/\\(.)/g, "$1") || "Untitled";
}

export async function createLocalScore(source: string): Promise<LocalScore> {
  return putScore({ id: crypto.randomUUID(), title: titleOf(source), source, updatedAt: Date.now() });
}

/** The session passphrase for a local score, kept only for this browser tab. */
export const sessionFor = (id: string) => sessionStorage.getItem(`musica-session:${id}`);
export const setSessionFor = (id: string, passphrase: string | null) =>
  passphrase ? sessionStorage.setItem(`musica-session:${id}`, passphrase) : sessionStorage.removeItem(`musica-session:${id}`);
