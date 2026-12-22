# Bus Board: internal contract (source of truth for all builders)

All times: epoch ms; wall-clock logic uses Asia/Singapore (UTC+8, no DST; use fixed +8h offset, not Intl, for speed and determinism).

## src/shared/types.ts
```ts
export type Day = "wd" | "sat" | "sun";
export type BusPlace = { kind: "bus"; code: string /* 5 digits */; label?: string /* <= 16 chars, user's own name */; services: string[] /* ServiceNo e.g. "190", "960e"; >= 1 */ };
export type MrtPlace = { kind: "mrt"; code: string /* station code e.g. "EW13" */; label?: string };
export type Place = BusPlace | MrtPlace;
export type Setup = { id: string /* [a-z0-9]{1,12} */; name: string /* <= 24 */; places: Place[] };
export type Rule = { setupId: string; days: Day[]; start: string /* "HH:MM" */; end: string /* "HH:MM", may wrap midnight */ };
export type Quiet = { start: string; end: string; mode: "dim" | "off" } | null;
export type Theme = "amber" | "white" | "mint";
export type BoardConfig = {
  v: 1;
  name: string;            // <= 24, e.g. "Home"
  setups: Setup[];         // 1..5
  defaultSetupId: string;
  rules: Rule[];           // 0..10, first match wins
  override: { setupId: string; until: number } | null;
  quiet: Quiet;
  display: { width: 64 | 128; size: "normal" | "large"; theme: Theme; brightness: number /* 10..100 */ };
};
```

## src/shared/limits.ts
`MAX_PLACES = 4`, `MAX_SERVICES = 10` (bus services summed across places in ONE setup; a station costs a place, 0 services), `MAX_SETUPS = 5`, `MAX_RULES = 10`.
`validateConfig(c: unknown): { ok: true; config: BoardConfig } | { ok: false; errors: string[] }` — strict: rejects unknown keys, wrong types, dup places, bad codes, label/name length, setupId refs, HH:MM format. Human-readable errors ("Morning: 11 services chosen, the limit is 10").
`servicesLeft(setup: Setup): number`, `placesLeft(setup: Setup): number`.

## src/shared/schedule.ts
`sgParts(now: number): { day: Day; minutes: number /* since SGT midnight */; dow: number }` (public holidays count as "sun"? -> no, YAGNI; note it).
`activeSetup(c: BoardConfig, now: number): Setup` (override if until > now, else first matching rule, else default).
`quietMode(c: BoardConfig, now: number): "on" | "dim" | "off"` and `quietEndsAt(c, now): number | null`.

## src/shared/arrivals.ts
- `parseBusArrival(raw: unknown): ServiceArrival[]` from LTA v3 BusArrival JSON: `{ service, operator, next: Bus[] }`, `Bus = { eta: number; monitored: boolean; load: "SEA"|"SDA"|"LSD"|""; type: "SD"|"DD"|"BD"|""; wab: boolean }`; drops buses with empty/invalid EstimatedArrival. Never throws.
- `minutesText(eta: number, now: number): string` — LTA rule: floor((eta-now)/60000); `< 1` (incl. negative) => "Arr"; else String(n). Over 99 => "99+".
- `serviceState(next: Bus[], window: RouteWindow | null, now: number): "ok" | "no-est" | "not-operating"` — LTA advisement: data present => ok; else window known and now inside first..last (handles last bus after midnight, e.g. first 0530 last 0030) => "no-est"; window known and outside => "not-operating"; window unknown => "no-est".
- `RouteWindow = { first: string /* "HHMM" */; last: string }` per day; `windowFor(times: {wd,sat,sun}, now)`. LTA "-" or empty => unknown.

