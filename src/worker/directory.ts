import type { Env } from "./index";
import { num, rec, str, upstreamJson } from "./lta";

const PAGE = 500;
const WEEK = 7 * 86400000;
const STOP_PAGES = 12;
const ROUTE_PAGES = 70;

export type DirState = { phase: "stops" | "routes" | "done"; page: number; startedAt: number; doneAt?: number; everDone?: boolean };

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

// Same widening in SQL, to merge a page into what is already stored (old row = unqualified columns).
const E = (l: string, f: string) => `(CAST(${l} AS INTEGER) + (${l} < ${f}) * 2400)`;
const merge = ["wd", "sat", "sun"]
  .flatMap((d) => {
    const [f, l] = [`${d}_first`, `${d}_last`];
    const ex = (c: string) => `excluded.${c}`;
    return [
      `${f} = CASE WHEN ${f} IS NULL OR ${l} IS NULL THEN ${ex(f)} WHEN ${ex(f)} IS NULL OR ${ex(l)} IS NULL THEN ${f} WHEN ${ex(f)} < ${f} THEN ${ex(f)} ELSE ${f} END`,
      `${l} = CASE WHEN ${f} IS NULL OR ${l} IS NULL THEN ${ex(l)} WHEN ${ex(f)} IS NULL OR ${ex(l)} IS NULL THEN ${l} WHEN ${E(ex(l), ex(f))} > ${E(l, f)} THEN ${ex(l)} ELSE ${l} END`,
    ];
  })
  .join(", ");
// ponytail: windows only ever widen, never narrow, across weekly refreshes; add a wipe-on-restart if routes shrink in practice.
const UPSERT_RT = `INSERT INTO route_times (stop, service, wd_first, wd_last, sat_first, sat_last, sun_first, sun_last) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(stop, service) DO UPDATE SET ${merge}`;

async function run(db: D1Database, stmts: D1PreparedStatement[]) {
  for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
}

export async function dirState(db: D1Database): Promise<DirState | null> {
  const r = await db.prepare("SELECT v FROM meta WHERE k = 'dir'").first<{ v: string }>();
  return r ? (JSON.parse(r.v) as DirState) : null;
}

/**
 * Chunked directory load driven by ONE cron trigger every 10 minutes (free plan: 5 triggers per account).
 * Each run: one meta read; done and under 7 days old => return. Else fetch up to DIR_PAGES_PER_RUN pages from the cursor
 * (BusStops, then BusRoutes), upsert them with the cursor in the same batch. A full load is ~65 pages.
 */
export async function loadDirectory(env: Env, now: number): Promise<void> {
  if (!env.LTA_ACCOUNT_KEY) return;
  const db = env.DB;
  let st: DirState | null = await dirState(db);
  if (st?.phase === "done" && now - (st.doneAt ?? 0) < WEEK) return;
  if (!st || st.phase === "done") st = { phase: "stops", page: 0, startedAt: now, everDone: st?.everDone };
  // ponytail: DIR_PAGES_PER_RUN is the CPU calibration knob; the free plan allows 10 ms CPU per invocation, so lower it to "1" if runs exceed that.
  const perRun = Math.max(1, Number(env.DIR_PAGES_PER_RUN ?? "2") || 2);

  for (let n = 0; n < perRun && st.phase !== "done"; n++) {
    const stops: boolean = st.phase === "stops";
    const v = rec(await upstreamJson(env, `/${stops ? "BusStops" : "BusRoutes"}?$skip=${st.page * PAGE}`)).value;
    const rows = Array.isArray(v) ? (v as unknown[]).map(rec) : [];
    const stmts: D1PreparedStatement[] = [];
    if (stops) {
      for (const r of rows) {
        const code = str(r.BusStopCode);
        if (code)
          stmts.push(
            db
              .prepare("INSERT INTO stops (code, name, road, lat, lon, services) VALUES (?,?,?,?,?,'') ON CONFLICT(code) DO UPDATE SET name=excluded.name, road=excluded.road, lat=excluded.lat, lon=excluded.lon")
              .bind(code, str(r.Description), str(r.RoadName), num(r.Latitude) ?? 0, num(r.Longitude) ?? 0),
          );
      }
    } else {
      const svcs = new Map<string, Set<string>>();
      const win = new Map<string, RT>();
      for (const r of rows) {
        const stop = str(r.BusStopCode);
        const svc = str(r.ServiceNo);
        if (!stop || !svc) continue;
        (svcs.get(stop) ?? svcs.set(stop, new Set()).get(stop)!).add(svc);
        const k = `${stop}|${svc}`;
        win.set(k, widen(win.get(k), [hhmm(r.WD_FirstBus), hhmm(r.WD_LastBus), hhmm(r.SAT_FirstBus), hhmm(r.SAT_LastBus), hhmm(r.SUN_FirstBus), hhmm(r.SUN_LastBus)]));
      }
      const codes = [...svcs.keys()];
      for (let i = 0; i < codes.length; i += 90) {
        const part = codes.slice(i, i + 90);
        const { results } = await db.prepare(`SELECT code, services FROM stops WHERE code IN (${part.map(() => "?").join(",")})`).bind(...part).all<{ code: string; services: string }>();
        for (const o of results) {
          const set = svcs.get(o.code)!;
          for (const s of o.services.split(",")) if (s) set.add(s);
          stmts.push(db.prepare("UPDATE stops SET services = ? WHERE code = ?").bind([...set].sort().join(","), o.code));
        }
      }
      for (const [k, t] of win) {
        const [stop, service] = k.split("|");
        stmts.push(db.prepare(UPSERT_RT).bind(stop, service, ...t));
      }
    }
    const cap = stops ? STOP_PAGES : ROUTE_PAGES;
    if (rows.length < PAGE || st.page + 1 >= cap) st = stops ? { ...st, phase: "routes", page: 0 } : { ...st, phase: "done", doneAt: now, everDone: true };
    else st = { ...st, page: st.page + 1 };
    stmts.push(db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('dir', ?)").bind(JSON.stringify(st)));
    await run(db, stmts);
  }
}
