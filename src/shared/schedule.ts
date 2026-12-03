import type { BoardConfig, Day, Setup } from "./types";

export const MIN = 60000;
export const DAY = 86400000;
export const SGT = 8 * 3600000; // fixed +8h, no DST

/** Singapore wall clock "HH:MM" / date "YYYY-MM-DD" for epoch ms. */
export const sgClock = (ms: number): string => new Date(ms + SGT).toISOString().slice(11, 16);
export const sgDate = (ms: number): string => new Date(ms + SGT).toISOString().slice(0, 10);

// ponytail: public holidays are treated as their weekday (no holiday calendar); add a date list if needed.
export function sgParts(now: number): { day: Day; minutes: number; dow: number } {
  const d = new Date(now + SGT);
  const dow = d.getUTCDay();
  return { day: dow === 0 ? "sun" : dow === 6 ? "sat" : "wd", minutes: d.getUTCHours() * 60 + d.getUTCMinutes(), dow };
}

export const toMinutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** True when `now` is inside start..end (end exclusive, may wrap midnight). days = day the window STARTS on; null = any. start == end is empty. */
function inWindow(now: number, start: string, end: string, days: Day[] | null): boolean {
  const s = toMinutes(start);
  const e = toMinutes(end);
  const { day, minutes } = sgParts(now);
  const ok = (dd: Day) => !days || days.includes(dd);
  if (s < e) return ok(day) && minutes >= s && minutes < e;
  if (s > e) return (minutes >= s && ok(day)) || (minutes < e && ok(sgParts(now - DAY).day));
  return false;
}

export function activeSetup(c: BoardConfig, now: number): Setup {
  const byId = (id: string) => c.setups.find((s) => s.id === id);
  if (c.override && c.override.until > now) {
    const s = byId(c.override.setupId);
    if (s) return s;
  }
  for (const r of c.rules) if (inWindow(now, r.start, r.end, r.days)) {
    const s = byId(r.setupId);
    if (s) return s;
  }
  return byId(c.defaultSetupId) ?? c.setups[0];
}

export function quietMode(c: BoardConfig, now: number): "on" | "dim" | "off" {
  const q = c.quiet;
  return q && inWindow(now, q.start, q.end, null) ? q.mode : "on";
}

/** Epoch ms when the current quiet window ends, or null when not in quiet hours. */
export function quietEndsAt(c: BoardConfig, now: number): number | null {
  const q = c.quiet;
  if (!q || !inWindow(now, q.start, q.end, null)) return null;
  const dayStart = Math.floor((now + SGT) / DAY) * DAY - SGT;
  const end = dayStart + toMinutes(q.end) * MIN;
  return end > now ? end : end + DAY;
}
