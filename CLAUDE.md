# CLAUDE.md (Bus Board)

Follows `../CLAUDE.md` house rules (orchestrate, house style, safety, identity).

## Purpose
Public website and home display for Singapore live bus arrivals.

## Stack
Vite + vanilla TypeScript front end; Cloudflare Worker (static assets + `/api/*`) with D1 (npm, Node 24 via `.nvmrc`, install with `npm ci --ignore-scripts`). Worker in `src/worker/` (own `tsconfig.worker.json`); bundled JSON in `src/worker/data/`.

## Commands
- Dev: `npm run dev` (front end), `npm run dev:worker` (wrangler)
- Check: `npm run check` = typecheck (app + worker) + lint + unit; build: `npm run build`; E2E: `npm run test:e2e`

## Rules
- Read `docs/next-session.md` first; update it when state changes.
- Verification tiers: root `../CLAUDE.md` section 4 (dev rounds compile only).
- Dark default; reuse `hs-` classes from `src/tokens.css`. Keep `public/_headers` strict (only widen `geolocation=(self)` for near-me).
- No install-time scripts. Secrets (`LTA_ACCOUNT_KEY`) only via `.dev.vars` / `wrangler secret`.

## Progress notes (every session)

Before a session ends, update `docs/next-session.md`. Both of Vin's Claude accounts start from it, and his project tracker is synced from it each day. Keep a `## Status` section at the top of that file with these five lines, current and short:

- Status: one of Next, Planning, Building, In review, Shipped, Paused
- Updated: the date (YYYY-MM-DD)
- This session: what changed
- Next step: the single next thing to do
- Waiting on Vin: anything only Vin can do, or "nothing"

Commit it with the session's work. Skip this only when the session changed nothing.

## Done when

Live at a public URL where anyone picks up to four bus stops and ten services and gets a live board, and a home display shows it, with a README and a demo GIF.

Once this is met, the project is finished: don't add features or polish, only fix real bugs.
