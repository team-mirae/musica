# Accountless sessions

There are no accounts. A **session** is one score shared between a person's browser and their agents, unlocked by a random passphrase.

## Passphrase

- Seven words from the BIP-39 English wordlist (2,048 words), chosen with `crypto.randomInt`: 7 × 11 = **77 bits** of entropy. Example shape: `trip-all-injury-…`.
- The plan proposed six EFF words (77.5 bits). BIP-39 gives the same strength with a wordlist shipped in an audited, dependency-free package (`@scure/bip39`), and its words are unambiguous in their first four letters.
- Input is normalised: lowercase, and any spaces, hyphens, underscores, dots or commas between words. Anything that isn't seven words of 3–8 letters is rejected before storage is touched.
- **Only a hash is stored:** the storage key is SHA-256(`musica-session:` + passphrase). The passphrase never appears in URLs (it travels in the `x-musica-session` header or as an MCP tool argument), in logs, or in tool results.

Guessing: rate limits allow at most 30 failed lookups per IP per minute. With a million live sessions, one IP would need about 10 billion years on average to hit any of them.

## Storage

- **Production:** Upstash Redis (Vercel Marketplace, Free plan, Tokyo hnd1, next to the functions).
- **Local development without credentials:** an in-process map with the same interface.

Each session is two keys:

| Key | Holds |
|---|---|
| `ms:<hash>` | The JSON document: source, score version, agent-direct flag, pending proposals, timestamps |
| `ms:<hash>:rev` | A revision counter |

**Writes use compare-and-set:** a Lua script checks the revision, writes the document and increments the revision atomically. Callers retry up to 6 times on conflict. The revision changes on any change, including proposals and settings. The score **version** changes only when the score itself changes.

**Lifetime:** both keys expire 12 hours after the last read or write (`EX` on write, `EXPIRE` on full reads). Ending a session deletes both at once. Expired sessions vanish without a trace.

**Limits:**

- 512 KB per score;
- 20 pending proposals per session;
- 300 API calls per IP per minute;
- 20 session creations per IP per minute.

## Sync

- The browser polls `GET /api/session/rev` every 2 s while visible and every 6 s while hidden. One Redis `GET` per poll keeps it cheap on the Free plan.
- When the revision moves, the browser fetches the full state. If the score version changed (an agent applied an edit, or a proposal was accepted elsewhere), it replaces its copy and saves it to IndexedDB.
- **Why polling, not server-sent events:** functions are short-lived and an open stream would also have to poll Redis. Polling from the client is simpler, survives function restarts, and costs the same.

**Browser edits** are sent with the version they were based on. If the score changed meanwhile, the server answers 409, the browser loads the server's version and tells the person their edit wasn't saved. Edits are never silently overwritten.

## Agent edits

`agentEdit` validates ops against the current score (edit-ops.md). Then:

- **Proposal mode (default):** the edit is stored as a pending proposal with its summary, ops and changed bars. Accepting it re-applies the ops to the *current* score, so a proposal made before other changes still applies if it remains valid; if not, accepting reports why.
- **Direct mode** (switched on per session by the person): the edit applies at once.
- An optional `base_version` makes an agent edit fail with 409 when the score has moved on.

## Rotation and ending

- **Rotate** copies the document to a new passphrase, then deletes the old keys. The old passphrase stops working immediately.
- **End** deletes the keys.
- The score stays on the device (IndexedDB) in both cases.

## Privacy

No accounts, no cookies, no personal data:

- IP addresses are used only as rate-limit bucket names that expire within a minute or two;
- the server holds a score only while its session lives.

## Tests

`apps/web/lib/server/sessions.test.ts`, against the in-memory store:

- passphrase shape and normalisation;
- hashed keys;
- invalid scores rejected;
- proposals accepted into a new version;
- direct mode;
- invalid edits rejected with the reason;
- stale writes refused (409);
- rotation and ending;
- the proposal cap.

The full flow (session, MCP proposal, preview, accept, bar edit, sync) was also exercised in Chrome against the local server.
