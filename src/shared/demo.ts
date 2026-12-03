import { attribution } from "./arrivals";
import { SGT } from "./schedule";
import { DEFAULT_POLL_MS } from "./timing";
import type { Bus, BusRow, DisplayPayload } from "./types";

// DEMO DATA ONLY: stop codes and services are real public identifiers, the arrival times are made up.
// [service, ETA offsets in seconds from now]; services with no offsets are "not operating" (omitted, like LTA).
const DEMO_STOPS: Record<string, [string, number[]][]> = {
  "83139": [["15", [200, 480, 1300]], ["150", [30, 1230]], ["155", [380]]],
  "01012": [["12", [130, 540, 980]], ["33", []], ["961", [660, 1500]]],
};

const iso = (ms: number) => new Date(ms + SGT).toISOString().slice(0, 19) + "+08:00";
const blankBus = { OriginCode: "", DestinationCode: "", EstimatedArrival: "", Monitored: 0, Latitude: "", Longitude: "", VisitNumber: "", Load: "", Feature: "", Type: "" };

/** LTA v3 BusArrival-shaped JSON for a demo stop (unknown stop -> no services). */
export function demoArrivalRaw(stop: string, now: number): unknown {
  const services = (DEMO_STOPS[stop] ?? [])
    .filter(([, o]) => o.length)
    .map(([svc, offs]) => {
      const bus = (s: number | undefined, i: number) =>
        s === undefined ? blankBus : { ...blankBus, OriginCode: "77009", DestinationCode: "77009", EstimatedArrival: iso(now + s * 1000), Monitored: 1, Load: ["SEA", "SDA", "LSD"][i % 3], Feature: "WAB", Type: "SD" };
      return { ServiceNo: svc, Operator: "DEMO", NextBus: bus(offs[0], 0), NextBus2: bus(offs[1], 1), NextBus3: bus(offs[2], 2) };
    });
  return { "odata.metadata": "demo", BusStopCode: stop, Services: services };
}

export function demoPayload(now: number): DisplayPayload {
  const rows = (stop: string): BusRow[] =>
    DEMO_STOPS[stop].map(([service, offs]) => ({
      service,
      state: offs.length ? "ok" : "not-operating",
      next: offs.map((s, i): Bus => ({ eta: now + s * 1000, monitored: true, load: (["SEA", "SDA", "LSD"] as const)[i % 3], type: "SD", wab: true })),
    }));
  return {
    now,
    fetchedAt: now - 5000,
    pollMs: DEFAULT_POLL_MS,
    sleepUntil: null,
    configVersion: 1,
    mode: "on",
    boardName: "Demo",
    setupName: "Demo",
    demo: true,
    display: { width: 64, size: "normal", theme: "amber", brightness: 100 },
    places: [
      { kind: "bus", code: "83139", label: "Demo home", rows: rows("83139") },
      { kind: "bus", code: "01012", label: "Demo work", rows: rows("01012") },
      { kind: "mrt", code: "EW13", label: "City Hall", lines: [{ line: "EWL", status: "normal" }], crowd: "m" },
    ],
    attribution: attribution(now),
  };
}
