import { encodeFrames } from "../shared/frames";
import { demoPayload } from "../shared/demo";
import { validateConfig } from "../shared/limits";
import { STOP_INFO_TTL_S, STOP_SERVICES_TTL_S } from "../shared/timing";
import type { BoardConfig } from "../shared/types";
import stationData from "./data/stations.json";
import { DEMO_STOPS, type StopHit } from "./demo-stops";
import { dirState, loadDirectory } from "./directory";
import { cached, num, rec, recs, str, upstreamJson } from "./lta";
import { arrivals, buildPayload, isDemo, pollMsOf } from "./payload";

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  DEMO: string; // "auto" (demo when no key) | "1" | "0"
  LTA_ACCOUNT_KEY?: string; // secret: never in responses, logs, cache keys
  POLL_SECONDS?: string; // the single polling knob, default "60"
  DIR_PAGES_PER_RUN?: string; // directory pages per cron run, default "2" (CPU knob)
  RL_BOARDS?: RateLimit; // optional in dev/tests
  RL_PREVIEW?: RateLimit;
  RL_STOPS?: RateLimit; // /api/stops search and code lookups (each miss can cost D1 reads or LTA calls)
}

const MAX_BODY = 16 * 1024;
const B32 = "abcdefghijklmnopqrstuvwxyz234567";
const ID = /^[a-z2-7]{16}$/;

const baseHeaders = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...baseHeaders, "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });
const fail = (status: number, code: string, message: string, extra: Record<string, string> = {}, more: object = {}) => json({ error: { code, message, ...more } }, status, extra);
// Bad %-escapes decode to "" so the route returns its normal 400/404 instead of throwing.
const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return ""; } };

// ---- ids, keys, hashing ----
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => B32[b & 31]).join("");
const newKey = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string): boolean {
  let x = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) x |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return x === 0;
}

type BoardRow = { id: string; display_id: string; key_hash: string; config: string; version: number };

async function authed(req: Request, env: Env, id: string): Promise<BoardRow | Response> {
  const m = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "");
  const row = ID.test(id) ? await env.DB.prepare("SELECT * FROM boards WHERE id = ?").bind(id).first<BoardRow>() : null;
  const ok = safeEqual(await sha256Hex(m?.[1] ?? ""), row?.key_hash ?? "0".repeat(64));
  return row && m && ok ? row : fail(401, "unauthorized", "Missing or wrong edit key");
}

async function readJson(req: Request): Promise<Record<string, unknown> | Response> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return fail(415, "unsupported_media_type", "Send application/json");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail(413, "too_large", "Body is over 16 KB");
  const buf = await req.arrayBuffer();
  if (buf.byteLength > MAX_BODY) return fail(413, "too_large", "Body is over 16 KB");
  try {
    const v = JSON.parse(new TextDecoder().decode(buf));
    return v && typeof v === "object" && !Array.isArray(v) ? v : fail(400, "bad_request", "Body must be a JSON object");
  } catch {
    return fail(400, "bad_request", "Invalid JSON");
  }
}

async function limited(binding: RateLimit | undefined, req: Request): Promise<Response | null> {
  if (!binding) return null; // dev/tests
  const { success } = await binding.limit({ key: req.headers.get("cf-connecting-ip") ?? "unknown" });
  return success ? null : fail(429, "rate_limited", "Too many requests, try again in a minute", { "retry-after": "60" });
}

const invalid = (errors: string[]) => fail(400, "invalid_config", errors[0] ?? "Invalid config", {}, { errors });

// ---- boards ----
async function createBoard(req: Request, env: Env, now: number) {
  const rl = await limited(env.RL_BOARDS, req);
  if (rl) return rl;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const v = validateConfig(body.config);
  if (!v.ok) return invalid(v.errors);
  const [boardId, displayId, editKey] = [newId(), newId(), newKey()];
  await env.DB.prepare("INSERT INTO boards (id, display_id, key_hash, config, version, created_at, updated_at) VALUES (?,?,?,?,1,?,?)")
    .bind(boardId, displayId, await sha256Hex(editKey), JSON.stringify(v.config), now, now)
    .run();
  return json({ boardId, editKey, displayId, configVersion: 1 }, 201);
}

async function putBoard(req: Request, env: Env, id: string, now: number) {
  const row = await authed(req, env, id);
  if (row instanceof Response) return row;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const v = validateConfig(body.config);
  if (!v.ok) return invalid(v.errors);
  if (typeof body.configVersion !== "number") return fail(400, "bad_request", "configVersion is required");
  const r = await env.DB.prepare("UPDATE boards SET config = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?")
    .bind(JSON.stringify(v.config), now, id, body.configVersion)
    .run();
  return r.meta.changes ? json({ configVersion: body.configVersion + 1 }) : fail(409, "version_conflict", "The board changed elsewhere; reload and try again");
}

