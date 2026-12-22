import { attribution, serviceState, windowFor } from "../shared/arrivals";
import { activeSetup, quietEndsAt, quietMode } from "../shared/schedule";
import { DEFAULT_SERVER_POLL_S, MIN_SERVER_POLL_S } from "../shared/timing";
import type { BoardConfig, Bus, BusPlace, BusRow, DisplayPayload, MrtPlace, PlaceView, RouteTimes, RouteWindow } from "../shared/types";
import stationData from "./data/stations.json";
import type { Env } from "./index";
import { sourceFor, type Source } from "./source";

const STATIONS = new Map((stationData.stations as { code: string; name: string }[]).map((s) => [s.code, s.name]));

/** MRT station code prefix -> LTA PCDRealTime TrainLine. */
const LINE: Record<string, string> = { EW: "EWL", NS: "NSL", NE: "NEL", CC: "CCL", CE: "CEL", CG: "CGL", DT: "DTL", TE: "TEL", BP: "BPL", SW: "SLRT", SE: "SLRT", STC: "SLRT", PW: "PLRT", PE: "PLRT", PTC: "PLRT" };
const lineOf = (code: string): string => LINE[code.replace(/\d+$/, "")] ?? "";

/** pollMs is the single polling knob (FREE-TIER.md "The knob"): env POLL_SECONDS, default 60 s, floor 10 s. Raise it to cut request volume. */
export function pollMsOf(env: Env): number {
  const s = Number(env.POLL_SECONDS ?? String(DEFAULT_SERVER_POLL_S));
  return (Number.isFinite(s) && s >= MIN_SERVER_POLL_S ? s : DEFAULT_SERVER_POLL_S) * 1000;
}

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

async function busView(src: Source, p: BusPlace, now: number, seen: number[], timesP: Promise<Times>): Promise<PlaceView> {
  const label = p.label ?? p.code;
  const [arr, all] = await Promise.all([src.arrivals(p.code, now).catch(() => null), timesP]); // arrivals and route windows start together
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

async function mrtView(src: Source, p: MrtPlace, now: number, seen: number[]): Promise<PlaceView> {
  const line = lineOf(p.code);
  const label = p.label ?? STATIONS.get(p.code) ?? p.code;
  const { status, message, crowd } = await src.mrt(p.code, line, now, seen);
  return { kind: "mrt", code: p.code, label, lines: [{ line, status, ...(message ? { message } : {}) }], crowd };
}

export async function buildPayload(env: Env, config: BoardConfig, configVersion: number, now: number): Promise<DisplayPayload> {
  const src = sourceFor(env);
  const setup = activeSetup(config, now);
  const mode = quietMode(config, now);
  const sleepUntil = mode === "off" ? quietEndsAt(config, now) : null;
  const seen: number[] = [];
  const timesP = mode === "off" ? Promise.resolve(new Map() as Times) : loadTimes(env, [...new Set(setup.places.flatMap((p) => (p.kind === "bus" ? [p.code] : [])))]);
  const places = mode === "off" ? [] : await Promise.all(setup.places.map((p) => (p.kind === "bus" ? busView(src, p, now, seen, timesP) : mrtView(src, p, now, seen))));
  return {
    now,
    fetchedAt: seen.length ? Math.min(...seen) : now,
    pollMs: pollMsOf(env),
    sleepUntil,
    configVersion,
    mode,
    boardName: config.name,
    setupName: setup.name,
    demo: src.demo,
    display: config.display,
    places,
    attribution: attribution(now),
  };
}