## Display payload — GET /api/d/:displayId (JSON) and GET /api/d/demo
```ts
export type BusRow = { service: string; state: "ok" | "no-est" | "not-operating"; next: Bus[] /* 0..3, sorted */ };
export type PlaceView =
  | { kind: "bus"; code: string; label: string; rows: BusRow[]; error?: "unavailable" }
  | { kind: "mrt"; code: string; label: string; lines: { line: string; status: "normal" | "disrupted" | "unknown"; message?: string }[]; crowd: "l" | "m" | "h" | "NA" };
export type DisplayPayload = {
  now: number; fetchedAt: number /* oldest upstream fetch used */; pollMs: number; sleepUntil: number | null;
  configVersion: number; mode: "on" | "dim" | "off"; boardName: string; setupName: string; demo: boolean;
  display: BoardConfig["display"]; places: PlaceView[]; attribution: string;
};
```

## Frames — GET /api/d/:displayId/frames (application/octet-stream), also POST /api/preview/frames {setup, display} (no auth, rate-limited, demo data if no key)
Built by `src/shared/frames.ts encodeFrames(payload, now): Uint8Array` using `render.ts renderPages(payload, now, width, height=32): Uint8Array[]` (each page = width*height 4-bit palette indices, one byte per pixel in memory).
Binary layout (little-endian):
- 0..3 ASCII "BBF1"; 4 u8 width; 5 u8 height; 6 u8 pages per set; 7 u8 sets (3: now, +1 min, +2 min)
- 8 u16 pageMs; 10 u16 pollS; 12 u32 sleepS (0 = none); 16 u32 serverEpochS; 20 u8 brightness (0..255, already dimmed for quiet "dim"); 21 u8 flags (bit0 demo, bit1 off, bit2 stale)
- 22..69 palette: 16 x RGB888 (48 bytes)
- 70.. frames: sets x pages x (width*height/2) bytes, row-major, two pixels per byte, high nibble = left pixel.
The simulator decodes exactly these bytes (`decodeFrames(buf)` in frames.ts) and draws them, so simulator == hardware.

