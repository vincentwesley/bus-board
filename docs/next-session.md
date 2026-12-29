## Status
- Status: Building
- Updated: 2026-12-29
- 29 Dec (builder, Inbox 552): at 200% phone text the credits' logo-size picker ran off a 360px screen; fixed in src/brand/logo.css (same as house's kit), test in e2e/logo.spec.ts. Reading-help spacing and a Tab / Shift+Tab walk over every page: fine. 65 unit, 86 e2e.
- 27 Dec (builder, Inbox 399): with a Windows contrast theme on, the chosen panel, setting and logo size looked like the rest; redrawn with the theme's own colours at the end of src/app/app.css and src/brand/logo.css (test in e2e/logo.spec.ts). Anything new that is only a background or a shadow needs a line there.
- This session: bug hunt (full e2e 80/80 here, 3,000 random configs through validate, payload and BBF1 frames: clean). One fix on `fix/settings-stale-save-error`: a failed save's red message stayed on screen after the next save worked; it now clears when a save starts (`src/app/settings/editor.ts`, new e2e test in `e2e/settings.spec.ts`). PRs #3 to #11 are merged. Same draft (#13), 25 Dec: `docs/HARDWARE-EVENING.md`, a tick-list for the evening the LED board is built (parts, flashing, a wiring table for both boards checked against the pinned library's pin files, what each screen shows, faults), pictures drawn by the firmware's own code (`docs/screenshots/hardware/`), and a warning in `HARDWARE.md` about panel driver chips the library can't drive. Also (25 Dec): the README opens with where to run it, the stage and a picture. Also (25 Dec): Dependabot follows house's preset (monthly, one group, a week's wait after a release).
- Next step: Vin's owner steps in `docs/NEEDS-VIN.md` (LTA key, D1, deploy), then the hardware session: follow `docs/HARDWARE-EVENING.md` from the top.
- Waiting on Vin: the owner steps in `docs/NEEDS-VIN.md` (LTA key, D1, deploy); buying the parts (`docs/HARDWARE.md` section 3; ask the seller for the driver chip first) when he wants the LED board.

> Update at the end of any session that changed state. Keep it lean.

Continue work on **Bus Board** (IRL-97; public repo `vincentwesley/bus-board`, branch `main`; not deployed yet).

## Before anything
1. Work in `C:\Coding Projects\bus-board`. Read this file first, then `docs/ARCHITECTURE.md` (the contract between shared code, Worker, pages and the future firmware).
2. `npm ci --ignore-scripts`. Node 24 (`fnm use 24`).
3. Check whether Vin has done the owner steps in `docs/NEEDS-VIN.md`: is there a real `database_id` in `wrangler.jsonc`, and is the site live at https://bus-board.vwesley.workers.dev? If not, everything still runs locally in DEMO mode.

## Docs map
| File | What it is for |
|---|---|
| `ARCHITECTURE.md` | Types, API routes, display payload, the `BBF1` binary frame format, LED layout rules, pages. Read before changing any interface. |
| `DECISIONS.md` | Why things are the way they are (D1 to D13): storage, polling budget, frames, access keys, name check, large text. |
| `RESEARCH.md` | LTA API facts and terms, prior art, readability maths, font choice, with links. |
| `FREE-TIER.md` | Cloudflare and LTA limits, the request budget per board, the knobs. |
| `HARDWARE.md` | What the device must do, wiring, SGD shopping list (LED and tablet routes). |
| `HARDWARE-EVENING.md` | Tick-list for building the LED board, with wiring and what each screen shows. |
| `NEEDS-VIN.md` | Owner-only steps (key, D1, deploy, domain, IPOS). |
| `ACCEPTANCE.md` | Milestone 1 checks A1 to A15 and the test that proves each. |
| `PLAN.md` | Milestones and status. |

## Code map
- `src/shared/`: pure TS, used by both the browser and the Worker.
  - `types.ts`
  - `limits.ts`: 4 stops, 10 services, 5 setups, `validateConfig`.
  - `schedule.ts`: SGT time helpers, active setup, quiet hours.
  - `arrivals.ts`: LTA parsing, minute rules, no-data states, attribution text.
  - `timing.ts`: poll, backoff and cache TTL constants, `isStale`.
  - `render.ts`: 64x32 pixel layout.
  - `frames.ts`: the binary codec.
  - `font.ts`: generated from Spleen 5x8 by `scripts/bdf-to-ts.mjs`.
  - `demo.ts`
- `src/worker/`: Cloudflare Worker.
  - `index.ts`: routes, board auth, rate limits.
  - `payload.ts`: builds the display payload.
  - `lta.ts`: upstream fetch plus cache.
  - `directory.ts`: the chunked stop/route loader run by cron.
  - `demo-stops.ts`
  - `data/stations.json`: from `scripts/build-stations.mjs`.
  - Schema: `migrations/0001_init.sql`.
- `src/app/`: pages.
  - `landing.ts`
  - `display.ts` (`/d`)
  - `sim.ts`: LED canvas and tablet view.
  - `api.ts`: typed fetch helpers.
  - `common.ts`: theme, poller, attribution.
  - `settings/`: `/new` and the `/board` editor, QR card, stop search, near-me.
  - HTML entries are at the repo root (`index.html`, `new.html`, `board.html`, `d.html`, `privacy.html`, `about.html`).
