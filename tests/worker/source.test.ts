// src/worker/source.ts is the one demo-or-LTA switch: these pin which source each DEMO setting picks and that the
// two sources answer the same questions the same way.
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_STOPS } from "../../src/worker/demo-stops";
import { clearMem } from "../../src/worker/lta";
import { sourceFor } from "../../src/worker/source";
import { fixture, KEY, makeEnv, mockLta } from "./harness";

const now = Date.UTC(2024, 7, 14, 4); // Wed 12:00 SGT

afterEach(() => { vi.unstubAllGlobals(); clearMem(); });

describe("sourceFor", () => {
  it("picks demo for DEMO=1/true, or auto without a key; LTA otherwise", () => {
    expect(sourceFor(makeEnv({ DEMO: "1" })).demo).toBe(true);
    expect(sourceFor(makeEnv({ DEMO: "true" })).demo).toBe(true);
    expect(sourceFor(makeEnv({ DEMO: "auto", LTA_ACCOUNT_KEY: undefined })).demo).toBe(true);
    expect(sourceFor(makeEnv({ DEMO: "auto", LTA_ACCOUNT_KEY: KEY })).demo).toBe(false);
    expect(sourceFor(makeEnv({ DEMO: "0", LTA_ACCOUNT_KEY: undefined })).demo).toBe(false);
  });

  it("demo source: arrivals, MRT, stops and lookups without any upstream call", async () => {
    const seen = mockLta(() => 500);
    const src = sourceFor(makeEnv({ DEMO: "1" }));
    const a = await src.arrivals("83139", now);
    expect(a.at).toBe(now);
    expect(a.value.length).toBeGreaterThan(0);
    const fetched: number[] = [];
    expect(await src.mrt("EW13", "EWL", now, fetched)).toEqual({ status: "normal", crowd: "m" });
    expect(fetched).toEqual([]);
    expect(src.fallbackStops()).toBe(DEMO_STOPS);
    expect(await src.lookupStop("83139", now)).toMatchObject({ code: "83139" });
    expect(await src.lookupStop("99999", now)).toBeNull();
    expect(seen).toEqual([]);
  });

  it("LTA source: live arrivals and MRT status with the key in the header only; no stop list to fall back on", async () => {
    const seen = mockLta((path) =>
      path.startsWith("/v3/BusArrival") ? fixture("bus-arrival-83139")
        : path.startsWith("/TrainServiceAlerts") ? fixture("train-alerts-normal")
          : path.startsWith("/PCDRealTime") ? fixture("pcd-realtime-ewl")
            : 404,
    );
    const src = sourceFor(makeEnv());
    expect((await src.arrivals("83139", now)).value.length).toBeGreaterThan(0);
    const fetched: number[] = [];
    const m = await src.mrt("EW13", "EWL", now, fetched);
    expect(m.status).toBe("normal");
    expect(["l", "m", "h", "NA"]).toContain(m.crowd);
    expect(fetched.length).toBe(2);
    expect(src.fallbackStops()).toEqual([]);
    expect(seen.every((s) => s.key === KEY && !s.url.includes(KEY))).toBe(true);
  });

  it("LTA source: upstream failures give unknown MRT status and no stop, never a throw", async () => {
    mockLta(() => 503);
    const src = sourceFor(makeEnv());
    expect(await src.mrt("EW13", "EWL", now, [])).toEqual({ status: "unknown", crowd: "NA" });
    expect(await src.lookupStop("83139", now)).toBeNull();
    await expect(src.arrivals("83139", now)).rejects.toThrow();
  });
});
