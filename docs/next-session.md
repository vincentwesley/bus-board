> Update at the end of any session that changed state. Keep it lean.

Continue work on **Bus Board** (repo `vincentwesley/bus-board`, not deployed yet).
Scaffolded 2026-12-03 from the vite-ts starter + Worker/D1 stub. Only do what the owner asks.

## Before anything
1. Work in `C:\Coding Projects\bus-board`; read this file and `docs/PLAN.md`.
2. `npm ci --ignore-scripts`.

## How to work here
- Local commits only unless the owner says push. Identity: `vincentwesley` noreply.
- Checks: `npm run check`, `npm run build`. Dev rounds compile only (root CLAUDE.md section 4).

## Current state
- Vite + TS front end, Worker stub (`src/worker/index.ts`), D1 binding placeholder (`REPLACE_WITH_D1_ID` in `wrangler.jsonc`), empty `migrations/`.

## Known gaps / ideas
1. D1 database id and `LTA_ACCOUNT_KEY` are owner steps (`docs/NEEDS-VIN.md`).
2. Report outcomes in a line or two.
