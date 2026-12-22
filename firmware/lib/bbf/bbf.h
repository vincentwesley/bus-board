// Bus Board firmware: pure logic, no Arduino headers (tested on the host: pio test -e native).
// Decodes the BBF1 frame format (docs/ARCHITECTURE.md, "Frames") and decides what to show when.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include <string.h>

#include "glyphs.h"

namespace bbf {

constexpr size_t kHead = 70;
constexpr uint8_t kFlagDemo = 1, kFlagOff = 2, kFlagStale = 4;
constexpr uint16_t kMaxWidth = 128, kMaxHeight = 64;
// Largest frame file the device accepts. 48 KiB is 15 pages per set at 64x32 or 7 at 128x32, well above what the
// Worker sends (one page per place), and leaves the classic ESP32 heap room for TLS and the panel's DMA buffers.
constexpr size_t kMaxBytes = 48 * 1024;

enum class Err : uint8_t { Ok = 0, Short, Magic, Size, Length, TooBig };

struct Header {
  uint8_t width = 0, height = 0, pages = 0, sets = 0;
  uint16_t pageMs = 0, pollS = 0;
  uint32_t sleepS = 0, serverEpochS = 0;
  uint8_t brightness = 0, flags = 0;
};

inline uint16_t rd16(const uint8_t* p) { return (uint16_t)(p[0] | (p[1] << 8)); }
inline uint32_t rd32(const uint8_t* p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }

inline size_t frameBytes(const Header& h) { return (size_t)h.width * h.height / 2; }
inline size_t expectedLength(const Header& h) { return kHead + (size_t)h.sets * h.pages * frameBytes(h); }

// Reads and checks the header. The file must be exactly as long as the header says (like decodeFrames() in
// src/shared/frames.ts), at most maxBytes, with sane dimensions and at least one set and page.
inline Err parse(const uint8_t* buf, size_t len, Header& h, size_t maxBytes = kMaxBytes) {
  if (!buf || len < kHead) return Err::Short;
  if (memcmp(buf, "BBF1", 4) != 0) return Err::Magic;
  Header t;
  t.width = buf[4]; t.height = buf[5]; t.pages = buf[6]; t.sets = buf[7];
  t.pageMs = rd16(buf + 8); t.pollS = rd16(buf + 10);
  t.sleepS = rd32(buf + 12); t.serverEpochS = rd32(buf + 16);
  t.brightness = buf[20]; t.flags = buf[21];
  if (t.width == 0 || t.height == 0 || t.width > kMaxWidth || t.height > kMaxHeight || (t.width * t.height) % 2 != 0) return Err::Size;
  if (t.pages == 0 || t.sets == 0) return Err::Size;
  if (expectedLength(t) > maxBytes) return Err::TooBig;
  if (len != expectedLength(t)) return Err::Length;
  h = t;
  return Err::Ok;
}

// Palette entry i (0..15) as RGB888.
inline void color(const uint8_t* buf, uint8_t i, uint8_t rgb[3]) {
  const uint8_t* p = buf + 22 + (i & 15) * 3;
  rgb[0] = p[0]; rgb[1] = p[1]; rgb[2] = p[2];
}

// Palette index of pixel (x, y) on page `page` of set `set`. High nibble = left pixel.
inline uint8_t pixel(const uint8_t* buf, const Header& h, uint8_t set, uint8_t page, uint16_t x, uint16_t y) {
  if (set >= h.sets || page >= h.pages || x >= h.width || y >= h.height) return 0;
  const size_t i = (size_t)y * h.width + x;
  const uint8_t b = buf[kHead + ((size_t)set * h.pages + page) * frameBytes(h) + i / 2];
  return (i & 1) ? (b & 15) : (b >> 4);
}

// Which set to show `elapsedMs` after the fetch. Set k is the board at minute k after the server's clock (the header
// shows HH:MM), so sets change on the wall-clock minute, not 60 s after the fetch. -1 = all sets used up: show NO DATA.
inline int setFor(const Header& h, uint32_t elapsedMs) {
  const uint32_t intoMinuteMs = (h.serverEpochS % 60) * 1000u;
  const uint32_t k = (intoMinuteMs + elapsedMs) / 60000u;
  return k < h.sets ? (int)k : -1;
}

// Which page of the set to show: pages step every pageMs (at least 500 ms).
inline uint8_t pageFor(const Header& h, uint32_t elapsedMs) {
  const uint32_t ms = h.pageMs < 500 ? 500 : h.pageMs;
  return (uint8_t)((elapsedMs / ms) % h.pages);
}

// Panel brightness 0..255: the header's (already dimmed for quiet "dim"), 0 when the board is off.
inline uint8_t brightness(const Header& h) { return (h.flags & kFlagOff) ? 0 : h.brightness; }

// Delay before the next fetch. After a success: pollS (clamped 15 s .. 1 h), or sleepS when the server asks the board
// to sleep (clamped to 24 h; no polling meanwhile). After `failures` failed fetches in a row: 10 s doubling to 5 min.
inline uint32_t nextFetchMs(const Header* h, uint8_t failures) {
  if (failures > 0 || !h) {
    uint32_t d = 10000;
    for (uint8_t i = 1; i < failures && d < 300000; ++i) d *= 2;
    return d > 300000 ? 300000 : d;
  }
  if (h->sleepS > 0) return (h->sleepS > 86400 ? 86400u : h->sleepS) * 1000u;
  const uint32_t s = h->pollS < 15 ? 15 : (h->pollS > 3600 ? 3600 : h->pollS);
  return s * 1000u;
}

// A display id is what the Worker issues (16 base32 characters) or "demo". Anything else is refused, so the portal
// field can never put a path, query or another host into the request.
inline bool validDisplayId(const char* id) {
  if (!id) return false;
  const size_t n = strlen(id);
  if (n < 1 || n > 32) return false;
  for (size_t i = 0; i < n; ++i) {
    const char c = id[i];
    if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9'))) return false;
  }
  return true;
}

// A bare host name (no scheme, port, path or user): lower-case letters, digits, dots and hyphens, with a dot.
inline bool validHost(const char* host) {
  if (!host) return false;
  const size_t n = strlen(host);
  if (n < 3 || n > 253 || host[0] == '.' || host[0] == '-' || host[n - 1] == '.' || host[n - 1] == '-') return false;
  bool dot = false;
  for (size_t i = 0; i < n; ++i) {
    const char c = host[i];
    if (c == '.') { if (i > 0 && host[i - 1] == '.') return false; dot = true; continue; }
    if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-')) return false;
  }
  return dot;
}

// "https://<host>/api/d/<id>/frames" into out (size n). False when either part is invalid or it doesn't fit.
inline bool framesUrl(const char* host, const char* id, char* out, size_t n) {
  if (!validHost(host) || !validDisplayId(id) || !out) return false;
  const size_t need = 8 + strlen(host) + 7 + strlen(id) + 7 + 1;
  if (need > n) return false;
  out[0] = 0;
  strcat(out, "https://"); strcat(out, host); strcat(out, "/api/d/"); strcat(out, id); strcat(out, "/frames");
  return true;
}

// --- Status screens drawn on the device (NO DATA, WIFI SETUP), one palette index per pixel ---

// Draws ASCII text with the Spleen 5x8 font at (x, y) into an index buffer w x h. Returns the x after the text.
inline int drawText(uint8_t* px, int w, int h, int x, int y, const char* s, uint8_t c) {
  for (; s && *s; ++s, x += kFontAdvance) {
    const unsigned char ch = (unsigned char)*s;
    if (ch < 0x20 || ch > 0x7e) continue;
    const uint8_t* g = kFont + (ch - 0x20) * kFontH;
    for (int r = 0; r < kFontH; ++r)
      for (int b = 0; b < kFontW; ++b)
        if (g[r] & (0x80 >> b)) {
          const int X = x + b, Y = y + r;
          if (X >= 0 && X < w && Y >= 0 && Y < h) px[Y * w + X] = c;
        }
  }
  return x;
}

inline int textWidth(const char* s) {
  const int n = s ? (int)strlen(s) : 0;
  return n ? n * kFontAdvance - 1 : 0;
}

// Clears the buffer and centres up to two lines of text (line2 may be null).
inline void statusScreen(uint8_t* px, int w, int h, const char* line1, const char* line2, uint8_t c) {
  memset(px, 0, (size_t)w * h);
  const int lines = line2 ? 2 : 1;
  const int top = (h - lines * kFontH - (lines - 1) * 2) / 2;
  drawText(px, w, h, (w - textWidth(line1)) / 2, top, line1, c);
  if (line2) drawText(px, w, h, (w - textWidth(line2)) / 2, top + kFontH + 2, line2, c);
}

}  // namespace bbf
