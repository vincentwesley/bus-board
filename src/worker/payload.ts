import { attribution, parseBusArrival, serviceState, windowFor } from "../shared/arrivals";
import { demoArrivalRaw } from "../shared/demo";
import { activeSetup, quietEndsAt, quietMode } from "../shared/schedule";
import { ALERTS_TTL_S, BUS_TTL_S, CROWD_TTL_S, DEFAULT_SERVER_POLL_S, MIN_SERVER_POLL_S } from "../shared/timing";
import type { BoardConfig, Bus, BusPlace, BusRow, DisplayPayload, MrtPlace, PlaceView, RouteTimes, RouteWindow, ServiceArrival } from "../shared/types";
import stationData from "./data/stations.json";
import type { Env } from "./index";
import { cached, rec, recs, str, upstreamJson, type Hit } from "./lta";

const STATIONS = new Map((stationData.stations as { code: string; name: string }[]).map((s) => [s.code, s.name]));

/** MRT station code prefix -> LTA PCDRealTime TrainLine. */
const LINE: Record<string, string> = { EW: "EWL", NS: "NSL", NE: "NEL", CC: "CCL", CE: "CEL", CG: "CGL", DT: "DTL", TE: "TEL", BP: "BPL", SW: "SLRT", SE: "SLRT", STC: "SLRT", PW: "PLRT", PE: "PLRT", PTC: "PLRT" };
const lineOf = (code: string): string => LINE[code.replace(/\d+$/, "")] ?? "";

export const isDemo = (env: Env): boolean => env.DEMO === "1" || env.DEMO === "true" || (env.DEMO === "auto" && !env.LTA_ACCOUNT_KEY);

/** pollMs is the single polling knob (FREE-TIER.md "The knob"): env POLL_SECONDS, default 60 s, floor 10 s. Raise it to cut request volume. */
export function pollMsOf(env: Env): number {
  const s = Number(env.POLL_SECONDS ?? String(DEFAULT_SERVER_POLL_S));
  return (Number.isFinite(s) && s >= MIN_SERVER_POLL_S ? s : DEFAULT_SERVER_POLL_S) * 1000;
}

export const arrivals = (env: Env, stop: string, now: number): Promise<Hit<ServiceArrival[]>> =>
  isDemo(env)
    ? Promise.resolve({ value: parseBusArrival(demoArrivalRaw(stop, now)), at: now })
    : cached(`ba:${stop}`, BUS_TTL_S, now, async () => parseBusArrival(await upstreamJson(env, `/v3/BusArrival?BusStopCode=${stop}`)));

const alerts = (env: Env, now: number) => cached("alerts", ALERTS_TTL_S, now, async () => rec(rec(await upstreamJson(env, "/TrainServiceAlerts")).value));
const crowd = (env: Env, line: string, now: number) =>
  cached(`pcd:${line}`, CROWD_TTL_S, now, async () => recs(rec(await upstreamJson(env, `/PCDRealTime?TrainLine=${line}`)).value));

type RtRow = Record<string, string | null>;
const win = (f: string | null, l: string | null): RouteWindow | null => (f && l ? { first: f, last: l } : null);

type Times = Map<string, Map<string, RouteTimes>>; // stop -> service -> route windows

/** One query for every bus stop in the setup. A missing directory just means windows are unknown. */
async function loadTimes(env: Env, stops: string[]): Promise<Times> {
  const out: Times = new Map();
  if (!stops.length) return out;
  try {
    const { results } = await env.DB.prepare(`SELECT stop, service, wd_first, wd_last, sat_first, sat_last, sun_first, sun_last FROM route_times WHERE stop IN (${stops.map(() => "?").join(",")})`).bind(...stops).all<RtRow>();
    for (const r of results) {
      const m = out.get(r.stop as string) ?? out.set(r.stop as string, new Map()).get(r.stop as string)!;
      m.set(r.service as string, { wd: win(r.wd_first, r.wd_last), sat: win(r.sat_first, r.sat_last), sun: win(r.sun_first, r.sun_last) });
    }
  } catch { /* no directory yet: window unknown */ }
  return out;
}