- Tests:
  - `tests/unit/`: shared logic.
  - `tests/worker/`: Worker against an in-memory D1 on `node:sqlite` with mocked LTA, using fixtures in `tests/fixtures/lta/`.
  - `e2e/`: Playwright, desktop and 375 px.

## How to work here
- Checks:
  - `npm run check`: typecheck + lint + unit/worker tests.
  - `npm run build`.
  - `npm run check:budgets`.
  - `npm run test:e2e`: headless. It builds, applies local D1 migrations and runs `wrangler dev --local` on port 8787.
- To see it yourself:
  1. `npm run build`
  2. `npx wrangler d1 migrations apply bus-board --local`
  3. `npx wrangler dev --local --port 8787`
  4. Open http://localhost:8787 (DEMO data).
- Dev rounds compile only; one test round per milestone (root CLAUDE.md section 4).
- Knobs, all in `wrangler.jsonc` `vars`, no code change needed:
  - `POLL_SECONDS` (60): how often boards refresh. This sets how many boards fit the free tier.
  - `DIR_PAGES_PER_RUN` (2): CPU per directory-cron run. Lower it to 1 if `wrangler tail` shows CPU-limit errors.
  - `DEMO` (`auto`): demo data while no key is set.
- Rate limits: `ratelimits` in `wrangler.jsonc`, 5 board creations and 30 previews per minute per IP.
- **LTA key safety:** Vin sets it himself in his own terminal with `npx wrangler secret put LTA_ACCOUNT_KEY` (hidden prompt, straight to Cloudflare).
  - Never ask him to paste it into chat.
  - Never read `.dev.vars`.
  - Don't put the key in tests: they use the sentinel `SECRET-SENTINEL-KEY` and assert it never leaks.

## Gotchas (learned 2026-12-03)
- **Git Bash mangles URL paths** passed to node, so `/new` becomes `C:/Program Files/Git/new`. Run the `visual-check` script from PowerShell.
- **Stopping `wrangler dev` leaves processes behind:** stopping the shell task leaves `node` and `workerd` holding port 8787. Kill only that process tree by PID (find it with `Get-CimInstance Win32_Process` filtered on `wrangler` and `8787`). Never blanket-kill `node.exe`.
- **e2e uses a random `cf-connecting-ip` per test** to stay under the 5/min board-creation limit. In production Cloudflare sets that header, so it cannot be spoofed there.
- **The editor shows false type errors in `src/worker/*`** (types like `D1Database` not found), because it applies the app tsconfig. `npm run typecheck` uses `tsconfig.worker.json` and is the truth.
- **`/board` full-page screenshots** draw the sticky Save bar over the capacity meter. In real use the bar sits at the bottom of the viewport, so this only affects screenshots.

## Current state (2026-12-03)
- Milestone 1 (software) is done and pushed. It is not deployed (owner steps).
- What exists:
  - Pages: landing with a live demo simulator, `/new`, the `/board` editor (setups, schedules, quiet hours, display options, QR card, key rotation, delete), `/d` display (tablet/TV, plus `&led=1` for the LED view), privacy, about.
  - The Worker API with D1, the directory cron and demo mode.
- Green on 2026-12-03:
  - 55 unit and worker tests.
  - 74 e2e tests.
  - axe: clean.
  - Budgets.
  - design-review: 2 rounds.
  - security-review: clean.
  - Pre-public gate: passed.

## Next: hardware session
- Firmware: done in `firmware/` (2026-12-21; see docs/HARDWARE.md section 5). Built on the esp32-core-kit pattern (Wi-Fi portal) plus `mrcodetastic/ESP32-HUB75-MatrixPanel-DMA` (classic ESP32 or S3, not C3). It does the following:
  - Fetches `/api/d/<displayId>/frames` (format `BBF1` in ARCHITECTURE.md) and blits the pages.
  - Steps to frame set 1 and then 2 when there's no fresh fetch.
  - Shows NO DATA after that, with backoff.
  - Honours `pollS`, `sleepS` and brightness.
- HTTPS: pinned Cloudflare roots in `firmware/include/roots.h` plus NTP. The display id is entered in the WiFiManager portal.
- Test it against the demo first: `/api/d/demo/frames` works with no key and no board.
- Parts and wiring: `docs/HARDWARE.md`. Nothing bought yet.

## Known gaps / ideas
1. **Owner steps:** `docs/NEEDS-VIN.md`.
2. **Unmeasured in production:**
   - Directory cron CPU (use `wrangler tail`).
   - The Cache API on `*.workers.dev`. The isolate Map is the fallback; a custom domain makes the cache shared.
3. **Not built:**
   - A public-holiday calendar (holidays count as their weekday).
   - First/last-bus hints on the board.
   - A polished 128x32 layout.
   - Inline errors: done for board name, setup name and a time with no days (2026-12-21); the rest are prevented by the UI (limits, lengths) or already shown in their card.
4. **Code review leftovers:**
   - Done 2026-12-21: demo mode is one data-source switch (`src/worker/source.ts`).
   - The `data-page` attribute on the LED canvas exists for e2e.
