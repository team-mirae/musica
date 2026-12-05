// Shared Rust toolchain handling for the audio package's scripts.
//
// Local machines are expected to have Rust installed. On Vercel and in CI
// (VERCEL, CI or MUSICA_INSTALL_RUST set) a minimal toolchain with the
// wasm32-unknown-unknown target is installed on the fly if missing.
// See docs/methodology/build.md.
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const cargoHome = process.env.CARGO_HOME ?? join(homedir(), ".cargo");
process.env.PATH = `${join(cargoHome, "bin")}:${process.env.PATH}`;

export const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", cwd: root, ...opts });

const has = (cmd) => {
  try {
    execFileSync(cmd, ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

export function ensureRust() {
  if (!has("cargo")) {
    if (process.env.VERCEL || process.env.CI || process.env.MUSICA_INSTALL_RUST) {
      console.log("musica: installing a minimal Rust toolchain");
      run("sh", [
        "-c",
        "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable --target wasm32-unknown-unknown",
      ]);
    } else {
      console.error("musica: Rust is required to build the audio engine. Install it from https://rustup.rs");
      process.exit(1);
    }
  }
  if (has("rustup")) run("rustup", ["target", "add", "wasm32-unknown-unknown"], { stdio: "ignore" });
}

// `node scripts/rust.mjs cargo <args>` runs cargo with the toolchain on PATH.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  ensureRust();
  const [cmd, ...args] = process.argv.slice(2);
  run(cmd ?? "cargo", args);
}
