# Clean-room build check: installs, builds, typechecks and tests musica from
# scratch on Linux, the way Vercel and CI do (Rust is installed on the fly by
# packages/audio/scripts/build-synth.mjs, not baked into the image).
# Run with `pnpm docker:check`. See docs/methodology/build.md.
FROM node:26-bookworm-slim

# curl + certificates for the rustup installer; a C toolchain for `cargo test`
# (native test binaries need a linker; the wasm build itself does not).
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl build-essential \
  && rm -rf /var/lib/apt/lists/*

RUN npm install -g pnpm@12.26.0

WORKDIR /musica
COPY . .

ENV CI=1 MUSICA_INSTALL_RUST=1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm install --frozen-lockfile \
  && pnpm build \
  && pnpm typecheck \
  && pnpm test
