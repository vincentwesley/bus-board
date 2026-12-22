// Bus Board firmware settings. Override any of them with -D build flags in platformio.ini.
#pragma once

#ifndef DEVICE_NAME
#define DEVICE_NAME "BusBoard"              // Wi-Fi setup network name ("BusBoard-Setup") and mDNS-free hostname
#endif
#ifndef DEFAULT_HOST
#define DEFAULT_HOST "bus-board.vwesley.workers.dev"  // the Worker; change in the setup portal for a custom domain
#endif
#ifndef DEFAULT_DISPLAY_ID
#define DEFAULT_DISPLAY_ID "demo"           // the built-in demo board: works with no LTA key and no board yet
#endif
#ifndef PANEL_WIDTH
#define PANEL_WIDTH 64                      // 64 = one P5 64x32 panel, 128 = two chained
#endif
#ifndef PANEL_HEIGHT
#define PANEL_HEIGHT 32
#endif
#ifndef BOOT_PIN
#define BOOT_PIN 0                          // the devkit's BOOT button
#endif
#ifndef PORTAL_PASSWORD
#define PORTAL_PASSWORD ""                  // empty = open setup network (it only exists during setup)
#endif

#define RESET_HOLD_MS 3000                  // hold BOOT this long to forget Wi-Fi and the display id
#define PORTAL_TIMEOUT_S 300                // setup portal gives up and restarts after this
#define HTTP_TIMEOUT_MS 8000                // connect + read timeout for one frames request
#define NTP_WAIT_MS 10000                   // wait this long for the clock before the first HTTPS request
