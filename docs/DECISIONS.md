# Bus Board: Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | One Worker plus static assets, vanilla TS. Copy (with credit) sg-data-hub's `upstreamJson`, `rec/str/num`, `loadBus`, `notice()` and `mrt-graph.json`. No runtime call to sg-data-hub. | sg-data-hub is private, undeployed and has no storage. Copying keeps one deployable and no extra hop. |
| D2 | D1 database holds boards and the directory (stops, route times, stations). Arrivals are never written to D1. They live in the Cache API with TTLs (bus 20 s, crowd 5 min, alerts 60 s), plus an in-isolate Map fallback on `*.workers.dev`. | Arrival writes would burn the 100k/day D1 write limit. KV allows only 1k writes/day. |
| D3 | Weekly cron loads BusStops and BusRoutes into D1 in two invocations (about 30 pages each, under 50 subrequests). Near me runs on the phone from a compact stops JSON. | BusRoutes cannot be filtered (about 52 pages). Location never leaves the device. |
| D4 | Creating a board returns `boardId`, an edit key (stored only as SHA-256) and a read-only display id. Edit link keeps the key in the URL fragment. Printable QR card. Rotate key revokes old links. Board creation is rate limited. | No accounts, no emails, no addresses stored. The fragment never reaches server logs. |
| D5 | One pixel renderer (`src/shared/render.ts`) feeds the simulator and `/frames`. | The simulator is the hardware output. A test compares bytes. |
| D6 | `/frames` returns frame sets for now, +1 and +2 min. The device steps through them on its own clock. After the set runs out it shows "NO DATA" and retries with backoff. Stale pixel after 60 s. | Short outages need no extra polling. The tablet view counts down locally from ETA timestamps. |
| D7 | Server-driven polling. Every response carries `pollMs` (default 60 s, longer near the daily budget) and `configVersion`. "Off" quiet mode sends `sleepUntil`. | About 1,000 requests per board per day, so about 90 boards fit the free tier. See `FREE-TIER.md`. |
| D8 | Layout 64x32: header line (label, clock) and 3 rows of `SVC next after`. LTA rules: round down, "Arr" under 1 min, "NA" no estimate, "--" not operating. Rows sorted by soonest arrival. Stations show line status and crowd, never invented arrivals. Width is a parameter. | LTA advisement. At 5 mm pitch a 7 px glyph is about 35 mm, readable at 3 to 5 m. 128x32 is the recorded upgrade. |
| D9 | Up to 5 named setups, each with 4 places and 10 services. Rules by weekday, Saturday or Sunday plus a time range, with a manual override. Quiet hours dim or turn the board off. Time is fixed UTC+8. Public holidays count as normal days (not handled). | Limits are checked on the client and authoritatively on the server. SGT has no DST, so a fixed offset is simpler and faster. |
| D10 | Address: `bus-board.vwesley.workers.dev` now (free). Recommended: `bus.vwesley.dev` (free subdomain of an owned domain), which enables the shared Cache API. A labelled DEMO mode replays fixtures when no key exists. | The Cache API is only promised on custom domains. DEMO keeps the public site useful before the key arrives. |
| D11 | Hardware notes live in `HARDWARE.md`. HUB75 DMA needs a classic ESP32 or S3, not a C3. HTTPS needs a CA bundle. The display id is entered once in the WiFiManager portal. | Settings changes never need reflashing. |
| D12 | Name "Bus Board" kept. | See below. |
| D13 | Large text mode (`display.size: "large"`) for viewing at 5 m and beyond. | A P5 panel caps a 6 px glyph at 30 mm. The strict sign rule wants about 40 mm at 5 m. Large mode uses 2x digits (16 px, about 80 mm). |

## D12 name check (2026-12-03)
- No Singapore app or GitHub project named Bus Board or BusBoard found (Play Store SG search, App Store via web search).
- Only hit: BusBoard Prototype Systems Ltd (UK breadboard and PCB maker). Trademarks filed 2018-11-19 for PCBs and breadboards: https://trademark.justia.com/owners/busboard-prototype-systems-ltd-3978534
- Different goods. The name is descriptive. Risk is low for a free, non-commercial site.
- Do not sell hardware under the name.
- IPOS search could not be automated. Manual check is step 4 in `NEEDS-VIN.md`.
- Domains: busboard.app and busboard.sg looked unregistered on who.is (unconfirmed). Not needed and would cost money, so not recommended.
