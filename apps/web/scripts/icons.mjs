// Renders the PWA icons from the brand SVGs in brand/.
// Run with `pnpm icons` (from the repo root) after changing the mark; outputs are committed.
// See docs/methodology/pwa.md.
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const root = join(import.meta.dirname, "../../..");
const brand = (f) => join(root, "brand", f);
const out = (f) => join(root, "apps/web", f);

const mark = brand("mark.svg");

// Standard icons: the mark as drawn, rounded square included.
for (const size of [192, 512]) {
  await sharp(mark, { density: 72 * (size / 160) * 2 }).resize(size, size).png().toFile(out(`public/icons/icon-${size}.png`));
}

// Maskable icon: the platform applies its own shape, so the ground must fill
// the whole square and the staff and note must sit inside the central 80%
// safe zone. We draw the mark's contents at 70% on a full-bleed ground.
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160">
<rect width="160" height="160" fill="#1F35C9"/>
<g transform="translate(24 24) scale(0.7)"><g stroke="#FFFFFF" stroke-width="5" stroke-linecap="round">
${[52, 66, 80, 94, 108].map((y) => `<line x1="28" y1="${y}" x2="132" y2="${y}"/>`).join("")}
</g><circle cx="80" cy="80" r="17" fill="#FF5A36"/></g></svg>`;
await sharp(Buffer.from(maskable), { density: 72 * (512 / 160) * 2 }).resize(512, 512).png().toFile(out("public/icons/maskable-512.png"));

// Apple touch icon: iOS rounds the corners itself, so use the full-bleed version.
await sharp(Buffer.from(maskable.replace("scale(0.7)", "scale(0.8)").replace("translate(24 24)", "translate(16 16)")), { density: 72 * (180 / 160) * 2 })
  .resize(180, 180)
  .png()
  .toFile(out("app/apple-icon.png"));

copyFileSync(brand("favicon.svg"), out("app/icon.svg"));
console.log("icons written");