## Layout (render.ts), 64x32
- Font: Spleen 5x8 (BSD-2-Clause, Frederic Cambus, https://github.com/fcambus/spleen, file spleen-5x8.bdf), printable ASCII 0x20-0x7E converted to `src/shared/font.ts` (one Uint8Array of 8 row-bytes per glyph, 5 MSBs used) by a committed script `scripts/bdf-to-ts.mjs`; licence text in THIRD_PARTY_NOTICES. Advance 6 px. Row height 8 px => 4 text lines.
- LTA loop-service note: 225G/225W, 243G/243W, 410G/410W are distinct services; keep the suffix (4 chars fits).
- Line 0 (header): place label (truncate) left, SGT clock "HH:MM" right, dim colour. Page dots if >1 page.
- Lines 1-3: service rows "SVC" left (max 4 chars, bright), next minutes right-aligned at x≈40, after minutes right-aligned at x=63 (dim). "Arr" in accent colour. No-est => "NA", not-operating => "--". A 2x2 load dot at the start of the row in green/amber/red (SEA/SDA/LSD) when known.
- Rows sorted by soonest next eta per place; places with >3 rows split into pages; each page = one place. Station page: header = station label; rows = line status ("EWL OK" / "EWL DISR") and "CROWD L/M/H".
- Stale (now - fetchedAt > 60 s) => single pixel top-right blinks? NO blinking: solid red pixel at (width-1, 0).
- `display.size: "normal" | "large"` (add to BoardConfig.display; default "normal"). Large = for 5 m+ viewing: no header, 2 rows of 16 px: service number in 1x font vertically centred at left, NEXT arrival minutes in a 2x-scaled font (10x16 per glyph, advance 12) right-aligned; "Arr" uses 1x font in accent colour, centred in the 2x box; "after" time omitted; place label shown on its own 1-second page? NO: place label shown as a 1x-dim 8px line only when a page starts a new place AND there is more than 1 place → keep simple: large mode pages are per place, header-less, 2 services per page. Stale pixel still applies.
- 128 wide: 6 rows -> header + 3 rows per half, two places side by side. (Implement width param; 64 is the tested default.)
- Error place (unavailable) => "NO DATA" row.
- Mode off => single blank page; dim => brightness scaled to 25%.
- Themes: amber (#ffb000 primary), white, mint (#4fe0a0) — accent/dim derived; palette index 0 = black.

## Board API (Worker)
- POST /api/boards {config} -> 201 {boardId, editKey, displayId, configVersion}  (rate limited)
- GET /api/boards/:boardId  [Authorization: Bearer <editKey>] -> {config, configVersion, displayId}
- PUT /api/boards/:boardId [auth] {config, configVersion} -> {configVersion} | 409 {error}
- POST /api/boards/:boardId/rotate [auth] -> {editKey}
- DELETE /api/boards/:boardId [auth] -> 204
- GET /api/d/:displayId (JSON), /api/d/:displayId/frames (binary); displayId "demo" = built-in demo board.
- GET /api/stops?q=  -> {stops: StopHit[] } (<=20; 5-digit q = exact code first); StopHit = {code,name,road,lat,lon,services:string[]}
- GET /api/stops/:code -> StopHit
- GET /api/stops.json -> {v, stops: [code, name, road, lat, lon][]} (Cache-Control 1 day)
- GET /api/stations?q= -> {stations: {code, name, lines: string[]}[]}
- Attribution string (every payload, site footer, display page): `Contains information from LTA DataMall (Bus Arrival, Bus Stops, Bus Routes, Train Service Alerts, Station Crowd Density) accessed on <YYYY-MM-DD SGT> from the Land Transport Authority, made available under the terms of the Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence`. Station names: `© OpenStreetMap contributors, ODbL 1.0`.
- Errors: {error:{code,message}}; never leak internals. IDs: boardId/displayId = 16 chars base32 random; editKey = 32 bytes base64url; store SHA-256(editKey) hex.

## Pages (Vite multi-page, static assets)
- `/` landing: what it is, live DEMO simulator (LED + tablet toggle), "Make your board" CTA.
- `/new` create a board (name, first setup) -> shows edit link + display link + QR card.
- `/board#b=<boardId>&k=<editKey>` settings (fragment so the key never reaches server logs). Saves the link in localStorage for the household phone ("Open my board").
- `/d?id=<displayId>` full-screen tablet/TV display; `/d?id=<displayId>&led=1` LED simulator full screen.
- `/privacy`, `/about` (attribution, disclaimer, hardware notes link). 404 page from the kit.

## As built (differences from the contract above, 2026-12-03)
- **Station data:** `stations.json` lists `lines` as LTA crowd-API names (`EWL`, `NSL`, ...), not two-letter prefixes. It holds 174 MRT stations and no LRT.
- **`/api/stops.json`:** returns `{ v, loaded, demo?, stops }`. `loaded` stays false until the first full directory load. The settings page searches this list on the phone and calls `/api/stops?q=` only while it isn't loaded.
- **Directory cron:** one trigger, `*/10 * * * *`, not two weekly ones. A cursor in `meta` loads `DIR_PAGES_PER_RUN` pages per run and refreshes weekly.
- **Timing constants:** all live in `src/shared/timing.ts`. Pages poll with `startPoller` (`src/app/common.ts`), which backs off on errors and pauses while the tab is hidden.
- **Rendering:** the header label fits about 5 characters on a 64-wide board. The "after" column shows only the second bus. Page dots sit on the last row. Frame sets 1 and 2 shift `fetchedAt` together with `now`, so the stale pixel only reflects the real fetch age.
- **Demo:** `/api/d/demo` is built straight from `demoPayload`, not through the board pipeline. Demo arrivals exist only for stops 83139 and 01012.
- **Demo mode:** one switch, `src/worker/source.ts` (`sourceFor(env)`): the demo and LTA sources answer the same calls (arrivals, MRT status, stop fallback and lookup), so no other file checks `DEMO` (2026-12-21).
