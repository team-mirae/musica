# MCP server

`https://musica.teammirae.com/mcp`, implemented in `apps/web/app/mcp/route.ts` with `mcp-handler` 2.5 (MCP TypeScript SDK v2).

- **Transport:** stateless Streamable HTTP. It serves the 2026-07-28 protocol natively and falls back for 2025-era clients.
- **Authentication:** none. Every session tool takes the session passphrase as its `session` argument (sessions.md). Unknown and invalid passphrases get the same error, so responses don't reveal which sessions exist.
- The server's `instructions` tell agents to never repeat the passphrase back or store it elsewhere.

## Tools

| Tool | Input | Returns |
|---|---|---|
| `guide` | none | The format and ops reference with an example (`lib/server/guide.ts`) |
| `read_score` | session, from?, to? | Version, whether edits apply directly, an overview, pending proposals, and the source (the header plus the requested bars) |
| `edit_score` | session, ops[], summary, base_version? | A proposal id (or the new version in direct mode), changed bars, warnings. Invalid edits return a tool error with the reason |
| `check_edit` | session, ops[] | A dry run: changed bars, warnings, the resulting text of those bars |
| `render` | session, from?, to?, width? | SVG of the bars, with an embedded `@font-face` for Bravura |
| `perform` | session, from?, to?, limit? | Bar start times and notes (time, length, Hz, key, expression, voice, bar), up to 2,000 |

The op schema is a Zod discriminated union matching `packages/core` (edit-ops.md). An edit is one transaction.

**Why no audio tool:** audio is only generated on the user's device (audio-engine-architecture.md). `perform` gives agents the timing and tuning facts instead, and the person listens in the editor.

## Connecting

```
claude mcp add --transport http musica https://musica.teammirae.com/mcp
```

Then give the agent the line the editor copies: the server URL and the session passphrase.

## Tests

The tool flow (initialize, tools/list, a proposal, an invalid edit rejected with the bar arithmetic, `perform`) was exercised with JSON-RPC against the local server, and again against production after deployment.