async function rotate(req: Request, env: Env, id: string, now: number) {
  const row = await authed(req, env, id);
  if (row instanceof Response) return row;
  const editKey = newKey();
  await env.DB.prepare("UPDATE boards SET key_hash = ?, updated_at = ? WHERE id = ?").bind(await sha256Hex(editKey), now, id).run();
  return json({ editKey });
}

async function deleteBoard(req: Request, env: Env, id: string) {
  const row = await authed(req, env, id);
  if (row instanceof Response) return row;
  await env.DB.prepare("DELETE FROM boards WHERE id = ?").bind(id).run();
  return new Response(null, { status: 204, headers: { ...baseHeaders, "cache-control": "no-store" } });
}

// ---- display ----
async function displayPayload(env: Env, displayId: string, now: number) {
  if (displayId === "demo") return demoPayload(now);
  const row = ID.test(displayId) ? await env.DB.prepare("SELECT config, version FROM boards WHERE display_id = ?").bind(displayId).first<BoardRow>() : null;
  return row ? buildPayload(env, JSON.parse(row.config) as BoardConfig, row.version, now) : null;
}

const frames = (p: Awaited<ReturnType<typeof buildPayload>>, now: number, env: Env) =>
  new Response(encodeFrames(p, now, { pollS: Math.round(pollMsOf(env) / 1000), sleepS: p.sleepUntil ? Math.max(0, Math.ceil((p.sleepUntil - now) / 1000)) : 0 }), {
    headers: { ...baseHeaders, "content-type": "application/octet-stream", "cache-control": "no-store" },
  });

async function preview(req: Request, env: Env, now: number) {
  const rl = await limited(env.RL_PREVIEW, req);
  if (rl) return rl;
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const setup = rec(body.setup);
  const v = validateConfig({ v: 1, name: "Preview", setups: [setup], defaultSetupId: setup.id, rules: [], override: null, quiet: null, display: body.display });
  if (!v.ok) return invalid(v.errors);
  return frames(await buildPayload(env, v.config, 0, now), now, env);
}

// ---- stops and stations ----
type StopRow = { code: string; name: string; road: string; lat: number; lon: number; services: string };
const hit = (r: StopRow): StopHit => ({ code: r.code, name: r.name, road: r.road, lat: r.lat, lon: r.lon, services: r.services ? r.services.split(",") : [] });
const esc = (s: string) => s.replace(/[\\%_]/g, "\\$&");

async function searchStops(env: Env, q: string): Promise<StopHit[]> {
  const like = `%${esc(q.toLowerCase())}%`;
  // ponytail: contains-LIKE scans the table (~5k rows read per search); clients should debounce, use /api/stops.json for local search.
  const { results } = await env.DB.prepare("SELECT * FROM stops WHERE code = ?1 OR lower(name) LIKE ?2 ESCAPE '\\' OR lower(road) LIKE ?2 ESCAPE '\\' ORDER BY (code = ?1) DESC, name LIMIT 20").bind(q, like).all<StopRow>();
  if (results.length || !isDemo(env)) return results.map(hit);
  const lq = q.toLowerCase();
  return DEMO_STOPS.filter((s) => s.code === q || s.name.toLowerCase().includes(lq) || s.road.toLowerCase().includes(lq)).slice(0, 20);
}

async function stopByCode(env: Env, code: string, now: number): Promise<StopHit | null> {
  const row = await env.DB.prepare("SELECT * FROM stops WHERE code = ?").bind(code).first<StopRow>();
  if (row) return hit(row);
  if (isDemo(env)) return DEMO_STOPS.find((s) => s.code === code) ?? null;
  // Directory fully loaded at least once: a code it doesn't have isn't a stop, so don't spend LTA calls on it
  // (otherwise walking the unused 5-digit codes would use up the DataMall quota).
  if ((await dirState(env.DB))?.everDone) return null;
  // Directory not loaded yet: live fallback (current services from BusArrival, name from BusStops when it is on the first page).
  try {
    const a = await cached(`svc:${code}`, STOP_SERVICES_TTL_S, now, async () => (await arrivals(env, code, now)).value.map((s) => s.service));
    const info = await cached(`stop:${code}`, STOP_INFO_TTL_S, now, async () => {
      const r = recs(rec(await upstreamJson(env, `/BusStops?BusStopCode=${code}`)).value).find((x) => str(x.BusStopCode) === code);
      return r ? { name: str(r.Description), road: str(r.RoadName), lat: num(r.Latitude) ?? 0, lon: num(r.Longitude) ?? 0 } : null;
    }).catch(() => null);
    if (!a.value.length && !info?.value) return null;
    return { code, name: info?.value?.name ?? `Stop ${code}`, road: info?.value?.road ?? "", lat: info?.value?.lat ?? 0, lon: info?.value?.lon ?? 0, services: a.value };
  } catch {
    return null;
  }
}

