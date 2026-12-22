// Bus Board firmware: fetches /api/d/<displayId>/frames (BBF1, docs/ARCHITECTURE.md) over HTTPS and shows it on a
// HUB75 LED panel. All decisions (which set and page, brightness, poll and sleep timing, backoff) live in lib/bbf,
// which is tested on the host; this file only wires Wi-Fi, the clock, HTTPS and the panel together.
#include <Arduino.h>
#include <ESP32-HUB75-MatrixPanel-I2S-DMA.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WiFiManager.h>
#include <time.h>

#include "bbf.h"
#include "config.h"
#include "roots.h"

namespace {

// Status screens use the amber theme's palette (render.ts PALETTE("amber")): black and a dim amber.
const uint8_t kStatusRgb[3] = {128, 88, 0};

MatrixPanel_I2S_DMA* panel = nullptr;
Preferences prefs;

char displayId[33] = DEFAULT_DISPLAY_ID;
char host[64] = DEFAULT_HOST;

uint8_t* frames = nullptr;      // the last good BBF1 file
size_t framesLen = 0;
bbf::Header header;
uint32_t fetchedAtMs = 0;       // millis() when `frames` arrived
uint32_t nextFetchAtMs = 0;
uint8_t failures = 0;
int shownSet = -2, shownPage = -1;  // what is on the panel now (-2 = nothing yet)
uint8_t shownBrightness = 255;
uint32_t bootHeldSinceMs = 0;

void setBrightness(uint8_t b) {
  if (b != shownBrightness) { panel->setBrightness8(b); shownBrightness = b; }
}

// Draws a device-made screen (NO DATA, WIFI SETUP) from an index buffer.
void showStatus(const char* line1, const char* line2) {
  static uint8_t px[PANEL_WIDTH * PANEL_HEIGHT];
  bbf::statusScreen(px, PANEL_WIDTH, PANEL_HEIGHT, line1, line2, 1);
  for (int y = 0; y < PANEL_HEIGHT; ++y)
    for (int x = 0; x < PANEL_WIDTH; ++x) {
      const bool on = px[y * PANEL_WIDTH + x] != 0;
      panel->drawPixelRGB888(x, y, on ? kStatusRgb[0] : 0, on ? kStatusRgb[1] : 0, on ? kStatusRgb[2] : 0);
    }
  panel->flipDMABuffer();
  setBrightness(96);
}

void showPage(uint8_t set, uint8_t page) {
  uint8_t pal[16][3];
  for (uint8_t i = 0; i < 16; ++i) bbf::color(frames, i, pal[i]);
  for (uint16_t y = 0; y < PANEL_HEIGHT; ++y)
    for (uint16_t x = 0; x < PANEL_WIDTH; ++x) {
      const uint8_t* c = pal[bbf::pixel(frames, header, set, page, x, y)];  // outside the frame reads as black
      panel->drawPixelRGB888(x, y, c[0], c[1], c[2]);
    }
  panel->flipDMABuffer();
  setBrightness(bbf::brightness(header));
}

void loadSettings() {
  prefs.begin("busboard", true);
  String id = prefs.getString("id", DEFAULT_DISPLAY_ID);
  String h = prefs.getString("host", DEFAULT_HOST);
  prefs.end();
  if (bbf::validDisplayId(id.c_str())) strlcpy(displayId, id.c_str(), sizeof displayId);
  if (bbf::validHost(h.c_str())) strlcpy(host, h.c_str(), sizeof host);
}

void saveSettings(const char* id, const char* h) {
  prefs.begin("busboard", false);
  if (bbf::validDisplayId(id)) { prefs.putString("id", id); strlcpy(displayId, id, sizeof displayId); }
  if (bbf::validHost(h)) { prefs.putString("host", h); strlcpy(host, h, sizeof host); }
  prefs.end();
}

void forgetEverything() {
  WiFiManager wm;
  wm.resetSettings();
  prefs.begin("busboard", false);
  prefs.clear();
  prefs.end();
  ESP.restart();
}

// Saved Wi-Fi, or a setup network "BusBoard-Setup" with a portal that also asks for the display id and host.
void connectWifi() {
  WiFiManager wm;
  WiFiManagerParameter idField("id", "Display id (from your board's settings page)", displayId, 32);
  WiFiManagerParameter hostField("host", "Server (leave as is unless you use your own domain)", host, 63);
  wm.addParameter(&idField);
  wm.addParameter(&hostField);
  wm.setSaveParamsCallback([&]() { saveSettings(idField.getValue(), hostField.getValue()); });
  wm.setConfigPortalTimeout(PORTAL_TIMEOUT_S);
  wm.setAPCallback([](WiFiManager*) { showStatus("WIFI SETUP", "BusBoard"); });
  const char* pass = strlen(PORTAL_PASSWORD) ? PORTAL_PASSWORD : nullptr;
  if (!wm.autoConnect(DEVICE_NAME "-Setup", pass)) ESP.restart();  // portal timed out: try again from the start
  WiFi.setAutoReconnect(true);
}

// HTTPS certificate checks need the real date, so set the clock first (SNTP, UTC; the frames carry SGT already).
void syncClock() {
  configTime(0, 0, "time.cloudflare.com", "pool.ntp.org");
  const uint32_t start = millis();
  while (time(nullptr) < 1700000000 && millis() - start < NTP_WAIT_MS) delay(200);
}

// One GET of the frames file. Keeps the old frames unless the new file arrives whole and passes bbf::parse.
bool fetchFrames() {
  char url[128];
  if (!bbf::framesUrl(host, displayId, url, sizeof url)) return false;
  WiFiClientSecure client;
  client.setCACert(BUS_BOARD_ROOT_CAS);
  HTTPClient http;
  http.setConnectTimeout(HTTP_TIMEOUT_MS);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.setUserAgent("BusBoard/1 (+https://github.com/vincentwesley/bus-board)");
  if (!http.begin(client, url)) return false;
  const int code = http.GET();
  if (code != HTTP_CODE_OK) { Serial.printf("frames: HTTP %d\n", code); http.end(); return false; }
  const int size = http.getSize();  // the Worker sends Content-Length; anything else is refused
  if (size < (int)bbf::kHead || size > (int)bbf::kMaxBytes) { Serial.printf("frames: bad size %d\n", size); http.end(); return false; }
  uint8_t* buf = (uint8_t*)malloc(size);
  if (!buf) { http.end(); return false; }
  WiFiClient* stream = http.getStreamPtr();
  size_t got = 0;
  const uint32_t start = millis();
  while (got < (size_t)size && http.connected() && millis() - start < HTTP_TIMEOUT_MS) {
    const size_t n = stream->readBytes(buf + got, size - got);
    if (n == 0) delay(5);
    got += n;
  }
  http.end();
  bbf::Header h;
  const bbf::Err err = got == (size_t)size ? bbf::parse(buf, got, h) : bbf::Err::Length;
  if (err != bbf::Err::Ok) { Serial.printf("frames: refused (%u)\n", (unsigned)err); free(buf); return false; }
  free(frames);
  frames = buf;
  framesLen = got;
  header = h;
  fetchedAtMs = millis();
  shownSet = -2;  // redraw
  return true;
}

void checkBootButton() {
  if (digitalRead(BOOT_PIN) == LOW) {
    if (!bootHeldSinceMs) bootHeldSinceMs = millis();
    else if (millis() - bootHeldSinceMs > RESET_HOLD_MS) { showStatus("RESET", nullptr); delay(500); forgetEverything(); }
  } else {
    bootHeldSinceMs = 0;
  }
}

}  // namespace

