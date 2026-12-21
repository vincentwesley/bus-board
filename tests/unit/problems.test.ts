import { describe, expect, it } from "vitest";
import { fieldProblems } from "../../src/app/settings/problems";
import type { BoardConfig } from "../../src/shared/types";

const base = (): BoardConfig => ({
  v: 1, name: "Home", defaultSetupId: "a", override: null, quiet: null,
  setups: [{ id: "a", name: "Morning", places: [{ kind: "bus", code: "83139", services: ["15"] }] }, { id: "b", name: "Evening", places: [{ kind: "mrt", code: "EW13" }] }],
  rules: [{ setupId: "a", days: ["wd"], start: "07:00", end: "09:00" }, { setupId: "b", days: ["sat"], start: "17:00", end: "19:00" }],
  display: { width: 64, size: "normal", theme: "amber", brightness: 100 },
});

describe("fieldProblems", () => {
  it("a valid board has none", () => expect(fieldProblems(base()).size).toBe(0));
  it("names each field that needs fixing, by key", () => {
    const c = base();
    c.name = "  ";
    c.setups[1].name = "";
    c.setups[1].places = [];
    c.rules[1].days = [];
    expect([...fieldProblems(c).keys()]).toEqual(["board", "setup:b", "rule:1"]);
    expect(fieldProblems(c).get("rule:1")).toMatch(/day/);
  });
});
