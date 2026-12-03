# Bus Board: Free tier budget

Rule: free tiers only, nothing that can bill. See the owner's never-spend rule.

## Limits (checked 2026-12-03)
| Service | Free limit |
|---|---|
| Workers requests | 100k per day |
| Static assets | Free and unlimited |
| External subrequests | 50 per invocation |
| Cloudflare-service subrequests | 1,000 per invocation |
| CPU | 10 ms per invocation |
| D1 | 5M reads, 100k writes per day, 5 GB |
| KV | 1k writes per day (unusable here) |
| LTA DataMall | 10M calls per day threshold |

LTA is not the bottleneck. Worker requests from polling are.

## Per endpoint
| Endpoint | LTA subrequests | D1 reads | D1 writes | Cache TTL |
|---|---|---|---|---|
| `GET /api/d/:id/frames` and `/api/d/:id` | 0 to 4 bus stops on a cache miss, plus crowd and alerts if a station is set | 1 (board) | 0 | Bus 20 s, crowd 5 min, alerts 60 s |
| `POST /api/boards` | 0 | 0 | 1 | none (rate limited) |
| `PUT /api/boards/:id` | 0 | 1 | 1 | none |
| `GET /api/stops?q=` | 0 (5-digit code lookup may call BusStops) | a few | 0 | short |
| `GET /api/stops.json` | 0 | 1 (bulk) | 0 | 1 day |
| Cron directory load | `DIR_PAGES_PER_RUN` (default 2) per run, one run every 10 min until done | 1 per run when idle, a few when loading | about 31k rows per weekly cycle | none |

Arrivals are never written to D1.

## Polling budget
- Poll every 60 s: 1,440 requests per board per day.
- Minus quiet hours (device sleeps, `sleepUntil`): about 1,000 per board per day.
- 100,000 / 1,000 = 100 boards. Leave room for web traffic: about 90 boards.
- Frame sets for now, +1 and +2 min mean a missed poll or two shows correct times anyway, so polls can be slow.

## The knob
Every response carries `pollMs`. The server raises it when the daily count runs high (for example 60 s to 90 s to 120 s). Devices obey it. Tablet pages obey it too.

## Cron directory load
- ONE cron trigger, every 10 minutes (the free plan allows 5 per account, shared with other Workers).
- Each run reads `meta`. Directory complete and under 7 days old: return after one D1 read. Otherwise load the next `DIR_PAGES_PER_RUN` pages (BusStops first, then BusRoutes) from a stored cursor and upsert them.
- A full load is about 65 pages, so about 33 runs (about 5.5 hours). It starts automatically within about 6 hours of the first deploy, then refreshes weekly. Until it completes, search by code uses the live fallback and `/api/stops.json` says `loaded:false`.
- `DIR_PAGES_PER_RUN` is the CPU knob: the free plan allows 10 ms CPU per invocation, so lower it to 1 if runs fail on CPU.
- About 31k row writes per cycle, far below the 100k per day limit.

## Cache API
- Only promised on custom domains. Use `bus.vwesley.dev` to get one shared cache per colo (Singapore traffic lands in SIN).
- On `workers.dev` the Worker falls back to an in-isolate Map. Hit rate is lower but correct.

## If the budget runs out (no spending)
1. Longer polls (the `pollMs` knob).
2. Wider quiet hours (default off at night).
3. Fewer frame sets or longer page time.
4. Stop accepting new boards (rate limit).
Never upgrade to a paid plan. Past the limit, Workers return errors until the next day, and devices show "NO DATA" and back off.
