import { minutesText } from "./arrivals";
import { glyph } from "./font";
import { sgParts } from "./schedule";
import type { Bus, BusRow, DisplayPayload, PlaceView, Theme } from "./types";

// Palette indices
export const C_BG = 0;
export const C_BRIGHT = 1; // minutes: brightest element
export const C_DIM = 2; // header, "after" times
export const C_ACCENT = 3; // "Arr"
export const C_GREEN = 4;
export const C_AMBER = 5;
export const C_RED = 6; // stale pixel, disruption
export const C_MID = 7; // service numbers, labels

type RGB = [number, number, number];
const BASE: Record<Theme, { primary: RGB; accent: RGB }> = {
  amber: { primary: [255, 176, 0], accent: [255, 244, 190] },
  white: { primary: [255, 255, 255], accent: [90, 210, 255] },
  mint: { primary: [79, 224, 160], accent: [233, 160, 127] },
};
const scale = (c: RGB, f: number): RGB => [Math.round(c[0] * f), Math.round(c[1] * f), Math.round(c[2] * f)];

export function PALETTE(theme: Theme): RGB[] {
  const { primary, accent } = BASE[theme] ?? BASE.amber;
  const p: RGB[] = [[0, 0, 0], primary, scale(primary, 0.5), accent, [0, 200, 80], [255, 176, 0], [255, 48, 48], scale(primary, 0.78)];
  for (let i = 1; i <= 8; i++) p.push(scale(primary, i / 10)); // 8..15 spare ramp
  return p;
}

const textW = (s: string, k: number) => (s ? s.length * 6 * k - k : 0);

function fill(buf: Uint8Array, w: number, h: number, x: number, y: number, bw: number, bh: number, c: number) {
  for (let j = 0; j < bh; j++)
    for (let i = 0; i < bw; i++) {
      const px = x + i;
      const py = y + j;
      if (px >= 0 && px < w && py >= 0 && py < h) buf[py * w + px] = c;
    }
}

function text(buf: Uint8Array, w: number, h: number, x: number, y: number, s: string, c: number, k = 1): number {
  for (let i = 0; i < s.length; i++) {
    const g = glyph(s[i]);
    for (let ry = 0; ry < 8; ry++)
      for (let rx = 0; rx < 5; rx++) if (g[ry] & (0x80 >> rx)) fill(buf, w, h, x + (i * 6 + rx) * k, y + ry * k, k, k, c);
  }
  return x + textW(s, k);
}
const right = (buf: Uint8Array, w: number, h: number, xEnd: number, y: number, s: string, c: number, k = 1) =>
  text(buf, w, h, xEnd - textW(s, k), y, s, c, k);

const LOAD: Record<string, number> = { SEA: C_GREEN, SDA: C_AMBER, LSD: C_RED };
const sorted = (rows: BusRow[]) =>
  rows
    .map((r, i) => [r, i] as const)
    .sort((a, b) => (a[0].next[0]?.eta ?? Infinity) - (b[0].next[0]?.eta ?? Infinity) || a[1] - b[1])
    .map((x) => x[0]);

function nextCell(row: BusRow, b: Bus | undefined, now: number): { s: string; c: number } {
  if (row.state === "not-operating") return { s: "--", c: C_DIM };
  if (!b) return { s: "NA", c: C_DIM };
  const s = minutesText(b.eta, now);
  return { s, c: s === "Arr" ? C_ACCENT : C_BRIGHT };
}

function crowdLetter(p: Extract<PlaceView, { kind: "mrt" }>) {
  return p.crowd === "NA" ? "--" : p.crowd.toUpperCase();
}
const crowdColor = (p: Extract<PlaceView, { kind: "mrt" }>) => ({ l: C_GREEN, m: C_AMBER, h: C_RED, NA: C_DIM })[p.crowd];
const lineText = (l: { line: string; status: string }) => `${l.line} ${l.status === "normal" ? "OK" : l.status === "disrupted" ? "DISR" : "?"}`;
const lineColor = (l: { status: string }) => (l.status === "disrupted" ? C_RED : C_MID);

type Ctx = { w: number; h: number; now: number };

function clockStr(now: number) {
  const m = sgParts(now).minutes;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
}

function header(b: Uint8Array, { w, h, now }: Ctx, label: string, page: number, pages: number) {
  const clock = clockStr(now);
  const cx = w - 1 - textW(clock, 1); // leaves last column free for the stale pixel
  text(b, w, h, cx, 0, clock, C_DIM);
  const max = Math.max(0, Math.floor((cx - 3 + 1) / 6));
  text(b, w, h, 0, 0, label.slice(0, max), C_DIM);
  if (pages > 1) for (let i = 0; i < pages; i++) fill(b, w, h, 2 + i * 4, h - 1, 2, 1, i === page ? C_BRIGHT : C_DIM);
}