void setup() {
  Serial.begin(115200);
  pinMode(BOOT_PIN, INPUT_PULLUP);
  HUB75_I2S_CFG cfg(64, PANEL_HEIGHT, PANEL_WIDTH / 64);  // the library's default pin map (docs/HARDWARE.md)
  cfg.double_buff = true;                                  // draw off screen, then flip: no tearing between pages
  panel = new MatrixPanel_I2S_DMA(cfg);
  if (!panel->begin()) {  // DMA buffers didn't fit: nothing can be shown, so say so on the serial port
    Serial.println("panel: begin() failed (not enough memory for this PANEL_WIDTH?)");
    for (;;) delay(1000);
  }
  panel->setBrightness8(96);
  panel->clearScreen();
  showStatus("BUS BOARD", "starting");
  loadSettings();
  connectWifi();
  showStatus("CONNECTING", nullptr);
  syncClock();
  Serial.printf("Bus Board: %s on %s\n", displayId, host);
}

void loop() {
  checkBootButton();
  const uint32_t now = millis();
  if ((int32_t)(now - nextFetchAtMs) >= 0) {
    const bool ok = WiFi.status() == WL_CONNECTED && fetchFrames();
    failures = ok ? 0 : (failures < 255 ? failures + 1 : 255);
    nextFetchAtMs = millis() + bbf::nextFetchMs(frames ? &header : nullptr, failures);
  }
  if (!frames) {
    if (shownSet != -1) { showStatus("NO DATA", nullptr); shownSet = -1; }
    delay(50);
    return;
  }
  const uint32_t elapsed = millis() - fetchedAtMs;
  const int set = bbf::setFor(header, elapsed);
  if (header.flags & bbf::kFlagOff) {  // quiet "off": blank panel until the next fetch (the server sends sleepS too)
    if (shownSet != -3) { panel->clearScreen(); panel->flipDMABuffer(); setBrightness(0); shownSet = -3; }
  } else if (set < 0) {  // every set used up without a new fetch: keep retrying, say so
    if (shownSet != -1) { showStatus("NO DATA", nullptr); shownSet = -1; }
  } else {
    const uint8_t page = bbf::pageFor(header, elapsed);
    if (set != shownSet || page != shownPage) { showPage((uint8_t)set, page); shownSet = set; shownPage = page; }
  }
  delay(20);
}
