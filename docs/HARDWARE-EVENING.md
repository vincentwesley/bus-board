# Bus Board: the hardware evening

A checklist for putting the LED board together, about two hours. Work from top to bottom: every step says what you should see before you go on. Every pin, message and command here comes from the firmware in `firmware/`; why things are this way is in `HARDWARE.md`.

> The pictures of the panel are drawn by the firmware's own code from the demo data it gets from the site. They are not photos.

## 0. Before the evening
- [ ] **The site is live.** Open https://bus-board.vwesley.workers.dev/d?id=demo on your phone. You should see the demo board with moving times. The LED board fetches from this address, so without it the panel can only say NO DATA. If it isn't live yet, do steps 1 and 2 of `NEEDS-VIN.md` first (step 2 alone is enough for the demo).
- [ ] **You have the parts** (prices and shops are in `HARDWARE.md` section 3):
  - [ ] one P5 64x32 HUB75 panel, with its red and black power cable
  - [ ] one ESP32 devkit with an **ESP32-WROOM-32** module (or an ESP32-S3-DevKitC-1; not a C3, and not a WROVER, which uses two of these pins itself)
  - [ ] one regulated 5 V 4 A power supply with a barrel plug, and a barrel socket with screw terminals
  - [ ] 14 **female-to-female** jumper wires, 10 to 20 cm (they push straight onto the panel's pins, so the ribbon cable stays in the box)
  - [ ] a USB **data** cable for the ESP32 (some cables only charge)
- [ ] **The panel's driver chips are a kind the library supports.** Ask the seller before buying, or read the small chips on the back of the panel:
  - Works: **ICND2012, RUC7258, FM6124, SM5266P**. **FM6126A / ICN2038S** needs a small setting in the firmware first.
  - Does not work: **FM6353, ICN2053, MBI5051 to MBI5053, MBI6024, RUL6024, RUL5358, SM1620B**, or anything the seller calls "S-PWM", "PWM chip" or "high refresh 3840 Hz".
- [ ] **VS Code with PlatformIO** on your PC (`HARDWARE.md` section 5, steps 1 and 2). Do this the day before: it downloads a lot.
- [ ] Your home Wi-Fi's name and password. It must be a **2.4 GHz** network: the ESP32 can't see 5 GHz ones.

## 1. Flash the ESP32 on its own (panel not connected)
1. In VS Code: **File > Open Folder**, pick `C:\Coding Projects\bus-board\firmware`.
2. Plug the ESP32 into the PC.
3. PlatformIO icon > **esp32dev** > **Upload** (for an S3: **esp32-s3-devkitc-1**). Or, in PlatformIO's own terminal (PlatformIO icon > Quick Access > Miscellaneous > **PlatformIO Core CLI**):
   ```
   pio run -e esp32dev -t upload
   ```
   - [ ] It ends with **SUCCESS**.
   - If it stops at `Connecting....`, hold the board's **BOOT** button until the percentages start, then let go.
4. On your phone, open the Wi-Fi list.
   - [ ] A network called **BusBoard-Setup** is there. The ESP32 works. Don't join it yet.
5. Unplug the ESP32.

## 2. Wire it up (everything unplugged)
**Rule for this whole section: no USB cable in the ESP32 and no power supply in the wall.**

### Signal wires
Turn the panel over. It has two 16-pin connectors: use the one marked **IN** (or **JIN**; on some panels an arrow points from it to the other one). The pin names are printed on the board next to the pins. With the names the right way up they usually read:

| Left pin | Right pin |
|---|---|
| R1 | G1 |
| B1 | GND |
| R2 | G2 |
| B2 | GND (may be marked E) |
| A | B |
| C | D |
| CLK | LAT (or STB) |
| OE | GND |

If the names printed on your panel are in another order, go by the panel.

Join these 13 signals and one ground:

| Panel | ESP32 (WROOM-32) | ESP32-S3 | Done |
|---|---|---|---|
| R1 | GPIO 25 | GPIO 4 | [ ] |
| G1 | GPIO 26 | GPIO 5 | [ ] |
| B1 | GPIO 27 | GPIO 6 | [ ] |
| R2 | GPIO 14 | GPIO 7 | [ ] |
| G2 | GPIO 12 | GPIO 15 | [ ] |
| B2 | GPIO 13 | GPIO 16 | [ ] |
| A | GPIO 23 | GPIO 18 | [ ] |
| B | GPIO 19 | GPIO 8 | [ ] |
| C | GPIO 5 | GPIO 3 | [ ] |
| D | GPIO 17 (may be marked TX2) | GPIO 42 | [ ] |
| LAT | GPIO 4 | GPIO 40 | [ ] |
| OE | GPIO 15 | GPIO 2 | [ ] |
| CLK | GPIO 16 (may be marked RX2) | GPIO 41 | [ ] |
| any GND | any GND | any GND | [ ] |

E is not used: a 64x32 panel doesn't need it.

### Power wires
1. Plug the power supply into its screw-terminal socket **with nothing else connected** and find which screw is + and which is −. They are marked. Unplug it again.
2. Put the panel cable's **red** wire in **+** and its **black** wire in **−**. If the cable has two red and two black ends, use both pairs. Tighten, then pull each wire gently: none should move.
3. Push the cable's white 4-pin plug into the panel's power socket.
   - [ ] **VCC / 5V on the panel lines up with the red wire, GND with the black.** Check twice: swapping them can kill the panel.
4. The ESP32 gets its power from its own USB cable. Don't join the ESP32's 5V or 3V3 pin to the panel.

## 3. First power-on
1. Plug in the **panel's power supply** first, then the **ESP32's USB cable** (your PC or a phone charger).
2. The panel shows these screens, in amber:

   ![Three panel screens: "BUS BOARD starting", then "WIFI SETUP BusBoard", then "CONNECTING"](screenshots/hardware/start-screens.png)

   - [ ] **BUS BOARD / starting** for a moment.
   - [ ] **WIFI SETUP / BusBoard**: it's waiting for you.
3. On your phone, join **BusBoard-Setup** (no password). A page opens; if it doesn't, open http://192.168.4.1. If the phone says the network has no internet, stay connected.
4. Tap **Configure WiFi**, pick your home Wi-Fi and type its password. Leave **Display id** as `demo` and **Server** as it is. Tap **Save**.
   - [ ] The panel shows **CONNECTING**, for up to about 15 seconds. BusBoard-Setup disappears from your phone's list.
5. The demo board appears. It has three pages, four seconds each:

   ![Three demo pages: bus times for two demo stops, then City Hall station with "EWL OK" and "CROWD M"](screenshots/hardware/demo-pages.png)

   - [ ] Colours: amber text, a nearly white **Arr**, small **green** squares at the left edge.
   - [ ] The clock at the top right is right and moves on each minute. (The demo's bus times are made up and start over at every refresh, so they don't count down for long.)

If all of that is ticked, the hardware works. Everything after this is only settings.

## 4. Your own board
1. On your phone or PC, make your board at https://bus-board.vwesley.workers.dev and keep **Screen size** on **One panel (64 wide)**.
2. At the end you get a **Display link** like `.../d?id=abcdefghk234567m`. The part after `id=` is the display id (16 letters and digits).
3. Hold the ESP32's **BOOT** button for 3 seconds **while the board is showing times**. The panel shows **RESET**, restarts and goes back to **WIFI SETUP**. (Don't hold BOOT while plugging it in: that puts the chip in flashing mode and the panel stays dark.)
4. Do section 3, steps 3 and 4 again, but paste your display id over `demo`.
   - [ ] Your stops and buses show.
