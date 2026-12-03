# Acceptance: milestone 1 (software, before hardware)

Each check is scripted. Unit = `npm test` (Vitest). E2E = `npx playwright test` (headless; Worker via `wrangler dev --local`, local D1, DEMO data). A check passes only when its script passes.

| # | Check | How it is proven |
|---|---|---|
| A1 | Minutes follow LTA rules: round down, under 1 min = "Arr", 3:49 = "3" | unit `arrivals.test.ts` |
| A2 | No data in hours = "No Est." (NA); outside hours = "Not In Operation" (--); data outside hours is still shown; last bus after midnight handled | unit `arrivals.test.ts` |
| A3 | Last bus (only NextBus) shows next and "--" for after | unit `render.test.ts` |
| A4 | Limits: max 4 stops/stations and 10 services per setup, enforced on server and shown as "N of 10 services left" | unit `limits.test.ts`; e2e `settings.spec.ts` (adding an 11th service is blocked with a message) |
| A5 | Setups and schedule: weekday-morning and weekend setups switch by time; override expires; quiet hours dim/off | unit `schedule.test.ts` |
| A6 | Stale and missing data: stale marker after 60 s; "NO DATA" when a stop fails; the device keeps counting down for 2 more minutes from the frame sets | unit `render.test.ts`, `frames.test.ts` |
| A7 | Simulator equals hardware: simulator draws the same `/frames` bytes the device gets | unit `frames.test.ts` roundtrip; e2e `simulator.spec.ts` compares canvas pixels to decoded frames |
| A8 | Key never leaves the server: no `AccountKey` value in any response, page, bundle or repo file | worker test (mocked LTA, key sentinel absent from all responses); `grep` over `dist/`; gitleaks |
| A9 | Only the household can change a board: wrong or rotated key gets 401; display id is read-only | worker tests `boards.test.ts` |
| A10 | Change takes effect on its own: after saving, the display shows the new setup within one poll, with no reload | e2e `stranger.spec.ts` |
| A11 | Stranger flow at 375 px: create a board, find a stop by name, by code and "near me" (mocked geolocation), pick services, save, open the display, change a service, see it on the display; in under 1 minute of scripted steps | e2e `stranger.spec.ts` |
| A12 | Try to break it: bad stop code, script in labels (rendered as text), over-limit JSON sent straight to the API (400), huge body (413), unknown display id (404), offline display (banner, data age, recovers when back) | worker tests + e2e `break.spec.ts` |
| A13 | Accessible: axe has no serious or critical issues on /, /new, /board, /d, /privacy, in dark and light | e2e `a11y.spec.ts` |
| A14 | Readable and on-brand: headless screenshots at 375 and 1280 px, dark and light; design-review passes | `visual-check` report in `qa-output/` |
| A15 | Attribution and credits: SODL notice on every page and payload; credits card and footer present | e2e `a11y.spec.ts` asserts text; worker test asserts `attribution` |
