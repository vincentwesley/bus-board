import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { vi } from "vitest";
import worker, { type Env } from "../../src/worker/index";
import { makeDb } from "./d1";

export const KEY = "SECRET-SENTINEL-KEY";
export const fixture = (name: string): unknown => JSON.parse(readFileSync(fileURLToPath(new URL(`../fixtures/lta/${name}.json`, import.meta.url).href), "utf8"));

export const makeEnv = (over: Partial<Env> = {}): Env =>
  ({ ASSETS: { fetch: async () => new Response("asset") }, DB: makeDb(), DEMO: "0", LTA_ACCOUNT_KEY: KEY, ...over }) as unknown as Env;

export const call = (env: Env, path: string, init: RequestInit & { json?: unknown; key?: string } = {}) => {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) {
    headers.set("content-type", "application/json");
    init = { ...init, body: JSON.stringify(init.json) };
  }
  if (init.key) headers.set("authorization", `Bearer ${init.key}`);
  return worker.fetch(new Request(`https://bus.test${path}`, { ...init, headers }) as never, env) as Promise<Response>;
};

export type Seen = { url: string; key: string | null };
/** Mock LTA fetch. `handler(path)` returns JSON or a status number; returns recorded calls. */
export function mockLta(handler: (path: string) => unknown): Seen[] {
  const seen: Seen[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const path = url.replace("https://datamall2.mytransport.sg/ltaodataservice", "");
    seen.push({ url: path, key: new Headers(init?.headers).get("accountkey") });
    const r = handler(path);
    return typeof r === "number" ? new Response("err", { status: r }) : new Response(JSON.stringify(r), { headers: { "content-type": "application/json" } });
  });
  return seen;
}

export const cfg = (places: unknown[] = [{ kind: "bus", code: "83139", services: ["15", "150"] }]) => ({
  v: 1,
  name: "Home",
  setups: [{ id: "home", name: "Home", places }],
  defaultSetupId: "home",
  rules: [],
  override: null,
  quiet: null,
  display: { width: 64, size: "normal", theme: "amber", brightness: 100 },
});

export async function create(env: Env, config: unknown = cfg()) {
  const r = await call(env, "/api/boards", { method: "POST", json: { config } });
  return { res: r, ...((await r.clone().json()) as { boardId: string; editKey: string; displayId: string; configVersion: number }) };
}
