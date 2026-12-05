# musica: notes for agents

- Plan: docs/PLAN.md. Brand: brand/README.md. Format spec: team-mirae/musica-file (CC0). Accounts and EC2 infrastructure: team-mirae/mirae-auth (private).
- **Every methodology must be documented in detail** in docs/methodology/: how something is built, the maths or model behind it, the parameters and where they come from, how it is tested, and known limitations. Update the relevant page in the same change that alters the method. Add a page for any new method, and link it from docs/README.md.
- Build: `pnpm build`, `pnpm typecheck`, `pnpm test`; clean-room check: `pnpm docker:check`. See docs/methodology/build.md.
- Audio is synthesis only (no samples) and is generated only on the user's device. Tuning is always explicit and never inferred or corrected.
- Signal orange (#FF5A36) means "proposed, not yet accepted" and nothing else.
- Next.js app: read apps/web/AGENTS.md and the bundled docs in node_modules/next/dist/docs before writing Next.js code.
