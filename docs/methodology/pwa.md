# Progressive web app

Follows the Next.js 16.5 PWA guide (`node_modules/next/dist/docs/app/guides/progressive-web-apps.md`) and offline-support guide.

## Manifest

`apps/web/app/manifest.ts`:

- name and short name `musica`;
- `display: standalone`, start URL and scope `/`;
- theme colour ultramarine `#1F35C9`, background white;
- icons: 192 and 512 (`purpose: any`) and a 512 maskable icon.

`metadata.appleWebApp` and `viewport.themeColor` are set in the root layout.

## Icons

Generated from `brand/` SVGs by `apps/web/scripts/icons.mjs` (`pnpm icons`, using sharp). The outputs are committed.

| File | Made from |
|---|---|
| `public/icons/icon-192.png`, `icon-512.png` | `brand/mark.svg` as drawn, rounded square included |
| `public/icons/maskable-512.png` | Full-bleed ultramarine ground, staff and note scaled to 70% and centred, so they stay inside the 80% safe zone whatever shape the platform masks |
| `app/apple-icon.png` (180) | Full-bleed version at 80%, because iOS rounds the corners itself |
| `app/icon.svg` | Copy of `brand/favicon.svg` |

SVGs are rasterised at a density matched to the output size, so edges stay crisp.

## Service worker

`apps/web/public/sw.js`. Registered by `components/service-worker.tsx` in production only, with `updateViaCache: "none"`. It is served with `no-cache`, so updates are picked up on the next visit.

| Requests | Strategy | Why |
|---|---|---|
| Page navigations | Network first; on failure the cached page, then the cached `/` shell | Fresh content online, a working shell offline |
| `/_next/static/*`, `/audio/*`, `/fonts/*` | Cache first | Paths are content-hashed (build.md), so a cached file is never stale. The engine is cached on first play and works offline after that |
| `/icons/*` | Stale-while-revalidate | Instant from cache, refreshed in the background |
| `/api/*`, `/mcp` | Never cached or intercepted | Sessions must always be live |
| Anything else, other origins, non-GET | Not intercepted | |

- On install it pre-caches `/`, `/edit`, the Bravura font and the icons (cache `musica-v2`), so the editor and local scores work offline; on activate it deletes old cache versions and claims clients.
- The audio files used to be stale-while-revalidate. That could pair a cached old worklet with a new app bundle using a newer message protocol, so they moved to content-hashed paths with cache first.

`experimental.useOffline` is on: navigations and Server Actions that fail offline stay pending and retry when the connection returns, instead of throwing.

## Headers

From `next.config.ts`:

- every route: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`;
- `/sw.js`: JavaScript content type, `no-cache, no-store, must-revalidate`, and a CSP of `default-src 'self'; script-src 'self'`;
- `/audio/*`: `public, max-age=31536000, immutable`.

## Footer watermark

`components/footer.tsx` on every page: `built by team-mirae`, lowercase, 13 px, in the secondary text colour. `team-mirae` links to https://teammirae.com.

On hover or focus the link uses Mirae Research red `#9f0000`, taken from the Mirae Research design system:

- light theme: as the text colour (8.5:1 contrast on white);
- dark theme: as a filled tile with paper text `#f6f5f2`, because that design system never uses the red as text on dark grounds (about 2:1).
