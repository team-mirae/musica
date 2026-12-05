# Build

## Layout

A pnpm workspace (`pnpm-workspace.yaml`):

| Path | Package | Contents |
|---|---|---|
| `packages/format` | `@musica/format` | The .musica format: model, parser, validator, canonical serializer, instruments, transposition |
| `packages/core` | `@musica/core` | Edit operations and transactions |
| `packages/engrave` | `@musica/engrave` | The SVG engraver |
| `packages/audio` | `@musica/audio` | Tuning (TypeScript), the synthesis engine (Rust in `synth/`), the AudioWorklet (`worklet/`) |
| `apps/web` | `web` | The Next.js PWA at musica.teammirae.com |

The MCP server lives in the web app (`apps/web/app/mcp`), because it shares the session code and is deployed with it.

The Bravura font (`apps/web/public/fonts/Bravura.woff2`, with its OFL licence beside it) is taken unmodified from `@fontsource/bravura` 5.3.0. Its "latin" file was checked to contain the full SMuFL range (3,542 glyphs, U+E000 onwards).

## Toolchains

| Tool | Version | Where it is pinned |
|---|---|---|
| Node.js | 26 or later | `engines` in the root `package.json` |
| pnpm | 12.26.0 | `packageManager` in the root `package.json`. pnpm switches to this version automatically |
| TypeScript | 5.x | Package `devDependencies` (Next.js 16.5 is built against TypeScript 5) |
| Rust | 1.99.1, target `wasm32-unknown-unknown` | `packages/audio/rust-toolchain.toml` |

**Why pnpm 12.26.0 and not 12.3.4:** pnpm 12.3.4 links direct dependencies that have peer-dependency suffixes to the wrong store folder (for example `node_modules/sharp → .pnpm/sharp@0.35.6`, while the package lives in `.pnpm/sharp@0.35.6_@types+node@26.6.11`). The link dangles and the package cannot be imported. 12.26.0 links correctly.

## TypeScript packages ship source

Workspace packages export `./src/index.ts` directly and are not compiled on their own:

- Next.js compiles them through `transpilePackages` in `apps/web/next.config.ts`.
- Vitest runs them directly.
- `tsc --noEmit` type-checks them, using `allowImportingTsExtensions` so imports can name `.ts` files explicitly, as Node and bundlers both resolve them.

This removes a build step and keeps go-to-definition pointing at real source.

Shared compiler settings are in `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `verbatimModuleSyntax`.

## Commands

| Command | Does |
|---|---|
| `pnpm build` | Builds every package with a `build` script, one at a time in dependency order: the audio engine first, then the web app |
| `pnpm typecheck` | Type-checks every package; the web app generates its route types first (`next typegen`) |
| `pnpm test` | Vitest in every package, plus `cargo test` for the synth |
| `pnpm dev` | Builds the audio engine and starts `next dev` |
| `pnpm icons` | Regenerates the PWA icons from `brand/` (see pwa.md) |
| `pnpm docker:check` | The clean-room build below |

## Audio engine pipeline

1. `packages/audio/scripts/build-synth.mjs` runs `cargo build --release --target wasm32-unknown-unknown`, then copies `musica_synth.wasm` and `worklet/synth-worklet.js` to `packages/audio/dist/`.
2. `apps/web/scripts/copy-audio.mjs` runs before every `next dev`, `next build` and typecheck. It builds the engine if `dist/` is missing, then:
   - hashes both files together (SHA-256, first 12 hex characters);
   - copies them to `apps/web/public/audio/<hash>/`;
   - writes `apps/web/lib/audio-assets.generated.ts` with their URLs.

The hash in the path makes the files immutable: they are served with `Cache-Control: immutable`, and the service worker caches them with no revalidation. A page can never load a new app bundle with an old engine, or the reverse, because the URLs change together. Generated files (`dist/`, `public/audio/`, `audio-assets.generated.ts`) are git-ignored.

### No wasm-bindgen

The engine exposes a plain C ABI (`#[unsafe(no_mangle)] extern "C"` functions) and uses no wasm-bindgen. Bundler-generated glue code cannot run inside an AudioWorklet, which has no module loader for it and no `fetch`. A module with no imports can be instantiated there directly from bytes. A test (`packages/audio/src/wasm.test.ts`) asserts the module has zero imports.

