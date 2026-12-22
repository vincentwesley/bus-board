// Problems the settings editor can show beside the field they belong to (after a save attempt), on top of the
// summary above Save. Pure, so it is unit-tested (tests/unit/problems.test.ts). Keys: "board", "setup:<id>",
// "rule:<index in cfg.rules>". A setup with no stops, or a stop with no bus, already says so in its own card.
import type { BoardConfig } from "../../shared/types";

export function fieldProblems(cfg: BoardConfig): Map<string, string> {
  const out = new Map<string, string>();
  if (!cfg.name.trim()) out.set("board", "Give the board a name, like Home.");
  for (const s of cfg.setups) {
    if (!s.name.trim()) out.set(`setup:${s.id}`, "Give this setup a name, like Morning.");
  }
  cfg.rules.forEach((r, i) => {
    if (!r.days.length) out.set(`rule:${i}`, "Pick at least one day for this time.");
  });
  return out;
}
