# Bus Board

Live Singapore bus arrivals for a home display. Pick up to 4 stops or MRT stations and 10 services, then show them on an LED panel, an old tablet or a TV, readable from across the room. Free and open source, by Vin's Atelier.

**Live:** not yet; run it with `npm ci --ignore-scripts && npm run build && npx wrangler dev` (demo data, no key needed) · **Stage:** building; the site is ready, the LED board comes next

![Bus Board demo: the landing page's live LED simulator, making a board on a phone, then the LED panel and tablet views](docs/demo.gif)

All pictures use the built-in demo data (made-up arrival times), not real buses.

| Make a board on your phone | Board ready: display and settings links | Tablet or TV view | LED panel view (64x32) |
|---|---|---|---|
| ![Choosing stops and services](docs/screenshots/new-stops-390.png) | ![The board's display link and settings link](docs/screenshots/ready-390.png) | ![Large arrival times for two stops](docs/screenshots/display-tv-1280.png) | ![The same board as LED dots](docs/screenshots/display-led-1280.png) |

![Landing page with the live demo simulator](docs/screenshots/landing-1280.png)

## How it works
- A Cloudflare Worker holds the LTA DataMall key and fetches arrivals. The key never reaches the browser or a device.
- The site renders the board in your browser. For an LED panel, the Worker sends pre-rendered frames (`/api/d/<displayId>/frames`) that the device just displays. Settings changes arrive on the next poll.
- One pixel renderer feeds both the simulator and the frames.
- Design docs: `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/FREE-TIER.md`, `docs/HARDWARE.md`.
- LED panel firmware (ESP32 + HUB75): `firmware/`, flashing steps in `docs/HARDWARE.md` section 5.

## Run
```
npm ci --ignore-scripts
npm run check        # typecheck + lint + unit
npm run build        # dist/
npx wrangler dev     # Worker + D1 + site locally
```

## Secrets
Only `LTA_ACCOUNT_KEY` (name listed in `.dev.vars.example`). Never commit values. Deploy with `npx wrangler secret put LTA_ACCOUNT_KEY`.

## Network calls
- The Worker calls `datamall2.mytransport.sg` (LTA DataMall) only.
- The browser talks only to our own origin.
- No analytics, no trackers, no third-party runtime hosts.

## Data stored
- Board configs: the names you type, stop codes, schedules.
- No accounts, emails, addresses or locations.
- "Near me" runs on your phone. Your location is never sent.
- Board edit keys are stored only as a SHA-256 hash.

## Removal requests
Delete your board with the delete button on its settings page. For anything else, use a private report as described in `SECURITY.md`.

## Deploy
Cloudflare Workers with static assets (`wrangler.jsonc`). Owner steps: `docs/NEEDS-VIN.md`.

## Attribution and disclaimer
Contains information from LTA DataMall (Bus Arrival, Bus Stops, Bus Routes, Train Service Alerts, Station Crowd Density) from the Land Transport Authority, made available under the Singapore Open Data Licence version 1.0 (https://data.gov.sg/open-data-licence). Station names: (c) OpenStreetMap contributors, ODbL 1.0.

Bus Board is not affiliated with LTA or any bus operator. Not for safety-critical use. See `THIRD_PARTY_NOTICES.md`.

## Credits
Designed and built by Vin, Vin's Atelier (https://vwesley.dev). Logo by @portus_workstation / @wason25_pz (Instagram); the Vin's Atelier logo is all rights reserved (see `NOTICE.md`), not covered by the MIT licence.

## Licence
MIT, see `LICENSE`; personal content in `NOTICE.md`.

Provided as is, without warranty.
