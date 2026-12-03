import { describe, expect, it } from "vitest";
import { minutesText, parseBusArrival, serviceState, windowFor } from "../../src/shared/arrivals";
import type { Bus, RouteTimes } from "../../src/shared/types";
import sample from "../fixtures/lta/bus-arrival-83139.json";
import empty from "../fixtures/lta/bus-arrival-empty.json";
import last from "../fixtures/lta/bus-arrival-lastbus.json";
import { sgt } from "./helpers";

const bus = (eta: number): Bus => ({ eta, monitored: true, load: "SEA", type: "SD", wab: true });

describe("parseBusArrival", () => {
  it("parses the LTA sample", () => {
    const s = parseBusArrival(sample);
    expect(s.map((x) => x.service)).toEqual(["15", "150", "155"]);
    expect(s[0].next).toHaveLength(3);
    expect(s[0].next[0]).toMatchObject({ eta: sgt(2024, 8, 14, 16, 41, 48), monitored: true, load: "SEA", type: "SD", wab: true });
    expect(s[1].next).toHaveLength(2); // blank NextBus3 dropped
    expect(s[1].next[0].monitored).toBe(false);
  });
  it("handles empty and last-bus", () => {
    expect(parseBusArrival(empty)).toEqual([]);
    const s = parseBusArrival(last);
    expect(s[0].next).toHaveLength(1);
  });
  it("never throws on garbage", () => {
    for (const g of [null, undefined, 5, "x", [], {}, { Services: 3 }, { Services: [null, 1, { ServiceNo: 7 }, { ServiceNo: "9", NextBus: "bad" }] }]) {
      expect(() => parseBusArrival(g)).not.toThrow();
    }
    expect(parseBusArrival({ Services: [{ ServiceNo: "9", NextBus: { EstimatedArrival: "nope" } }] })[0].next).toEqual([]);
  });
});

describe("minutesText", () => {
  const now = sgt(2024, 8, 14, 12);
  const t = (s: number) => minutesText(now + s * 1000, now);
  it("floors per LTA", () => {
    expect(t(59)).toBe("Arr");
    expect(t(119)).toBe("1");
    expect(t(229)).toBe("3");
    expect(t(-30)).toBe("Arr");
    expect(t(0)).toBe("Arr");
    expect(t(99 * 60 + 59)).toBe("99");
    expect(t(100 * 60)).toBe("99+");
  });
});

describe("serviceState", () => {
  const now = (h: number, m: number) => sgt(2024, 8, 14, h, m);
  it("data present is ok", () => {
    expect(serviceState([bus(1)], { first: "0600", last: "0700" }, now(23, 0))).toBe("ok");
  });
  it("in / out of window", () => {
    const w = { first: "0530", last: "2330" };
    expect(serviceState([], w, now(12, 0))).toBe("no-est");
    expect(serviceState([], w, now(3, 0))).toBe("not-operating");
  });
  it("wraps midnight", () => {
    const w = { first: "0530", last: "0030" };
    expect(serviceState([], w, now(0, 15))).toBe("no-est");
    expect(serviceState([], w, now(0, 45))).toBe("not-operating");
    expect(serviceState([], w, now(23, 0))).toBe("no-est");
  });
  it("unknown window", () => {
    expect(serviceState([], null, now(3, 0))).toBe("no-est");
    expect(serviceState([], { first: "-", last: "-" }, now(3, 0))).toBe("no-est");
  });
});

describe("windowFor", () => {
  const times: RouteTimes = {
    wd: { first: "0500", last: "0030" },
    sat: { first: "0530", last: "-" },
    sun: { first: "0600", last: "2300" },
  };
  it("picks by SGT day", () => {
    expect(windowFor(times, sgt(2024, 8, 14, 12))).toBe(times.wd); // Wed
    expect(windowFor(times, sgt(2024, 8, 18, 12))).toBe(times.sun);
  });
  it("sat with unknown last is unknown", () => {
    expect(windowFor(times, sgt(2024, 8, 17, 12))).toBeNull();
  });
  it("after-midnight part uses yesterday's day type", () => {
    // Sat 00:15 -> Friday's (wd) wrap window still applies
    expect(windowFor(times, sgt(2024, 8, 17, 0, 15))).toBe(times.wd);
    // Sun 00:15 -> Saturday window is unknown -> today's (sun)
    expect(windowFor(times, sgt(2024, 8, 18, 0, 15))).toBe(times.sun);
  });
});