### Release profile

`opt-level = 3`, `lto = true`, `codegen-units = 1`, `panic = "abort"`. The engine is about 37 KB.

### Reproducible builds

The goal is a byte-identical `.wasm` on every machine, so the content hash and cache keys are the same everywhere.

- `rust-toolchain.toml` pins the compiler. It lives in `packages/audio/`, the directory cargo runs from. rustup only finds toolchain files in the working directory and its parents, not next to `--manifest-path`, which is why it is not in `synth/`.
- `RUSTFLAGS` remaps the checkout path and `CARGO_HOME` (`--remap-path-prefix`), so panic-location strings embedded in the binary don't contain machine-specific paths.

### Rust on build machines

`packages/audio/scripts/rust.mjs` puts `$CARGO_HOME/bin` on `PATH`.

- If `cargo` is missing and `VERCEL`, `CI` or `MUSICA_INSTALL_RUST` is set, it installs a minimal rustup toolchain with the wasm target (about 5 seconds).
- Locally, it fails with a message pointing to rustup instead of changing the machine.
- `node scripts/rust.mjs cargo …` runs any cargo command through the same logic, which is how `pnpm test` runs `cargo test`.

## Clean-room check (Docker)

`docker/build.Dockerfile` starts from `node:26-bookworm-slim`, adds `curl`, CA certificates and `build-essential`, then runs `pnpm install --frozen-lockfile && pnpm build && pnpm typecheck && pnpm test` with `CI=1 MUSICA_INSTALL_RUST=1`.

- `build-essential` is needed only because native `cargo test` binaries need a linker; the wasm build uses rust-lld.
- Rust is deliberately not baked into the image, so the check exercises the same on-the-fly install a Vercel build uses.
- **The build context is `git archive HEAD`:** exactly the committed tree, as Vercel's git builds see it. Uncommitted and git-ignored files (including empty folders that exist only locally) cannot leak in. Commit before running the check. The first deploy from git failed because `apps/web/lib/` existed only locally; building from the archive catches that class of bug.

Run it before changing toolchains, the build scripts or dependencies.

## Deployment (Vercel)

| Setting | Value | Why |
|---|---|---|
| Project | `musica` in the `themrsungs-projects` team | The team that owns teammirae.com |
| Git | Connected to `team-mirae/musica`; pushes to `main` deploy to production, other branches get previews | |
| Root directory | `apps/web`, with "include source files outside the root directory" on | The app imports `packages/*`; Vercel installs from the workspace root |
| Framework | Next.js; Node.js 26.x | |
| `ENABLE_EXPERIMENTAL_COREPACK=1` | All environments | Makes Vercel use the exact pnpm in `packageManager` (12.26.0) instead of guessing from the lockfile |
| Domain | `musica.teammirae.com` | teammirae.com uses Vercel DNS, so no records were needed |

**Build on Vercel:**

1. pnpm installs the workspace.
2. `pnpm run build` in `apps/web` runs `copy-audio.mjs`. Because `VERCEL` is set, `build-synth.mjs` installs the pinned Rust toolchain and builds the engine (about 14 seconds).
3. `next build` runs.

The engine hash on Vercel matches local and Docker builds (`fe858406cd33` at the first deploy), which confirms the build is reproducible.

**CLI deploys** (`vercel deploy --prod` from the repo root) upload the whole monorepo. `.vercelignore` keeps build outputs (`target/`, `dist/`, `.next/`, generated audio files) and env files out of the upload.

**Checks after a deploy:**

- the page, manifest, `sw.js`, icons and the hashed engine files return 200 with the right content types;
- the engine is served `immutable`;
- in a browser, an `OfflineAudioContext` render through the deployed worklet starts on the scheduled frame at the right pitch (see testing.md).