// ponytail: serialised stops.json kept per isolate for 1 h once the directory is fully loaded (saves ~5k-row reads + stringify per request); stale up to 1 h after a weekly reload.
let stopsBody: { exp: number; body: string } | null = null;
const STOPS_BODY_MS = 3600000;

async function stopsJson(env: Env, now: number) {
  const done = (body: string, loaded: boolean) => new Response(body, { headers: { ...baseHeaders, "content-type": "application/json; charset=utf-8", "cache-control": loaded ? "public, max-age=86400" : "public, max-age=60" } });
  if (stopsBody && stopsBody.exp > now) return done(stopsBody.body, true);
  const [{ results }, state] = await Promise.all([env.DB.prepare("SELECT code, name, road, lat, lon FROM stops").all<StopRow>(), dirState(env.DB)]);
  // loaded = a full directory load has completed at least once; until then the UI should say "stop list loading".
  const loaded = !!state?.everDone;
  const list = results.length ? results : isDemo(env) ? DEMO_STOPS : [];
  const body = JSON.stringify({ v: 1, loaded, ...(results.length || !list.length ? {} : { demo: true }), stops: list.map((s) => [s.code, s.name, s.road, s.lat, s.lon]) });
  if (loaded) stopsBody = { exp: now + STOPS_BODY_MS, body };
  return done(body, loaded);
}

function searchStations(q: string) {
  const l = q.toLowerCase();
  const all = stationData.stations as { code: string; name: string; lines: string[] }[];
  return all.filter((s) => !l || s.code.toLowerCase().startsWith(l) || s.name.toLowerCase().includes(l)).slice(0, 20);
}

// ---- router ----
type Ctx = { req: Request; env: Env; url: URL; now: number; p: string[] };
type H = (c: Ctx) => Promise<Response> | Response;
const display = (render: (p: NonNullable<Awaited<ReturnType<typeof displayPayload>>>, c: Ctx) => Response): H => async (c) => {
  const p = await displayPayload(c.env, c.p[0], c.now);
  return p ? render(p, c) : fail(404, "not_found", "No such display");
};
const routes: [RegExp, Partial<Record<string, H>>][] = [
  [/^\/api\/boards$/, { POST: (c) => createBoard(c.req, c.env, c.now) }],
  [/^\/api\/boards\/([^/]+)$/, {
    GET: async (c) => {
      const row = await authed(c.req, c.env, c.p[0]);
      return row instanceof Response ? row : json({ config: JSON.parse(row.config), configVersion: row.version, displayId: row.display_id });
    },
    PUT: (c) => putBoard(c.req, c.env, c.p[0], c.now),
    DELETE: (c) => deleteBoard(c.req, c.env, c.p[0]),
  }],
  [/^\/api\/boards\/([^/]+)\/rotate$/, { POST: (c) => rotate(c.req, c.env, c.p[0], c.now) }],
  [/^\/api\/d\/([^/]+)$/, { GET: display((p) => json(p)) }],
  [/^\/api\/d\/([^/]+)\/frames$/, { GET: display((p, c) => frames(p, c.now, c.env)) }],
  [/^\/api\/preview\/frames$/, { POST: (c) => preview(c.req, c.env, c.now) }],
  [/^\/api\/stops\.json$/, { GET: (c) => stopsJson(c.env, c.now) }],
  [/^\/api\/stops$/, { GET: async (c) => {
    const rl = await limited(c.env.RL_STOPS, c.req);
    if (rl) return rl;
    const q = (c.url.searchParams.get("q") ?? "").trim().slice(0, 40);
    return json({ stops: q ? await searchStops(c.env, q) : [] }, 200, { "cache-control": "public, max-age=60" });
  } }],
  [/^\/api\/stops\/(\d{5})$/, { GET: async (c) => {
    const rl = await limited(c.env.RL_STOPS, c.req);
    if (rl) return rl;
    const s = await stopByCode(c.env, c.p[0], c.now);
    return s ? json(s, 200, { "cache-control": "public, max-age=60" }) : fail(404, "not_found", "No such stop");
  } }],
  [/^\/api\/stations$/, { GET: (c) => json({ stations: searchStations((c.url.searchParams.get("q") ?? "").trim().slice(0, 40)) }, 200, { "cache-control": "public, max-age=3600" }) }],
];

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      for (const [re, methods] of routes) {
        const m = re.exec(url.pathname);
        if (!m) continue;
        const h = methods[req.method];
        return h ? await h({ req, env, url, now: Date.now(), p: m.slice(1).map(safeDecode) }) : fail(405, "method_not_allowed", "Method not allowed", { allow: Object.keys(methods).join(", ") });
      }
      return fail(404, "not_found", "Not found");
    } catch (e) {
      console.error("unhandled", e instanceof Error ? e.name : "error"); // name only: never log messages (could echo upstream detail)
      return fail(500, "internal", "Something went wrong");
    }
  },
  async scheduled(_c, env): Promise<void> {
    await loadDirectory(env, Date.now());
  },
} satisfies ExportedHandler<Env>;