async function busView(env: Env, p: BusPlace, now: number, seen: number[], timesP: Promise<Times>): Promise<PlaceView> {
  const label = p.label ?? p.code;
  const [arr, all] = await Promise.all([arrivals(env, p.code, now).catch(() => null), timesP]); // arrivals and route windows start together
  if (!arr) return { kind: "bus", code: p.code, label, rows: [], error: "unavailable" };
  seen.push(arr.at);
  const times = all.get(p.code);
  const rows: BusRow[] = p.services.map((service) => {
    const next: Bus[] = (arr.value.find((a) => a.service === service)?.next ?? []).slice(0, 3);
    const t = times?.get(service);
    return { service, state: serviceState(next, t ? windowFor(t, now) : null, now), next };
  });
  rows.sort((a, b) => (a.next[0]?.eta ?? Infinity) - (b.next[0]?.eta ?? Infinity));
  return { kind: "bus", code: p.code, label, rows };
}

async function mrtView(env: Env, p: MrtPlace, now: number, seen: number[]): Promise<PlaceView> {
  const line = lineOf(p.code);
  const label = p.label ?? STATIONS.get(p.code) ?? p.code;
  if (isDemo(env)) return { kind: "mrt", code: p.code, label, lines: [{ line, status: "normal" }], crowd: "m" };
  const alertStatus = async () => {
    let status: "normal" | "disrupted" | "unknown" = "unknown";
    let message: string | undefined;
    try {
      const a = await alerts(env, now);
      seen.push(a.at);
      if (rec(a.value).Status === 2 || rec(a.value).Status === "2") {
        const segs = recs(rec(a.value).AffectedSegments);
        const hit = segs.some((s) => str(s.Line) === line || str(s.Stations).split(",").includes(p.code));
        status = hit ? "disrupted" : "normal";
        const msgs = Array.isArray(rec(a.value).Message) ? (rec(a.value).Message as unknown[]) : [];
        if (hit && msgs.length) message = str(rec(msgs[0]).Content).slice(0, 200) || undefined;
      } else status = "normal";
    } catch { /* unknown */ }
    return { status, message };
  };
  const crowdLevel = async () => {
    let level: "l" | "m" | "h" | "NA" = "NA";
    try {
      const c = await crowd(env, line, now);
      seen.push(c.at);
      const v = str(c.value.find((r) => r.Station === p.code)?.CrowdLevel);
      if (v === "l" || v === "m" || v === "h") level = v;
    } catch { /* NA */ }
    return level;
  };
  const [{ status, message }, level] = await Promise.all([alertStatus(), crowdLevel()]);
  return { kind: "mrt", code: p.code, label, lines: [{ line, status, ...(message ? { message } : {}) }], crowd: level };
}

export async function buildPayload(env: Env, config: BoardConfig, configVersion: number, now: number): Promise<DisplayPayload> {
  const setup = activeSetup(config, now);
  const mode = quietMode(config, now);
  const sleepUntil = mode === "off" ? quietEndsAt(config, now) : null;
  const seen: number[] = [];
  const timesP = mode === "off" ? Promise.resolve(new Map() as Times) : loadTimes(env, [...new Set(setup.places.flatMap((p) => (p.kind === "bus" ? [p.code] : [])))]);
  const places = mode === "off" ? [] : await Promise.all(setup.places.map((p) => (p.kind === "bus" ? busView(env, p, now, seen, timesP) : mrtView(env, p, now, seen))));
  return {
    now,
    fetchedAt: seen.length ? Math.min(...seen) : now,
    pollMs: pollMsOf(env),
    sleepUntil,
    configVersion,
    mode,
    boardName: config.name,
    setupName: setup.name,
    demo: isDemo(env),
    display: config.display,
    places,
    attribution: attribution(now),
  };
}
