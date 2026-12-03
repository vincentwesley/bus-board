# Bus Board

Live Singapore bus arrivals: a public website and a home display. By Vin's Atelier.

## Run
```
npm ci --ignore-scripts
npm run dev          # front end
npm run dev:worker   # Worker + D1 via wrangler
npm run check        # typecheck + lint + unit
npm run build        # dist/
```

## Secrets and network calls
- Secrets: `LTA_ACCOUNT_KEY` (name in `.dev.vars.example`, never commit values; deploy with `npx wrangler secret put`).
- Network calls: LTA DataMall (from the Worker only). The browser talks to same-origin `/api/*`. Geolocation is used only for "near me", on request.

## Data
Stop and route data is bundled JSON refreshed by a weekly cron; D1 holds app state. No analytics or trackers.

## Removal on request
Third-party data (LTA DataMall) is credited in `THIRD_PARTY_NOTICES.md`; to have anything removed, open an issue or contact the owner via GitHub (vincentwesley).

## Deploy
Cloudflare Workers static assets (`wrangler.jsonc`); fill `database_id` first. See `docs/NEEDS-VIN.md`.

## Credits
Designed and built by Vin, Vin's Atelier (https://vwesley.dev). Logo by @portus_workstation / @wason25_pz (Instagram); the logo is all rights reserved (see `NOTICE.md`), not covered by the MIT licence.

## Licence
MIT, see `LICENSE`; personal content in `NOTICE.md`. Third-party material in `THIRD_PARTY_NOTICES.md`.

Provided as is, no warranty.
