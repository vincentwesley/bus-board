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
