import { createHash, randomInt } from "node:crypto";
import { wordlist } from "@scure/bip39/wordlists/english.js";

/** Seven words from the 2,048-word BIP-39 English list: 7 × 11 = 77 bits of entropy. */
export const PASSPHRASE_WORDS = 7;

export function newPassphrase(): string {
  return Array.from({ length: PASSPHRASE_WORDS }, () => wordlist[randomInt(wordlist.length)]!).join("-");
}

/** Normalises what a person or agent typed: lowercase, words joined by single hyphens. */
export function normalizePassphrase(input: string): string | null {
  const words = input.trim().toLowerCase().split(/[\s\-_.,]+/).filter(Boolean);
  if (words.length !== PASSPHRASE_WORDS || words.some((w) => !/^[a-z]{3,8}$/.test(w))) return null;
  return words.join("-");
}

/** Storage key for a passphrase. Only the hash is ever stored or logged. */
export function sessionKey(passphrase: string): string {
  return createHash("sha256").update(`musica-session:${passphrase}`).digest("hex");
}
