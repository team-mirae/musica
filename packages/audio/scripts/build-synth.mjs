// Builds the Rust synthesis engine to WebAssembly and collects the files the
// web app serves (dist/musica-synth.wasm, dist/synth-worklet.js).
// See docs/methodology/build.md.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ensureRust, root, run } from "./rust.mjs";

ensureRust();
// Strip machine-specific paths (checkout location, cargo home) from panic
// messages embedded in the binary, so the build is byte-identical everywhere.
const cargoHome = process.env.CARGO_HOME ?? join(homedir(), ".cargo");
const rustflags = [`--remap-path-prefix=${root}=/musica/packages/audio`, `--remap-path-prefix=${cargoHome}=/cargo`].join(" ");
run("cargo", ["build", "--release", "--target", "wasm32-unknown-unknown", "--manifest-path", "synth/Cargo.toml"], {
  env: { ...process.env, RUSTFLAGS: rustflags },
});

const built = join(root, "synth/target/wasm32-unknown-unknown/release/musica_synth.wasm");
if (!existsSync(built)) throw new Error(`build produced no ${built}`);
mkdirSync(join(root, "dist"), { recursive: true });
copyFileSync(built, join(root, "dist/musica-synth.wasm"));
copyFileSync(join(root, "worklet/synth-worklet.js"), join(root, "dist/synth-worklet.js"));
console.log("musica: audio engine built to packages/audio/dist");
