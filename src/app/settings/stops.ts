// Local stop search (stop list fetched once, cached in memory) and nearest-stops maths. Coordinates never leave the device.
import { searchStops, type StopHit } from "../api";

export type StopRow = { code: string; name: string; road: string; lat: number; lon: number };
export type StopList = { loaded: boolean; demo: boolean; stops: StopRow[] };

let list: Promise<StopList> | null = null;
/** GET /api/stops.json once per page; retried on failure. */
export function loadStops(): Promise<StopList> {
  list ??= fetch("/api/stops.json")
    .then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { loaded?: boolean; demo?: boolean; stops?: [string, string, string, number, number][] };
      return { loaded: !!j.loaded, demo: !!j.demo, stops: (j.stops ?? []).map(([code, name, road, lat, lon]) => ({ code, name, road, lat, lon })) };
    })
    .catch((e: unknown) => {
      list = null;
      throw e;
    });
  return list;
}

/** Search by 5-digit code, name or road. Falls back to the server only while the full list is not loaded. */
export async function findStops(q: string): Promise<{ rows: StopRow[]; listLoading: boolean }> {
  const query = q.trim().toLowerCase();
  let l: StopList | null = null;
  try {
    l = await loadStops();
  } catch {
    /* fall through to server search */
  }
  if (!l || (!l.loaded && !l.demo)) {
    const hits: StopHit[] = await searchStops(q.trim());
    return { rows: hits, listLoading: !!l };
  }
  const score = (s: StopRow) => (s.code === query ? 0 : s.code.startsWith(query) ? 1 : s.name.toLowerCase().startsWith(query) ? 2 : 3);
  const rows = l.stops
    .filter((s) => s.code.startsWith(query) || s.name.toLowerCase().includes(query) || s.road.toLowerCase().includes(query))
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name))
    .slice(0, 20);
  return { rows, listLoading: false };
}

const rad = (d: number) => (d * Math.PI) / 180;
export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(a));
}
export function nearest(l: StopRow[], lat: number, lon: number, n = 8): (StopRow & { dist: number })[] {
  return l
    .map((s) => ({ ...s, dist: haversineM(lat, lon, s.lat, s.lon) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, n);
}
export const distText = (m: number) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
