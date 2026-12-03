> Update at the end of any session that changed state. Keep it lean.

Continue work on **Bus Board** (IRL-97; repo `vincentwesley/bus-board`; not deployed yet).

## Before anything
1. Work in `C:\Coding Projects\bus-board`. Read this file, `docs/ARCHITECTURE.md` (the contract), `docs/DECISIONS.md` and `docs/PLAN.md`.
2. `npm ci --ignore-scripts`. Node 24.

## How to work here
- Checks: `npm run check` (typecheck + lint + unit/worker tests), `npm run build`, `npm run test:e2e` (headless; builds, applies local D1 migrations, runs `wrangler dev --local` on 8787, DEMO data since no key).
- Dev rounds compile only; test round per milestone (root CLAUDE.md section 4).
- Key `LTA_ACCOUNT_KEY` only via `.dev.vars` / `wrangler secret`. Without it the Worker runs in DEMO mode.

## Current state (2026-12-03)
- M0 research, M1 scaffold and M2 build are done: shared logic + 64x32 renderer + frames codec (`src/shared`), Worker API/D1/chunked directory cron/demo (`src/worker`), pages: landing with live demo simulator, `/new`, `/board` editor, `/d` display, privacy, about (`src/app`).
- Unit and worker tests: 55 passing.
- M3 test round (e2e, axe, visual-check, design-review) is in progress. See PLAN.md.

## Next: hardware session
- Firmware = `esp32-core-kit` + `mrcodetastic/ESP32-HUB75-MatrixPanel-DMA` (classic ESP32 or S3, not C3). It fetches `/api/d/<displayId>/frames` (binary format in ARCHITECTURE.md) and blits the frames. Needs an HTTPS CA bundle (core-kit currently refuses https without a CA). The display id is entered in the WiFiManager portal.
- Shopping list and wiring are in `docs/HARDWARE.md`.

## Known gaps / ideas
1. Owner steps: `docs/NEEDS-VIN.md` (LTA key, D1 id, deploy, optional `bus.vwesley.dev`, IPOS check).
2. The cron loader's CPU use is unmeasured (`DIR_PAGES_PER_RUN` knob); check with `wrangler tail` after the first deploy.
3. Public holidays count as their weekday in schedules. Possible later additions: a holiday list, first/last-bus hints on the board, a 128x32 layout polish.
