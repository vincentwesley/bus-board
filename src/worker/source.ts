// The one place that decides between demo data and LTA DataMall (DEMO = "auto" | "1" | "0", see wrangler.jsonc).
// Everything else asks `sourceFor(env)` and calls the same methods either way, so demo mode can't drift between
// call sites. Neither source ever puts the LTA key in a response, log or cache key.
import { parseBusArrival } from "../shared/arrivals";
import { demoArrivalRaw } from "../shared/demo";
import { ALERTS_TTL_S, BUS_TTL_S, CROWD_TTL_S, STOP_INFO_TTL_S, STOP_SERVICES_TTL_S } from "../shared/timing";
import type { ServiceArrival } from "../shared/types";
import { DEMO_STOPS, type StopHit } from "./demo-stops";
import type { Env } from "./index";
import { cached, num, rec, recs, str, upstreamJson, type Hit } from "./lta";

export type MrtStatus = { status: "normal" | "disrupted" | "unknown"; message?: string; crowd: "l" | "m" | "h" | "NA" };

export interface Source {
  /** True for the demo source: payloads say so and the site shows its demo banner. */
  readonly demo: boolean;
  /** Next buses at a stop, with when the data was fetched upstream. */
  arrivals(stop: string, now: number): Promise<Hit<ServiceArrival[]>>;
  /** One MRT station's line status and crowd level. Pushes each upstream fetch time into `seen`. Never throws. */
  mrt(code: string, line: string, now: number, seen: number[]): Promise<MrtStatus>;
  /** Stops to offer while the D1 directory has none: the demo list, or nothing. */
  fallbackStops(): readonly StopHit[];
  /** A stop code the directory doesn't know yet: the demo list, or a live LTA lookup. Never throws. */
  lookupStop(code: string, now: number): Promise<StopHit | null>;
}

const isDemo = (env: Env): boolean => env.DEMO === "1" || env.DEMO === "true" || (env.DEMO === "auto" && !env.LTA_ACCOUNT_KEY);

const demoSource: Source = {
  demo: true,
  arrivals: (stop, now) => Promise.resolve({ value: parseBusArrival(demoArrivalRaw(stop, now)), at: now }),
  mrt: () => Promise.resolve({ status: "normal", crowd: "m" }),
  fallbackStops: () => DEMO_STOPS,
  lookupStop: (code) => Promise.resolve(DEMO_STOPS.find((s) => s.code === code) ?? null),
};

function ltaSource(env: Env): Source {
  const arrivals = (stop: string, now: number) =>
    cached(`ba:${stop}`, BUS_TTL_S, now, async () => parseBusArrival(await upstreamJson(env, `/v3/BusArrival?BusStopCode=${stop}`)));
  const alerts = (now: number) => cached("alerts", ALERTS_TTL_S, now, async () => rec(rec(await upstreamJson(env, "/TrainServiceAlerts")).value));
  const crowd = (line: string, now: number) =>
    cached(`pcd:${line}`, CROWD_TTL_S, now, async () => recs(rec(await upstreamJson(env, `/PCDRealTime?TrainLine=${line}`)).value));

  return {
    demo: false,
    arrivals,
    async mrt(code, line, now, seen) {
      const alertStatus = async () => {
        let status: MrtStatus["status"] = "unknown";
        let message: string | undefined;
        try {
          const a = await alerts(now);
          seen.push(a.at);
          if (rec(a.value).Status === 2 || rec(a.value).Status === "2") {
            const segs = recs(rec(a.value).AffectedSegments);
            const hit = segs.some((s) => str(s.Line) === line || str(s.Stations).split(",").includes(code));
            status = hit ? "disrupted" : "normal";
            const msgs = Array.isArray(rec(a.value).Message) ? (rec(a.value).Message as unknown[]) : [];
            if (hit && msgs.length) message = str(rec(msgs[0]).Content).slice(0, 200) || undefined;
          } else status = "normal";
        } catch { /* unknown */ }
        return { status, message };
      };
      const crowdLevel = async () => {
        let level: MrtStatus["crowd"] = "NA";
        try {
          const c = await crowd(line, now);
          seen.push(c.at);
          const v = str(c.value.find((r) => r.Station === code)?.CrowdLevel);
          if (v === "l" || v === "m" || v === "h") level = v;
        } catch { /* NA */ }
        return level;
      };
      const [{ status, message }, level] = await Promise.all([alertStatus(), crowdLevel()]);
      return { status, ...(message ? { message } : {}), crowd: level };
    },
    fallbackStops: () => [],
    // Directory not loaded yet: current services from BusArrival, name from BusStops when it is on the first page.
    async lookupStop(code, now) {
      try {
        const a = await cached(`svc:${code}`, STOP_SERVICES_TTL_S, now, async () => (await arrivals(code, now)).value.map((s) => s.service));
        const info = await cached(`stop:${code}`, STOP_INFO_TTL_S, now, async () => {
          const r = recs(rec(await upstreamJson(env, `/BusStops?BusStopCode=${code}`)).value).find((x) => str(x.BusStopCode) === code);
          return r ? { name: str(r.Description), road: str(r.RoadName), lat: num(r.Latitude) ?? 0, lon: num(r.Longitude) ?? 0 } : null;
        }).catch(() => null);
        if (!a.value.length && !info?.value) return null;
        return { code, name: info?.value?.name ?? `Stop ${code}`, road: info?.value?.road ?? "", lat: info?.value?.lat ?? 0, lon: info?.value?.lon ?? 0, services: a.value };
      } catch {
        return null;
      }
    },
  };
}

/** The data source for this request's environment. */
export const sourceFor = (env: Env): Source => (isDemo(env) ? demoSource : ltaSource(env));
