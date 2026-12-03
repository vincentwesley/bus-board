import { describe, expect, it } from "vitest";
import { defaultConfig } from "../../src/shared/limits";
import { activeSetup, quietEndsAt, quietMode, sgParts } from "../../src/shared/schedule";
import type { BoardConfig } from "../../src/shared/types";
import { sgt } from "./helpers";

function cfg(): BoardConfig {
  const c = defaultConfig();
  c.setups = [
    { id: "home", name: "Home", places: [] },
    { id: "work", name: "Work", places: [] },
    { id: "night", name: "Night", places: [] },
  ];
  c.rules = [
    { setupId: "work", days: ["wd"], start: "07:00", end: "09:30" },
    { setupId: "night", days: ["sat"], start: "22:00", end: "02:00" },
  ];
  return c;
}

describe("sgParts", () => {
  it("uses +8h", () => {
    expect(sgParts(Date.UTC(2024, 7, 14, 16, 30))).toMatchObject({ day: "wd", minutes: 30, dow: 4 }); // Thu 00:30 SGT
    expect(sgParts(sgt(2024, 8, 18, 23, 59))).toMatchObject({ day: "sun", minutes: 1439 });
  });
});

describe("activeSetup", () => {
  it("weekday morning rule, default otherwise", () => {
    expect(activeSetup(cfg(), sgt(2024, 8, 14, 8)).id).toBe("work");
    expect(activeSetup(cfg(), sgt(2024, 8, 14, 9, 30)).id).toBe("home");
    expect(activeSetup(cfg(), sgt(2024, 8, 17, 8)).id).toBe("home"); // Sat
  });
  it("rule wraps midnight using the starting day", () => {
    expect(activeSetup(cfg(), sgt(2024, 8, 17, 23)).id).toBe("night"); // Sat 23:00
    expect(activeSetup(cfg(), sgt(2024, 8, 18, 1)).id).toBe("night"); // Sun 01:00, started Sat
    expect(activeSetup(cfg(), sgt(2024, 8, 17, 1)).id).toBe("home"); // Sat 01:00, started Fri
  });
  it("override until expiry", () => {
    const c = cfg();
    const now = sgt(2024, 8, 14, 8);
    c.override = { setupId: "night", until: now + 1000 };
    expect(activeSetup(c, now).id).toBe("night");
    expect(activeSetup(c, now + 1000).id).toBe("work");
  });
});

describe("quiet", () => {
  it("dim/off and end time across midnight", () => {
    const c = cfg();
    c.quiet = { start: "23:00", end: "06:00", mode: "dim" };
    expect(quietMode(c, sgt(2024, 8, 14, 12))).toBe("on");
    expect(quietEndsAt(c, sgt(2024, 8, 14, 12))).toBeNull();
    expect(quietMode(c, sgt(2024, 8, 14, 23, 30))).toBe("dim");
    expect(quietEndsAt(c, sgt(2024, 8, 14, 23, 30))).toBe(sgt(2024, 8, 15, 6));
    expect(quietEndsAt(c, sgt(2024, 8, 15, 2))).toBe(sgt(2024, 8, 15, 6));
    c.quiet.mode = "off";
    expect(quietMode(c, sgt(2024, 8, 15, 2))).toBe("off");
  });
  it("no quiet config", () => {
    expect(quietMode(cfg(), 0)).toBe("on");
  });
});
