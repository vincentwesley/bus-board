import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dirState, loadDirectory, widen } from "../../src/worker/directory";
import { clearMem } from "../../src/worker/lta";
import { call, makeEnv, mockLta } from "./harness";

beforeEach(clearMem);
afterEach(() => vi.unstubAllGlobals());

const PAGE = 500;
const skip = (path: string) => Number(/\$skip=(\d+)/.exec(path)?.[1] ?? 0) / PAGE;
const route = (i: number, svc: string, stop: string, first: string, last: string) => ({ ServiceNo: svc, BusStopCode: stop, WD_FirstBus: first, WD_LastBus: last, SAT_FirstBus: "-", SAT_LastBus: "-", SUN_FirstBus: "0600", SUN_LastBus: "2300", i });
const filler = (p: number, n: number) => Array.from({ length: n }, (_, i) => route(i, "7", String(20000 + p * PAGE + i), "0600", "2300"));

// Stops: pages 0,1 full, page 2 has 200 rows. Routes: pages 0,1 full, page 2 has 10 rows.
function api(path: string) {
  const p = skip(path);
  if (path.startsWith("/BusStops")) {
    const n = p < 2 ? PAGE : p === 2 ? 200 : 0;
    return { value: Array.from({ length: n }, (_, i) => ({ BusStopCode: String(10000 + p * PAGE + i), RoadName: "Rd", Description: `Stop ${p}-${i}`, Latitude: 1.3, Longitude: 103.8 })) };
  }
  const first = p === 0 ? [route(0, "15", "10001", "0530", "2330")] : p === 1 ? [route(0, "15", "10001", "0600", "0030"), route(1, "99", "10001", "0600", "2300")] : [];
  const n = p < 2 ? PAGE : p === 2 ? 10 : 0;
  return { value: [...first, ...filler(p, n - first.length)] };
}

describe("chunked directory loader", () => {
  it("advances a cursor, merges, finishes, then does nothing for 7 days", async () => {
    const env = makeEnv({ DIR_PAGES_PER_RUN: "2" });
    const seen = mockLta(api);
    const t0 = 1_700_000_000_000;

    await loadDirectory(env, t0);
    expect(seen.length).toBeLessThanOrEqual(3);
    expect(await dirState(env.DB)).toMatchObject({ phase: "stops", page: 2 });
    expect(((await (await call(env, "/api/stops.json")).json()) as { loaded: boolean }).loaded).toBe(false);

    let runs = 1;
    for (; runs < 20 && (await dirState(env.DB))?.phase !== "done"; runs++) {
      seen.length = 0;
      await loadDirectory(env, t0 + runs * 600000);
      expect(seen.length).toBeLessThanOrEqual(3);
    }
    const st = await dirState(env.DB);
    expect(st).toMatchObject({ phase: "done", everDone: true });
    expect(runs).toBeLessThan(10);

    const stop = (await (await call(env, "/api/stops/10001")).json()) as { services: string[] };
    expect(stop.services).toEqual(["15", "99"]); // filler service 7 lives on 2xxxx stops only
    const rt = await env.DB.prepare("SELECT wd_first, wd_last FROM route_times WHERE stop='10001' AND service='15'").first();
    expect(rt).toEqual({ wd_first: "0530", wd_last: "0030" }); // widest of both directions, past midnight wins
    const sj = (await (await call(env, "/api/stops.json")).json()) as { loaded: boolean; stops: unknown[] };
    expect(sj.loaded).toBe(true);
    expect(sj.stops.length).toBe(1200);

    seen.length = 0;
    await loadDirectory(env, st!.doneAt! + 6 * 86400000);
    expect(seen.length).toBe(0);
    await loadDirectory(env, st!.doneAt! + 7 * 86400000 + 1);
    expect(seen.length).toBeGreaterThan(0);
    expect(await dirState(env.DB)).toMatchObject({ phase: "stops", everDone: true });
  });

  it("skips silently without a key", async () => {
    const seen = mockLta(() => 500);
    await loadDirectory(makeEnv({ LTA_ACCOUNT_KEY: undefined }), Date.now());
    expect(seen.length).toBe(0);
  });

  it("widen keeps the widest window, including past midnight", () => {
    expect(widen(["0600", "2200", null, null, null, null], ["0530", "0030", "0700", "2300", null, null])).toEqual(["0530", "0030", "0700", "2300", null, null]);
  });
});
