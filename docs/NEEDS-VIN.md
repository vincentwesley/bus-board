# Bus Board: Needs Vin (owner-only steps)

Run commands in `C:\Coding Projects\bus-board`.

> **Keep the LTA key to yourself.** Never paste it into a Claude chat or any file in the repo. Enter it only at the hidden prompt of `npx wrangler secret put LTA_ACCOUNT_KEY`, in your own terminal (not `!` inside Claude). If it ever leaks, ask LTA for a new key via the DataMall contact page and run the same command again.

1. **LTA DataMall key.** Request it at https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html (purpose: Website/Portal). The key arrives by email. Until it is set, the site runs in clearly labelled DEMO mode.
2. **Cloudflare deploy.**
   ```
   npx wrangler login
   npx wrangler d1 create bus-board
   ```
   Paste the printed `database_id` into `wrangler.jsonc`. Then:
   ```
   npx wrangler d1 migrations apply bus-board --remote
   npm run build && npx wrangler deploy
   npx wrangler secret put LTA_ACCOUNT_KEY
   ```
   (Paste the key from step 1 when asked. If `wrangler deploy` complains that the rate-limit `namespace_id` 1001 or 1002 is already used in your account, change them in `wrangler.jsonc` to any other unused integers.)
   Live at https://bus-board.vwesley.workers.dev. The stop directory loads automatically within about 6 hours of the first deploy (one cron every 10 minutes), then refreshes weekly. Until then, search by 5-digit stop code uses the live fallback and near-me is unavailable.
3. **Optional custom domain `bus.vwesley.dev`** (enables the shared Cache API). Cloudflare dashboard > Workers & Pages > bus-board > Settings > Domains & Routes > Add Custom Domain > `bus.vwesley.dev`. This needs vwesley.dev on the same Cloudflare account. Links and QR codes follow whichever address the page is opened on, so nothing else changes.
4. **IPOS trademark check (manual).** Go to https://digitalhub.ipos.gov.sg/ > IP Search > Trade Marks. Search "Bus Board" and "BusBoard", then run Similar Mark Search. If a conflicting Singapore mark appears in classes for apps or displays, tell Claude. Findings so far are in `DECISIONS.md` D12.
5. **Make your own board.** Open the site, create a board, add your stops and services. Put the display link on the tablet or TV. Print the QR card.
6. **Hardware, when ready.** Buy from the list in `docs/HARDWARE.md` section 3 (ask the panel's seller which driver chip it has first), then follow `docs/HARDWARE-EVENING.md`. Nothing has been bought.
