import type { Env } from "./index";

// upstream fetch and rec/str/num adapted from sg-data-hub (same author, private repo).
const LTA = "https://datamall2.mytransport.sg/ltaodataservice";

export const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
/** Array of records from an LTA `value` field ([] when it isn't an array). */
export const recs = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as unknown[]).map(rec) : []);
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const num = (v: unknown): number | null => (v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);

/** GET an LTA DataMall path (with query). Errors carry no URL, header or key. */
export async function upstreamJson(env: Env, path: string): Promise<unknown> {
  if (!env.LTA_ACCOUNT_KEY) throw new Error("no key");
  let res: Response;
  try {
    res = await fetch(LTA + path, { headers: { Accept: "application/json", AccountKey: env.LTA_ACCOUNT_KEY } });
  } catch {
    throw new Error("upstream unreachable");
  }
  if (!res.ok) throw new Error(`upstream ${res.status}`);
  try {
    return await res.json();
  } catch {
    throw new Error("upstream invalid json");
  }
}

export type Hit<T> = { value: T; at: number };
type CacheStorageDefault = { default: Cache };

// ponytail: per-isolate Map fallback (also fronts the Cache API); bounded at 500 entries, oldest evicted. Upgrade: none needed.
const mem = new Map<string, { exp: number; hit: Hit<unknown> }>();
const pending = new Map<string, Promise<Hit<unknown>>>(); // in-flight loads, so concurrent callers share one upstream call
export const clearMem = () => {
  mem.clear();
  pending.clear();
};

/** TTL cache: Map, then Cache API (when present, e.g. custom domain), then `load`. Failures are never cached. Keys hold no secrets. */
export async function cached<T>(key: string, ttlS: number, now: number, load: () => Promise<T>): Promise<Hit<T>> {
  const remember = (hit: Hit<T>) => {
    if (mem.size >= 500) mem.delete(mem.keys().next().value as string);
    mem.set(key, { exp: hit.at + ttlS * 1000, hit });
  };
  const m = mem.get(key);
  if (m && m.exp > now) return m.hit as Hit<T>;
  const inflight = pending.get(key);
  if (inflight) return inflight as Promise<Hit<T>>;
  const run = (async (): Promise<Hit<T>> => {
    const cache = typeof caches !== "undefined" ? (caches as unknown as CacheStorageDefault).default : null;
    const creq = new Request(`https://cache.invalid/${encodeURIComponent(key)}`);
    if (cache) {
      try {
        const r = await cache.match(creq);
        if (r) {
          const hit = (await r.json()) as Hit<T>;
          if (hit.at + ttlS * 1000 > now) return remember(hit), hit;
        }
      } catch { /* cache miss */ }
    }
    const hit: Hit<T> = { value: await load(), at: now };
    remember(hit);
    // fire-and-forget: the response never waits on the cache write
    cache?.put(creq, new Response(JSON.stringify(hit), { headers: { "cache-control": `max-age=${ttlS}` } })).catch(() => undefined);
    return hit;
  })();
  pending.set(key, run);
  try {
    return await run;
  } finally {
    pending.delete(key);
  }
}
