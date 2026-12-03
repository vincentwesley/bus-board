# Research (2026-12-03)

## 1. LTA DataMall: API, terms, attribution
Sources: [API guide v6.11, 30 Oct 2026](https://datamall.lta.gov.sg/content/dam/datamall/datasets/LTA_DataMall_API_User_Guide.pdf) · [API Terms of Service](https://datamall.lta.gov.sg/content/datamall/en/api-terms-of-service.html) · [Website Terms of Use](https://datamall.lta.gov.sg/content/datamall/en/term-of-use.html) · [Singapore Open Data Licence](https://data.gov.sg/open-data-licence) · [Dynamic datasets](https://datamall.lta.gov.sg/content/datamall/en/dynamic-data.html)

**API facts used**
- Base `https://datamall2.mytransport.sg/ltaodataservice/`, header `AccountKey`. Paged datasets return 500 records per call (`$skip`).
- `v3/BusArrival?BusStopCode=` updates every 20 s; next 3 buses per service (`NextBus`, `NextBus2`, `NextBus3`), each with `EstimatedArrival` (ISO, +08:00), `Monitored` (1 = from bus location, 0 = schedule), `Load` (SEA/SDA/LSD), `Feature` (WAB), `Type` (SD/DD/BD). When only the last bus is left, NextBus2/3 are blank. Off-hours or maintenance return no data at all.
- `BusRoutes`: per service/direction/stop, `WD|SAT|SUN_FirstBus|LastBus` (HHMM). Not filterable, about 26k rows (about 52 calls).
- `BusStops`: code, road, description, lat/lon; optional `BusStopCode` filter (since v6.8).
- `TrainServiceAlerts`: `Status` 1 (normal or minor delay) or 2 (disrupted), affected line, direction, stations, shuttle, message. Ad hoc.
- `PCDRealTime?TrainLine=`: station crowd level l/m/h/NA per 10-minute window.

**LTA front-end advisement (followed exactly)**
1. Always show arrival data when present, even outside scheduled hours. With no data: "No Est. Available" if in operation (from BusRoutes hours), "Not In Operation" if not.
2. Round minutes down; under 1 minute shows "Arr".
3. Optional load colours: green = seats, amber = standing, red = limited standing.
4. WAB and Monitored indicators are free-form.
5. Loop services 225, 243 and 410 are split into G/W variants; show them separately.

**Terms and how we comply**
| Requirement | Source | How Bus Board complies |
|---|---|---|
| ≤ 10 million calls/day threshold | API ToS cl. 4–5 | Shared edge cache per stop (20 s), one call per stop not per board; Worker free tier caps us far below. |
| Keep credentials confidential | API ToS cl. 10(b) | Key is a Worker secret only; never in repo, browser, device, logs, URLs or cache keys. |
| Conspicuous source notice | SODL | Footer, display page, privacy page and every API payload carry the SODL notice with date and licence link. |
| No sub-licensing of the API; point people wanting raw data to data.gov.sg | API ToS cl. 6–9 | We serve rendered arrivals for chosen stops only, not bulk feeds; README points to DataMall. |
| No LTA logos or branding, no implied endorsement | Website ToU s. 22 | Own name, own logo, "not affiliated with LTA" disclaimer. |
| "As is", no liability | API ToS cl. 11–12, SODL | Disclaimer on the site and in the README: not for safety-critical use. |

## 2. Prior art
- Singapore phone apps: [100Bus](https://apps.apple.com/sg/app/id1600120667) (widgets, no ads or tracking), [SG Bus Arrival](https://apps.apple.com/us/app/sg-bus-arrival/id1520884982), SingBUS and Singabus. All are phone-first and all use DataMall.
- Home device: [Bus Aunty](https://busaunty.com/products/bus-aunty-bus-timer) (e-ink bus timer, two stops at a time, 30 s refresh; [review](https://www.techedt.com/bus-aunty-review-bringing-bus-arrival-times-into-the-home)) is the closest product. Small e-ink is not readable across a room.
- [Tidbyt / Pixlet](https://github.com/tidbyt/pixlet) and [Pixbyt](https://github.com/DouweM/pixbyt): the server renders 64x32 frames and the device only displays them, so no keys sit on the device. **We copy this.**
- [mta-led-sign](https://github.com/harrisonlingren/mta-led-sign): a server holds the key and a Matrix Portal polls it. [Hackaday transit sign](https://hackaday.com/2022/11/12/a-private-view-of-a-public-transport-sign): the device calls the API directly, so the key is on the device. **We avoid this.**
- [ESPHome HUB75](https://esphome.io/components/display/hub75/) and [ESP32-HUB75-MatrixPanel-DMA](https://github.com/mrcodetastic/ESP32-HUB75-MatrixPanel-DMA): ESP32 / S2 / S3 supported, C3 not.
- **Copy:** no ads or tracking (100Bus), server-rendered frames (Tidbyt), cycling stops (Bus Aunty).
- **Avoid:** keys on devices; tiny e-ink; phone-only; dense screens.
- **Stand out:** across-the-room LED or TV readability; QR-to-settings any family member can use; time-of-day setups; "near me" computed on the phone (location never sent); MRT status and crowd level on the same board; LTA-correct no-data states; a free, open-source build under about S$60.

## 3. Readability
- Rule of thumb: 1 in of letter height per 10 ft ([Signs.com](https://www.signs.com/blog/?p=16381)); ADA 703.5.5 gives about 1.1 in at 10 ft ([Corada](https://www.corada.com/documents/2010ADAStandards/703-5-5?highlight=703.5.5)).
- On a P5 panel (5 mm pitch), 6 px cap height = 30 mm ≈ 1.2 in. That's comfortable at 3 m and acceptable at 5 m (16 ft needs about 1.6 in by the strict rule), so we use the largest digits possible: minutes are the only bright element, and labels are dim.
- Night: firmware brightness plus a "dim" quiet mode (25%); the dark background keeps current draw low.

## 4. Key off the device
The device holds only a read-only display id. It fetches pre-rendered frames from our Worker, which holds the key and caches per stop. Settings changes reach the device on its next poll (`configVersion`), with no reflashing.

## 5. Fonts
[Spleen 5x8](https://github.com/fcambus/spleen) (BSD-2-Clause) is used for both the TS renderer and future firmware. Tom Thumb 3x5 is too small; the Adafruit glcdfont licence is unclear.
