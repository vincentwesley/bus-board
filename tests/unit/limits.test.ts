import { describe, expect, it } from "vitest";
import { defaultConfig, MAX_SERVICES, placesLeft, servicesLeft, validateConfig } from "../../src/shared/limits";
import type { BoardConfig, Place } from "../../src/shared/types";

const bus = (code: string, services: string[]): Place => ({ kind: "bus", code, services });
const withPlaces = (places: Place[], name = "Morning"): BoardConfig => {
  const c = defaultConfig();
  c.setups[0] = { id: "home", name, places };
  return c;
};
const errs = (c: unknown) => {
  const r = validateConfig(c);
  return r.ok ? [] : r.errors;
};

describe("validateConfig", () => {
  it("accepts the default config", () => {
    expect(validateConfig(defaultConfig()).ok).toBe(true);
  });
  it("accepts 4 places and exactly 10 services; station costs 0 services", () => {
    const c = withPlaces([bus("83139", ["1", "2", "3", "4", "5"]), bus("01012", ["1", "2", "3", "4", "5"]), { kind: "mrt", code: "EW13" }, { kind: "mrt", code: "NS1" }]);
    expect(validateConfig(c).ok).toBe(true);
    expect(servicesLeft(c.setups[0])).toBe(0);
    expect(placesLeft(c.setups[0])).toBe(0);
  });
  it("rejects 11 services with a friendly message", () => {
    const c = withPlaces([bus("83139", ["1", "2", "3", "4", "5", "6"]), bus("01012", ["1", "2", "3", "4", "5"])]);
    expect(errs(c)).toContain(`Morning: 11 services chosen, the limit is ${MAX_SERVICES}`);
  });
  it("rejects 5 places and 6 setups", () => {
    const five = withPlaces(["EW1", "EW2", "EW3", "EW4", "EW5"].map((code) => ({ kind: "mrt", code }) as Place));
    expect(errs(five).join()).toMatch(/5 places chosen, the limit is 4/);
    const c = defaultConfig();
    c.setups = Array.from({ length: 6 }, (_, i) => ({ id: "s" + i, name: "S" + i, places: [] }));
    expect(errs(c).join()).toMatch(/6 setups/);
  });
  it("accepts 5 setups", () => {
    const c = defaultConfig();
    c.setups = Array.from({ length: 5 }, (_, i) => ({ id: "s" + i, name: "S" + i, places: [] }));
    c.defaultSetupId = "s0";
    expect(validateConfig(c).ok).toBe(true);
  });
  it("rejects duplicates and bad codes", () => {
    expect(errs(withPlaces([bus("83139", ["1"]), bus("83139", ["2"])])).join()).toMatch(/added twice/);
    expect(errs(withPlaces([bus("8313", ["1"])])).join()).toMatch(/5 digits/);
    expect(errs(withPlaces([{ kind: "mrt", code: "xx" }])).join()).toMatch(/station code/);
    expect(errs(withPlaces([bus("83139", [])])).join()).toMatch(/at least one/);
  });
  it("rejects unknown keys and wrong types", () => {
    expect(errs({ ...defaultConfig(), extra: 1 }).join()).toMatch(/unknown field "extra"/);
    expect(errs("nope")).toHaveLength(1);
    expect(errs({ ...defaultConfig(), name: 5 })).not.toHaveLength(0);
    expect(errs({ ...defaultConfig(), display: { ...defaultConfig().display, brightness: 5 } }).join()).toMatch(/Brightness/);
    expect(errs(withPlaces([{ ...bus("83139", ["1"]), label: "x".repeat(17) }])).join()).toMatch(/label/);
  });
  it("checks rule references and HH:MM", () => {
    const c = defaultConfig();
    c.rules = [{ setupId: "nope", days: ["wd"], start: "7:00", end: "09:00" }];
    const e = errs(c).join();
    expect(e).toMatch(/setup does not exist/);
    expect(e).toMatch(/start must be HH:MM/);
    c.defaultSetupId = "zzz";
    expect(errs(c).join()).toMatch(/Default setup/);
  });
});
