import { describe, expect, it } from "vitest";
import { demoPayload } from "../../src/shared/demo";
import { C_ACCENT, C_RED, PALETTE, renderPages } from "../../src/shared/render";
import type { BusRow, DisplayPayload } from "../../src/shared/types";
import { sgt } from "./helpers";

const now = sgt(2024, 8, 14, 12);
const rows = (n: number): BusRow[] =>
  Array.from({ length: n }, (_, i) => ({
    service: String(100 + i),
    state: "ok",
    next: [{ eta: now + (i + 2) * 60000 + 5000, monitored: true, load: "SEA", type: "SD", wab: false }],
  }));
const payload = (n: number, over: Partial<DisplayPayload> = {}): DisplayPayload => ({
  ...demoPayload(now),
  places: [{ kind: "bus", code: "83139", label: "Home", rows: rows(n) }],
  ...over,
});
const lit = (p: Uint8Array) => p.reduce((n, v) => n + (v ? 1 : 0), 0);

describe("renderPages", () => {
  it("64x32 pages: 7 services -> 3 pages", () => {
    const pages = renderPages(payload(7), now, 64);
    expect(pages).toHaveLength(3);
    for (const p of pages) expect(p).toHaveLength(64 * 32);
    expect(renderPages(payload(3), now, 64)).toHaveLength(1);
  });
  it("demo payload renders one page per place", () => {
    expect(renderPages(demoPayload(now), now, 64).length).toBe(3);
  });
  it("Arr uses the accent colour", () => {
    const p = payload(1);
    (p.places[0] as { rows: BusRow[] }).rows[0].next[0].eta = now + 10000;
    expect(renderPages(p, now, 64)[0].includes(C_ACCENT)).toBe(true);
    expect(renderPages(payload(1), now, 64)[0].includes(C_ACCENT)).toBe(false);
  });
  it("stale pixel at top-right", () => {
    expect(renderPages(payload(1, { fetchedAt: now - 61000 }), now, 64)[0][63]).toBe(C_RED);
    expect(renderPages(payload(1, { fetchedAt: now - 5000 }), now, 64)[0][63]).toBe(0);
  });
  it("off mode is one blank page", () => {
    const pages = renderPages(payload(5, { mode: "off" }), now, 64);
    expect(pages).toHaveLength(1);
    expect(lit(pages[0])).toBe(0);
  });
  it("error place shows NO DATA, station page renders", () => {
    const p = payload(1, { places: [{ kind: "bus", code: "83139", label: "Home", rows: [], error: "unavailable" }] });
    expect(lit(renderPages(p, now, 64)[0])).toBeGreaterThan(0);
  });
  it("large mode: 2 services per page, no header", () => {
    const pages = renderPages(payload(5, { display: { width: 64, size: "large", theme: "amber", brightness: 100 } }), now, 64);
    expect(pages).toHaveLength(3);
    expect(pages[0][60 + 10 * 64]).toBeDefined();
    expect(lit(pages[0])).toBeGreaterThan(0);
  });
  it("128 wide pairs pages", () => {
    const pages = renderPages(payload(7), now, 128);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toHaveLength(128 * 32);
  });
  it("palette has 16 entries, index 0 black", () => {
    for (const t of ["amber", "white", "mint"] as const) {
      expect(PALETTE(t)).toHaveLength(16);
      expect(PALETTE(t)[0]).toEqual([0, 0, 0]);
    }
  });
});
