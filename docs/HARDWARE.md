# Bus Board: Hardware

Nothing here is bought yet. Prices marked (est.) are estimates: verify before buying.

## 1. What the software expects
**Endpoint:** `GET /api/d/<displayId>/frames` (application/octet-stream). The device holds only the read-only display id. No LTA key on the device.

**Binary format** (little-endian):
| Bytes | Field |
|---|---|
| 0..3 | ASCII "BBF1" |
| 4 | width (u8) |
| 5 | height (u8) |
| 6 | pages per set (u8) |
| 7 | sets (u8, 3: now, +1 min, +2 min) |
| 8..9 | pageMs (u16) |
| 10..11 | pollS (u16) |
| 12..15 | sleepS (u32, 0 = none) |
| 16..19 | serverEpochS (u32) |
| 20 | brightness (u8, 0..255, already dimmed for quiet "dim") |
| 21 | flags: bit0 demo, bit1 off, bit2 stale |
| 22..69 | palette: 16 x RGB888 |
| 70.. | frames: sets x pages x (width*height/2) bytes, row-major, two pixels per byte, high nibble = left pixel |

**Device behaviour**
- Poll every `pollS` seconds (the server may raise it). Back off on failure.
- Show the current set (one per minute since `serverEpochS`): step through its pages every `pageMs`. Move to the next set each minute.
- When all sets are used up with no new fetch, show a built-in "NO DATA" frame and keep retrying.
- Flag bit2 (stale) is already drawn by the server as a red pixel. Bit1 (off): blank the panel. Brightness byte sets panel brightness.
- If `sleepS` is not 0, sleep that long (no polling).
- HTTPS needs a CA bundle. The esp32-core-kit refuses https without a CA. Use the Arduino-ESP32 `setCACertBundle` or pin the Cloudflare edge roots. This is a next-session task.
- The display id is entered once in the WiFiManager portal (a custom parameter). Hold BOOT to reset WiFi and the id.
- Settings changes arrive on the next poll. No reflashing.

**Tablet route (no hardware):** open `/d?id=<displayId>` on an old tablet or TV browser. Use Android screen pinning or a kiosk app to lock it. The page uses Wake Lock to keep the screen awake. Keep it on a charger.

## 2. Wiring and power
- HUB75 to ESP32: use the default pin map of ESP32-HUB75-MatrixPanel-DMA. Verify against the library README before wiring.
- Power the panel from a separate 5 V 4 A supply into the panel's VH4 power connector.
- Join grounds: supply GND, panel GND and ESP32 GND together.
- Never power the panel from the ESP32 5V pin. Power the ESP32 over its USB port or from the same 5 V supply's regulated output.
- Boards: classic ESP32 (WROOM-32) or ESP32-S3. C3 is NOT supported by the DMA library.

## 3. Shopping list (LED route)
Order of search: Shopee SG first, then Lazada SG, then Sim Lim Tower (Continental Electronics; Sgbotic or Cytron as alternates).

| Part | Price (SGD) | Source or note |
|---|---|---|
| P5 64x32 HUB75 panel | S$30-45 landed (est., from Waveshare US$21.99: https://www.waveshare.com/product/rgb-matrix-p5-64x32.htm). Shopee generic S$20-35 (est., verify) | 320 x 160 mm |
| ESP32-WROOM-32 devkit | S$8-15 on Shopee (est.). Desertcart 3-pack S$30: https://www.desertcart.sg/products/191310791-esp-wroom-32-esp32s-esp32-development-board-2-4ghz-dual.md | Classic ESP32 |
| ESP32-S3 DevKitC-1 (alternative) | S$22.78, DigiKey SG: https://digikey.sg/en/products/detail/espressif-systems/ESP32-S3-DEVKITC-1-N8R2/15199627 | Dearer, no need |
| 5 V 4 A adapter | S$10-20 on Shopee (est.). RS SG S$36-44: https://sg.rs-online.com/web/p/ac-dc-adapters/1440968 | Check it is a regulated 5 V supply |
| VH4 to barrel or screw-terminal cable | S$3-8 (est.) | |
| Jumper wires | S$2-4 (est.) | |
| Frame: IKEA RIBBA or photo frame, 3D print, or 2 L-brackets | S$5-10 (est.) | |
| Smoked acrylic diffuser (optional) | S$5-10 (est.) | Improves contrast |

**Target build: about S$50-60** with generic Shopee parts (estimate). Do not buy anything yet.

**Tablet route:** S$0 with an old tablet, plus a stand at S$5-15 (est.).

## 4. Power and brightness
- The panel draws up to about 20 W at full white. The UI is mostly black with sparse text, so it uses far less.
- Quiet "dim" mode sets brightness to 25%. Night "off" blanks the panel and the device sleeps.
- Keep panel brightness moderate indoors. Full brightness is rarely needed and adds heat.
- Large text mode (`display.size: "large"`) is meant for viewing at 5 m and beyond.
