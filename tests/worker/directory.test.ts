import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadDirectory, widen } from "../../src/worker/directory";
import { clearMem } from "../../src/worker/lta";
import { call, makeEnv, mockLta } from "./harness";

beforeEach(clearMem);
afterEach(() => vi.unstubAllGlobals());

const PAGE = 500;
const pageOf = (path: string) => Number(/\$skip=(\d+)/.exec(path)?.[1] ?? 0) / PAGE;
// Worst case: every page is full, so the loader runs to its page cap.
const fullPages = (path: string) => {
  const p = pageOf(path);
  if (path.startsWith("/BusStops")) return { value: Array.from({ length: PAGE }, (_, i) => ({ BusStopCode: String(10000 + p * PAGE + i), RoadName: "Rd", Description: `Stop ${p}-${i}`, Latitude: 1.3, Longitude: 103.8 })) };
  return { value: Array.from({ length: PAGE }, (_, i) => ({ ServiceNo: String((i % 7) + (p < 30 ? 1 : 100)), BusStopCode: String(10000 + ((p * PAGE + i) % 3000)), WD_FirstBus: "0530", WD_LastBus: i % 2 ? "2330" : "0030", SAT_FirstBus: "-", SAT_LastBus: "-", SUN_FirstBus: "0600", SUN_LastBus: "2300" })) };
};

describe("directory loader", () => {
  it("stays under 50 external fetches per invocation and merges A + B", async () => {
    const env = makeEnv();
    const seen = mockLta(fullPages);
    await loadDirectory(env, "0 19 * * 6", Date.now());
    expect(seen.length).toBeLessThan(50);
    const a = seen.length;
    seen.length = 0;
    await loadDirectory(env, "5 19 * * 6", Date.now());
    expect(seen.length).toBeLessThan(50);
    expect(a).toBeGreaterThan(0);

    const hit = (await (await call(env, "/api/stops/10001")).json()) as { services: string[] };
    expect(hit.services.some((s) => Number(s) < 100)).toBe(true); // from A
    expect(hit.services.some((s) => Number(s) >= 100)).toBe(true); // merged from B
    const sj = (await (await call(env, "/api/stops.json")).json()) as { loaded: boolean; stops: unknown[] };
    expect(sj.loaded).toBe(true);
    expect(sj.stops.length).toBe(6000);
    const q = (await (await call(env, "/api/stops?q=10002")).json()) as { stops: { code: string }[] };
    expect(q.stops[0].code).toBe("10002");
  });

  it("skips silently without a key", async () => {
    const seen = mockLta(() => 500);
    await loadDirectory(makeEnv({ LTA_ACCOUNT_KEY: undefined }), "0 19 * * 6", Date.now());
    expect(seen.length).toBe(0);
  });

  it("widen keeps the widest window, including past midnight", () => {
    const a = ["0600", "2200", null, null, null, null];
    const b = ["0530", "0030", "0700", "2300", null, null];
    expect(widen(a, b)).toEqual(["0530", "0030", "0700", "2300", null, null]);
  });
});
