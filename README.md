# musica

A classical music scoring program with an agent-first editing interface.

- App: https://musica.teammirae.com
- MCP server: https://musica.teammirae.com/mcp
- File format specification: [team-mirae/musica-file](https://github.com/team-mirae/musica-file)

## Status

Version 0.1 is live: a score editor with an engraver, a synthesis engine (organ), accountless agent sessions and an MCP server.

- Plan and status: [docs/PLAN.md](docs/PLAN.md)
- How everything works: [docs/README.md](docs/README.md)
- Brand: [brand/](brand/README.md)

## Develop

```
pnpm install
pnpm dev          # http://localhost:3000
pnpm test
pnpm build
pnpm docker:check # clean-room build of the committed tree
```

Needs Node 26 and Rust (rustup). Without Redis credentials, sessions use an in-memory store.

## License

- Code: [MIT](LICENSE)
- The `.musica` file format: [CC0 1.0](https://github.com/team-mirae/musica-file/blob/main/LICENSE)
- Name and logo: see [TRADEMARK.md](TRADEMARK.md)
