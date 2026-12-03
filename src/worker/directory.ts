import type { Env } from "./index";
import { num, rec, str, upstreamJson } from "./lta";

export const CRON_A = "0 19 * * 6";
export const CRON_B = "5 19 * * 6";
const PAGE = 500;

// [wd_first, wd_last, sat_first, sat_last, sun_first, sun_last], "HHMM" or null
type RT = (string | null)[];
const hhmm = (v: unknown): string | null => (/^\d{4}$/.test(str(v)) ? str(v) : null);

// Widest window per day. A "last" earlier than "first" runs past midnight, so it counts as +2400.
const end = (l: string, f: string) => Number(l) + (Number(l) < Number(f) ? 2400 : 0);
export function widen(a: RT | undefined, b: RT): RT {
  if (!a) return b;
  return b.map((_, i) => {
    const p = i - (i % 2);
    const [f1, l1, f2, l2] = [a[p], a[p + 1], b[p], b[p + 1]];
    if (!f1 || !l1) return b[i];
    if (!f2 || !l2) return a[i];
    return i % 2 === 0 ? (f1 < f2 ? f1 : f2) : end(l1, f1) >= end(l2, f2) ? l1 : l2;
  });
}

async function pages(env: Env, path: string, from: number, to: number, onRows: (rows: Record<string, unknown>[]) => void) {
  for (let p = from; p < to; p++) {
    const v = rec(await upstreamJson(env, `${path}?$skip=${p * PAGE}`)).value;
    const rows = Array.isArray(v) ? (v as unknown[]).map(rec) : [];
    if (!rows.length) return;
    onRows(rows);
    if (rows.length < PAGE) return;
  }
}

async function run(db: D1Database, stmts: D1PreparedStatement[]) {
  for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
}

/** Weekly directory load in two invocations (A: stops + route pages 0..29, B: route pages 30..44), each under 50 external fetches. */
export async function loadDirectory(env: Env, cron: string, now: number): Promise<void> {
  if (!env.LTA_ACCOUNT_KEY) return;
  const db = env.DB;
  const isB = cron === CRON_B;
  const svcs = new Map<string, Set<string>>();
  const touched = new Map<string, RT>(); // "stop|service" -> window
  const stops: { code: string; name: string; road: string; lat: number; lon: number }[] = [];

  if (!isB)
    await pages(env, "/BusStops", 0, 12, (rows) => {
      for (const r of rows) {
        const code = str(r.BusStopCode);
        if (code) stops.push({ code, name: str(r.Description), road: str(r.RoadName), lat: num(r.Latitude) ?? 0, lon: num(r.Longitude) ?? 0 });
      }
    });
  await pages(env, "/BusRoutes", isB ? 30 : 0, isB ? 45 : 30, (rows) => {
    for (const r of rows) {
      const stop = str(r.BusStopCode);
      const svc = str(r.ServiceNo);
      if (!stop || !svc) continue;
      (svcs.get(stop) ?? svcs.set(stop, new Set()).get(stop)!).add(svc);
      const k = `${stop}|${svc}`;
      touched.set(k, widen(touched.get(k), [hhmm(r.WD_FirstBus), hhmm(r.WD_LastBus), hhmm(r.SAT_FirstBus), hhmm(r.SAT_LastBus), hhmm(r.SUN_FirstBus), hhmm(r.SUN_LastBus)]));
    }
  });

  const stmts: D1PreparedStatement[] = [];
  if (isB) {
    // Merge with what invocation A stored.
    const { results: old } = await db.prepare("SELECT code, services FROM stops").all<{ code: string; services: string }>();
    const have = new Map(old.map((o) => [o.code, o.services]));
    for (const [code, set] of svcs) {
      if (!have.has(code)) continue;
      for (const s of have.get(code)!.split(",")) if (s) set.add(s);
      stmts.push(db.prepare("UPDATE stops SET services = ? WHERE code = ?").bind([...set].sort().join(","), code));
    }
    const { results: rt } = await db.prepare("SELECT * FROM route_times").all<Record<string, string | null>>();
    for (const r of rt) {
      const k = `${r.stop}|${r.service}`;
      const t = touched.get(k);
      if (t) touched.set(k, widen([r.wd_first, r.wd_last, r.sat_first, r.sat_last, r.sun_first, r.sun_last], t));
    }
  } else {
    for (const s of stops)
      stmts.push(
        db
          .prepare("INSERT INTO stops (code, name, road, lat, lon, services) VALUES (?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name, road=excluded.road, lat=excluded.lat, lon=excluded.lon, services=excluded.services")
          .bind(s.code, s.name, s.road, s.lat, s.lon, [...(svcs.get(s.code) ?? [])].sort().join(",")),
      );
  }
  for (const [k, t] of touched) {
    const [stop, service] = k.split("|");
    stmts.push(db.prepare("INSERT OR REPLACE INTO route_times (stop, service, wd_first, wd_last, sat_first, sat_last, sun_first, sun_last) VALUES (?,?,?,?,?,?,?,?)").bind(stop, service, ...t));
  }
  stmts.push(db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)").bind(isB ? "routes_b" : "routes_a", JSON.stringify({ at: now, stops: stops.length, routes: touched.size })));
  await run(db, stmts);
}
