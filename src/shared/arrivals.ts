import { sgParts, toMinutes } from "./schedule";
import type { Bus, ServiceArrival, RouteWindow, RouteTimes } from "./types";

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const pick = <T extends string>(v: unknown, ok: readonly T[]): T | "" => (ok.includes(v as T) ? (v as T) : "");

function parseBus(b: unknown): Bus | null {
  if (!isObj(b) || typeof b.EstimatedArrival !== "string" || !b.EstimatedArrival) return null;
  const eta = Date.parse(b.EstimatedArrival);
  if (!Number.isFinite(eta)) return null;
  return {
    eta,
    monitored: b.Monitored === 1 || b.Monitored === "1",
    load: pick(b.Load, ["SEA", "SDA", "LSD"] as const),
    type: pick(b.Type, ["SD", "DD", "BD"] as const),
    wab: b.Feature === "WAB",
  };
}

/** LTA DataMall v3 BusArrival -> services. Never throws. */
export function parseBusArrival(raw: unknown): ServiceArrival[] {
  try {
    if (!isObj(raw) || !Array.isArray(raw.Services)) return [];
    const out: ServiceArrival[] = [];
    for (const s of raw.Services) {
      if (!isObj(s) || typeof s.ServiceNo !== "string" || !s.ServiceNo) continue;
      const next = [s.NextBus, s.NextBus2, s.NextBus3].map(parseBus).filter((b): b is Bus => b !== null).sort((a, b) => a.eta - b.eta);
      out.push({ service: s.ServiceNo, operator: typeof s.Operator === "string" ? s.Operator : "", next });
    }
    return out;
  } catch {
    return [];
  }
}

/** LTA rounding: floor to minutes, under 1 (incl. negative) = "Arr", over 99 = "99+". */
export function minutesText(eta: number, now: number): string {
  const n = Math.floor((eta - now) / 60000);
  return n < 1 ? "Arr" : n > 99 ? "99+" : String(n);
}

const valid = (w: RouteWindow | null | undefined): w is RouteWindow =>
  !!w && /^\d{4}$/.test(w.first) && /^\d{4}$/.test(w.last);
const hm = (s: string) => toMinutes(s.slice(0, 2) + ":" + s.slice(2));
const inside = (w: RouteWindow, m: number) => {
  const f = hm(w.first);
  const l = hm(w.last);
  return f <= l ? m >= f && m <= l : m >= f || m <= l;
};

/** Window for the SGT day; a wrapping window that started yesterday still covers the after-midnight part. */
export function windowFor(times: RouteTimes, now: number): RouteWindow | null {
  const { day, minutes } = sgParts(now);
  const y = times[sgParts(now - 86400000).day];
  if (valid(y) && hm(y.last) < hm(y.first) && minutes <= hm(y.last)) return y;
  const t = times[day];
  return valid(t) ? t : null;
}

/** LTA advisement: show data when present; otherwise "no-est" if in operation or unknown, else "not-operating". */
export function serviceState(next: Bus[], window: RouteWindow | null, now: number): "ok" | "no-est" | "not-operating" {
  if (next.length > 0) return "ok";
  if (!valid(window)) return "no-est";
  return inside(window, sgParts(now).minutes) ? "no-est" : "not-operating";
}

export function attribution(now: number): string {
  const date = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
  return `Contains information from LTA DataMall (Bus Arrival, Bus Stops, Bus Routes, Train Service Alerts, Station Crowd Density) accessed on ${date} SGT from the Land Transport Authority, made available under the terms of the Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence`;
}
