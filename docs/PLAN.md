# Bus Board: Plan

A public site plus a home display for Singapore bus arrivals. Up to 4 stops or stations and 10 services per setup. Any screen becomes a board: a P5 64x32 LED panel on an ESP32 later, or an old tablet or TV now. This phase is software only.

Contract: `ARCHITECTURE.md`. Facts and sources: `RESEARCH.md`. Reasons: `DECISIONS.md`.

| Milestone | Scope | Status |
|---|---|---|
| M0 Research | LTA terms and API facts, prior art, name check, SGD hardware prices. Results in `RESEARCH.md`. | Done |
| M1 Scaffold | Project from the house starter, docs skeleton, identity and pre-public gate. | Done |
| M2 Build | `src/shared/` (arrivals, limits, schedule, renderer, font, frames), `src/worker/` and `migrations/` (routes, auth, cache, cron loader, demo fixtures, rate limit, `pollMs`), `src/app/` (landing, create, settings, simulator, display page), docs. Dev rounds compile only. | Done |
| M3 Test round | One round: `npm run check`, build, unit and Worker tests, headless e2e acceptance (stranger flow at 375 px), axe, visual check (dark and light), design review, security review. Fix, then re-run only what failed. | Done (55 unit/worker, 74 e2e, axe clean, 2 design-review rounds, security review clean) |
| M4 Ship | `ship-batch`, push `main`, update `next-session.md` (hardware session), memory line. | Done 2026-12-03 |

## After M4 (not in this phase)
- Hardware session: ESP32 firmware with ESP32-HUB75-MatrixPanel-DMA, blit `/frames`, CA bundle for HTTPS. See `HARDWARE.md`.
- Optional 128x32 chained panel (the renderer already takes a width).
- Owner steps: `NEEDS-VIN.md`.
