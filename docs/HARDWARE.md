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
- HTTPS: the firmware trusts the roots Cloudflare's certificates chain to (Let's Encrypt, Google Trust Services, SSL.com), listed in `firmware/include/roots.h`, and sets its clock by NTP before the first request.
- The display id is entered once in the WiFiManager portal (a custom parameter). Hold BOOT for 3 seconds to reset Wi-Fi and the id.
- Settings changes arrive on the next poll. No reflashing.

**Tablet route (no hardware):** open `/d?id=<displayId>` on an old tablet or TV browser. Use Android screen pinning or a kiosk app to lock it. The page uses Wake Lock to keep the screen awake. Keep it on a charger.

## 2. Wiring and power
- HUB75 to ESP32: the firmware uses the default pin map of ESP32-HUB75-MatrixPanel-DMA 3.0.12. The table for both boards is in `HARDWARE-EVENING.md` section 2, copied from that version's `esp32-default-pins.hpp` and `esp32s3-default-pins.hpp`.
- Power the panel from a separate 5 V 4 A supply into the panel's VH4 power connector.
- Join grounds: supply GND, panel GND and ESP32 GND together.
- Never power the panel from the ESP32 5V pin. Power the ESP32 over its USB port or from the same 5 V supply's regulated output.
- Boards: classic ESP32 (WROOM-32) or ESP32-S3. C3 is NOT supported by the DMA library.

## 3. Shopping list (LED route)
Order of search: Shopee SG first, then Lazada SG, then Sim Lim Tower (Continental Electronics; Sgbotic or Cytron as alternates).

| Part | Price (SGD) | Source or note |
|---|---|---|
| P5 64x32 HUB75 panel (ask the seller for the driver chip first, see below) | S$30-45 landed (est., from Waveshare US$21.99: https://www.waveshare.com/product/rgb-matrix-p5-64x32.htm). Shopee generic S$20-35 (est., verify) | 320 x 160 mm |
| ESP32-WROOM-32 devkit | S$8-15 on Shopee (est.). Desertcart 3-pack S$30: https://www.desertcart.sg/products/191310791-esp-wroom-32-esp32s-esp32-development-board-2-4ghz-dual.md | Classic ESP32 |
| ESP32-S3 DevKitC-1 (alternative) | S$22.78, DigiKey SG: https://digikey.sg/en/products/detail/espressif-systems/ESP32-S3-DEVKITC-1-N8R2/15199627 | Dearer, no need |
| 5 V 4 A adapter | S$10-20 on Shopee (est.). RS SG S$36-44: https://sg.rs-online.com/web/p/ac-dc-adapters/1440968 | Check it is a regulated 5 V supply |
| VH4 to barrel or screw-terminal cable | S$3-8 (est.) | |
| 14 female-to-female jumper wires, 10-20 cm | S$2-4 (est.) | They push straight onto the panel's IN pins |
| Frame: IKEA RIBBA or photo frame, 3D print, or 2 L-brackets | S$5-10 (est.) | |
| Smoked acrylic diffuser (optional) | S$5-10 (est.) | Improves contrast |

**Check the panel's driver chip before buying.** The panel library drives plain shift-register panels only. Its README (3.0.12) lists ICND2012, RUC7258, FM6124, FM6126A / ICN2038S (needs a setting) and SM5266P as working, and says panels with S-PWM chips (MBI5051 to MBI5053, MBI6024, RUL6024, HX6158SP, ICND2055CP), FM6353 / ICN2053, SM1620B and RUL5358 don't. Ask the seller which chip it is.

**Target build: about S$50-60** with generic Shopee parts (estimate). Do not buy anything yet.

**Tablet route:** S$0 with an old tablet, plus a stand at S$5-15 (est.).

## 4. Power and brightness
- The panel draws up to about 20 W at full white. The UI is mostly black with sparse text, so it uses far less.
- Quiet "dim" mode sets brightness to 25%. Night "off" blanks the panel and the device sleeps.
- Keep panel brightness moderate indoors. Full brightness is rarely needed and adds heat.
- Large text mode (`display.size: "large"`) is meant for viewing at 5 m and beyond.

## 5. Firmware (`firmware/`)
A PlatformIO project for a classic ESP32 (`esp32dev`), an ESP32-S3 DevKitC-1 (`esp32-s3-devkitc-1`) or two chained panels (`esp32dev-128`). It uses the same pattern as Vin's `esp32-core-kit` (WiFiManager portal, BOOT-hold reset) but stands alone, so this public repo needs nothing private.
- `lib/bbf/bbf.h`: the BBF1 decoder and every timing rule (set per wall-clock minute, page stepping, brightness and off, poll, sleep and backoff, id and host checks, the NO DATA screen). Pure C++, tested on a computer with `pio test -e native` against the demo frames in `test/test_bbf/demo_frames.h`.
- `lib/bbf/glyphs.h` and `test/test_bbf/demo_frames.h` are generated by `tests/unit/firmware-fixtures.test.ts` (part of `npm test`, which fails if they drift from the TypeScript codec). Regenerate with `UPDATE_FIRMWARE_FIXTURES=1 npx vitest run tests/unit/firmware-fixtures.test.ts`.
- `src/main.cpp`: Wi-Fi, clock, HTTPS fetch (refuses anything but a whole, valid BBF1 file of at most 48 KiB, and keeps showing the last good one) and the panel.
- CI (`.github/workflows/firmware.yml`) runs the host tests and builds all three boards on every change under `firmware/`.
- Not included: OTA updates (flash over USB; the kit's OTA can be added later if the board ends up somewhere hard to reach).

The whole evening as a checklist, with wiring, pictures of each screen and what to do when something looks wrong: `HARDWARE-EVENING.md`.

### Flashing it (Vin, on the hardware evening, Windows)
1. Install VS Code, then the **PlatformIO IDE** extension (Extensions panel, search "PlatformIO IDE", Install). Wait until the PlatformIO icon (an ant head) appears on the left and it says it has finished installing.
2. In VS Code: **File > Open Folder** and pick `C:\Coding Projects\bus-board\firmware` (the `firmware` folder itself, not the repo root).
3. Plug the ESP32 into the PC with a USB data cable. If Windows doesn't see it, install the CP210x or CH340 USB driver named on the board's listing.
4. Click the PlatformIO icon, then under **esp32dev** (or **esp32-s3-devkitc-1** for an S3) click **Upload**. The first build downloads the tools and takes a few minutes. It ends with "SUCCESS".
5. The panel shows **WIFI SETUP / BusBoard**. On your phone, join the Wi-Fi network **BusBoard-Setup**. A setup page opens (if not, open http://192.168.4.1).
6. Tap **Configure WiFi**, pick your home Wi-Fi, type its password. In **Display id**, leave `demo` for the first test, or paste the display id from your board's settings page. Leave **Server** as it is. Tap **Save**.
7. The board joins your Wi-Fi, shows CONNECTING, then the demo board within a few seconds. It refreshes every minute.
8. To change the Wi-Fi or the display id later: hold the board's **BOOT** button for 3 seconds. It forgets both and opens BusBoard-Setup again.
9. Serial log (optional): PlatformIO **Monitor** at 115200 baud prints a line for every fetch that fails, and nothing when all is well.