5. Change something small in the board's settings and save.
   - [ ] The panel follows within about a minute. No flashing, no cable.
6. Unplug both power leads, wait ten seconds, plug them in again.
   - [ ] It comes back to your board by itself. You can put it in its frame.

## 5. If something looks wrong
| What you see | What it means | What to do |
|---|---|---|
| Panel stays dark, **BusBoard-Setup** is on your phone's list | The ESP32 runs; the panel gets no power or no signal | Check the 5 V supply, that the wires are on the **IN** connector, then OE, LAT and CLK |
| Panel stays dark after every check | Its chips may be an unsupported kind | Read the chip name on the back and look it up in section 0; tell Claude the name |
| Dark, and no **BusBoard-Setup** either, but it was there in section 1 | A signal wire is stopping the ESP32 from starting (GPIO 12 and GPIO 5 matter at start-up) | Unplug everything, take the G2 wire off GPIO 12, start again. If it now starts, tell Claude: moving G2 to another pin is a small change in the firmware |
| Upload fails with the panel connected | The same start-up pins | Unplug everything, take the wires off GPIO 12, 5 and 15, upload, unplug, put them back |
| Only the top half or bottom half has a colour missing | One colour wire | Top half: R1, G1, B1. Bottom half: R2, G2, B2 |
| Colours swapped (green text, red squares) | Two colour wires swapped | Compare R, G and B with the table |
| Rows doubled, or in the wrong place | One of A, B, C, D | Compare those four with the table |
| Flicker, sparkle, stray dots | Ground or power | Check the GND wire between panel and ESP32, use shorter wires, check the supply is 5 V **4 A** |
| **NO DATA** after CONNECTING | It is on Wi-Fi but got no board | Open the display link on your phone. If that works, check the display id. It tries again by itself: after 10 seconds, then 20, 40 and so on, up to every 5 minutes |
| ![NO DATA screen](screenshots/hardware/no-data.png) after it worked | No new times for two to three minutes | Usually the Wi-Fi or the site. It recovers by itself |
| A red dot in the top right corner | The site itself has old times | Nothing to do on the board |
| **WIFI SETUP** comes back again and again | Wrong Wi-Fi password, or a 5 GHz network | Try again with the 2.4 GHz network. The setup page closes and restarts after 5 minutes |
| Blank at night | Your quiet hours are set to **Switch the screen off** | Change quiet hours in the board's settings |

**The log:** with the ESP32 on USB, PlatformIO > **Monitor** (or `pio device monitor -b 115200`) prints one line per problem. No line means the fetch worked.

| Line | Meaning |
|---|---|
| `Bus Board: demo on bus-board.vwesley.workers.dev` | Started; these are its display id and server |
| `frames: HTTP 404` | The site doesn't know this display id |
| `frames: HTTP -1` (or another minus number) | It couldn't reach the site or check its certificate |
| `frames: refused (…)` or `frames: bad size …` | It got something that isn't a board file and kept the last good one |
| `panel: begin() failed …` | Not enough memory: happens only with a wider panel setting |