function normalRow(b: Uint8Array, ctx: Ctx, row: BusRow, y: number) {
  const { w, h, now } = ctx;
  const first = row.next[0];
  if (first && LOAD[first.load] !== undefined && row.state === "ok") fill(b, w, h, 0, y + 3, 2, 2, LOAD[first.load]);
  text(b, w, h, 3, y, row.service.slice(0, 4), C_MID);
  const n = nextCell(row, first, now);
  right(b, w, h, 43, y, n.s, n.c);
  if (row.state === "ok" && row.next[1]) right(b, w, h, w, y, minutesText(row.next[1].eta, now), C_DIM);
}

function normalPages(p: PlaceView, ctx: Ctx): Uint8Array[] {
  const { w, h } = ctx;
  const per = Math.max(1, Math.floor(h / 8) - 1);
  const mk = () => new Uint8Array(w * h);
  if (p.kind === "mrt") {
    const b = mk();
    header(b, ctx, p.label, 0, 1);
    p.lines.slice(0, per - 1).forEach((l, i) => text(b, w, h, 3, 8 * (i + 1), lineText(l), lineColor(l)));
    const y = 8 * Math.min(per, p.lines.length + 1);
    const x = text(b, w, h, 3, y, "CROWD ", C_MID);
    text(b, w, h, x, y, crowdLetter(p), crowdColor(p));
    return [b];
  }
  if (p.error || p.rows.length === 0) {
    const b = mk();
    header(b, ctx, p.label, 0, 1);
    text(b, w, h, 3, 8, "NO DATA", C_MID);
    return [b];
  }
  const rows = sorted(p.rows);
  const pages: Uint8Array[] = [];
  for (let i = 0; i < rows.length; i += per) {
    const b = mk();
    rows.slice(i, i + per).forEach((r, j) => normalRow(b, ctx, r, 8 * (j + 1)));
    pages.push(b);
  }
  pages.forEach((b, i) => header(b, ctx, p.label, i, pages.length));
  return pages;
}

function largePages(p: PlaceView, ctx: Ctx): Uint8Array[] {
  const { w, h, now } = ctx;
  const per = Math.max(1, Math.floor(h / 16));
  const mk = () => new Uint8Array(w * h);
  const xr = w - 1; // exclusive right edge for 2x text
  if (p.kind === "mrt") {
    const b = mk();
    const l = p.lines[0];
    if (l) text(b, w, h, 3, 4, lineText(l), lineColor(l));
    text(b, w, h, 3, 20, "CROWD", C_MID);
    right(b, w, h, xr, 16, crowdLetter(p), crowdColor(p), 2);
    return [b];
  }
  if (p.error || p.rows.length === 0) {
    const b = mk();
    text(b, w, h, 3, 12, "NO DATA", C_MID);
    return [b];
  }
  const rows = sorted(p.rows);
  const pages: Uint8Array[] = [];
  for (let i = 0; i < rows.length; i += per) {
    const b = mk();
    rows.slice(i, i + per).forEach((r, j) => {
      const y = 16 * j;
      const first = r.next[0];
      if (first && LOAD[first.load] !== undefined && r.state === "ok") fill(b, w, h, 0, y + 7, 2, 2, LOAD[first.load]);
      text(b, w, h, 3, y + 4, r.service.slice(0, 4), C_MID);
      const n = nextCell(r, first, now);
      if (n.s === "Arr") text(b, w, h, xr - 24 + Math.floor((24 - textW("Arr", 1)) / 2), y + 4, "Arr", C_ACCENT);
      else right(b, w, h, xr, y, n.s, n.c, 2);
    });
    pages.push(b);
  }
  return pages;
}

function build(payload: DisplayPayload, now: number, w: number, h: number): Uint8Array[] {
  const ctx: Ctx = { w, h, now };
  const large = payload.display.size === "large";
  const pages = payload.places.flatMap((p) => (large ? largePages(p, ctx) : normalPages(p, ctx)));
  if (pages.length === 0) {
    const b = new Uint8Array(w * h);
    if (!large) header(b, ctx, "", 0, 1);
    text(b, w, h, 3, large ? 12 : 8, "NO STOPS", C_MID);
    pages.push(b);
  }
  return pages;
}

/** Pages of w*h palette indices (1 byte per pixel). 128 wide = two 64-wide pages side by side. */
export function renderPages(payload: DisplayPayload, now: number, width: number, height = 32): Uint8Array[] {
  if (payload.mode === "off") return [new Uint8Array(width * height)];
  let pages: Uint8Array[];
  if (width >= 128) {
    const half = width / 2;
    const sub = build(payload, now, half, height);
    pages = [];
    for (let i = 0; i < sub.length; i += 2) {
      const b = new Uint8Array(width * height);
      for (let y = 0; y < height; y++) {
        b.set(sub[i].subarray(y * half, (y + 1) * half), y * width);
        if (sub[i + 1]) b.set(sub[i + 1].subarray(y * half, (y + 1) * half), y * width + half);
      }
      pages.push(b);
    }
  } else pages = build(payload, now, width, height);
  if (now - payload.fetchedAt > 60000) for (const b of pages) b[width - 1] = C_RED;
  return pages;
}
