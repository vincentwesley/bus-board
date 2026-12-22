import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeFrames } from "../../src/shared/frames";
import { clearMem } from "../../src/worker/lta";
import { sgt } from "../unit/helpers";
import { call, cfg, create, fixture, KEY, makeEnv, mockLta } from "./harness";

const NOW = sgt(2024, 8, 14, 16, 40);
beforeEach(() => {
  clearMem();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("board auth and CRUD", () => {
  it("create, get, put, rotate, delete", async () => {
    const env = makeEnv();
    const b = await create(env);
    expect(b.res.status).toBe(201);
    expect(b.boardId).toMatch(/^[a-z2-7]{16}$/);
    expect(b.displayId).toMatch(/^[a-z2-7]{16}$/);
    expect(b.editKey.length).toBeGreaterThanOrEqual(43);

    const g = await call(env, `/api/boards/${b.boardId}`, { key: b.editKey });
    expect(await g.json()).toMatchObject({ configVersion: 1, displayId: b.displayId });

    const p = await call(env, `/api/boards/${b.boardId}`, { method: "PUT", key: b.editKey, json: { config: cfg(), configVersion: 1 } });
    expect(await p.json()).toEqual({ configVersion: 2 });

    const old = b.editKey;
    const rot = (await (await call(env, `/api/boards/${b.boardId}/rotate`, { method: "POST", key: old })).json()) as { editKey: string };
    expect((await call(env, `/api/boards/${b.boardId}`, { key: old })).status).toBe(401);
    expect((await call(env, `/api/boards/${b.boardId}`, { key: rot.editKey })).status).toBe(200);

    expect((await call(env, `/api/boards/${b.boardId}`, { method: "DELETE", key: rot.editKey })).status).toBe(204);
    expect((await call(env, `/api/boards/${b.boardId}`, { key: rot.editKey })).status).toBe(401);
  });

  it("401 for wrong or missing key", async () => {
    const env = makeEnv();
    const b = await create(env);
    expect((await call(env, `/api/boards/${b.boardId}`, { key: "nope" })).status).toBe(401);
    expect((await call(env, `/api/boards/${b.boardId}`)).status).toBe(401);
  });

  it("409 on stale configVersion", async () => {
    const env = makeEnv();
    const b = await create(env);
    const put = (v: number) => call(env, `/api/boards/${b.boardId}`, { method: "PUT", key: b.editKey, json: { config: cfg(), configVersion: v } });
    expect((await put(1)).status).toBe(200);
    expect((await put(1)).status).toBe(409);
  });

  it("400 over the service limit, 413 big body, 415 not json, 405 and 404", async () => {
    const env = makeEnv();
    const many = Array.from({ length: 11 }, (_, i) => String(100 + i));
    const r = await create(env, cfg([{ kind: "bus", code: "83139", services: many }]));
    expect(r.res.status).toBe(400);
    expect(JSON.stringify(await r.res.json())).toContain("limit");

    const big = await call(env, "/api/boards", { method: "POST", json: { config: cfg(), pad: "x".repeat(17000) } });
    expect(big.status).toBe(413);
    expect((await call(env, "/api/boards", { method: "POST", body: "{}" })).status).toBe(415);
    expect((await call(env, "/api/boards", { method: "GET" })).status).toBe(405);
    expect((await call(env, "/api/nope")).status).toBe(404);
  });

  it("falls through to assets for non-api paths", async () => {
    expect(await (await call(makeEnv(), "/about")).text()).toBe("asset");
  });
});

describe("display payload and frames", () => {
  it("builds rows for chosen services only, sorted by soonest, with frames", async () => {
    mockLta(() => fixture("bus-arrival-83139"));
    const env = makeEnv();
    const b = await create(env);
    const res = await call(env, `/api/d/${b.displayId}`);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const p = (await res.json()) as { places: { rows: { service: string; state: string; next: unknown[] }[] }[]; configVersion: number; pollMs: number; demo: boolean; mode: string };
    expect(p.configVersion).toBe(1);
    expect(p.pollMs).toBe(60000);
    expect(p.demo).toBe(false);
    expect(p.places[0].rows.map((r) => r.service).sort()).toEqual(["15", "150"]);
    expect(p.places[0].rows.every((r) => r.state === "ok" && r.next.length > 0)).toBe(true);

    const f = await call(env, `/api/d/${b.displayId}/frames`);
    expect(f.headers.get("content-type")).toBe("application/octet-stream");
    const buf = new Uint8Array(await f.arrayBuffer());
    expect(String.fromCharCode(...buf.slice(0, 4))).toBe("BBF1");
    expect(() => decodeFrames(buf)).not.toThrow(); // length matches the header
  });

  it("quiet mode off: no places and sleepUntil set", async () => {
    mockLta(() => fixture("bus-arrival-83139"));
    const env = makeEnv();
    const c = { ...cfg(), quiet: { start: "16:00", end: "17:30", mode: "off" } };
    const b = await create(env, c);
    const p = (await (await call(env, `/api/d/${b.displayId}`)).json()) as { places: unknown[]; sleepUntil: number; mode: string };
    expect(p.mode).toBe("off");
    expect(p.places).toEqual([]);
    expect(p.sleepUntil).toBe(sgt(2024, 8, 14, 17, 30));
  });

  it("upstream failure marks only that place unavailable", async () => {
    mockLta((path) => (path.includes("83139") ? 500 : fixture("bus-arrival-83139")));
    const env = makeEnv();
    const b = await create(env, cfg([{ kind: "bus", code: "83139", services: ["15"] }, { kind: "bus", code: "01012", services: ["15"] }]));
    const p = (await (await call(env, `/api/d/${b.displayId}`)).json()) as { places: { error?: string; rows: unknown[] }[] };
    expect(p.places[0].error).toBe("unavailable");
    expect(p.places[1].error).toBeUndefined();
    expect(p.places[1].rows.length).toBe(1);
  });

  it("mrt place: disrupted from alerts, crowd from PCD", async () => {
    mockLta((path) => (path.startsWith("/TrainServiceAlerts") ? fixture("train-alerts-disrupted") : fixture("pcd-realtime-ewl")));
    const env = makeEnv();
    const b = await create(env, cfg([{ kind: "mrt", code: "EW13" }, { kind: "mrt", code: "NE1" }]));
    const p = (await (await call(env, `/api/d/${b.displayId}`)).json()) as { places: { lines: { status: string; message?: string }[]; crowd: string }[] };
    expect(p.places[0]).toMatchObject({ crowd: "m", lines: [{ status: "normal" }] });
    expect(p.places[1].lines[0].status).toBe("disrupted");
    expect(p.places[1].lines[0].message).toContain("HarbourFront");
  });

  it("preview frames from a setup", async () => {
    mockLta(() => fixture("bus-arrival-83139"));
    const env = makeEnv();
    const r = await call(env, "/api/preview/frames", {
      method: "POST",
      json: { setup: { id: "a", name: "A", places: [{ kind: "bus", code: "83139", services: ["15"] }] }, display: cfg().display },
    });
    expect(r.status).toBe(200);
    expect(String.fromCharCode(...new Uint8Array(await r.arrayBuffer()).slice(0, 4))).toBe("BBF1");
    expect((await call(env, "/api/preview/frames", { method: "POST", json: { setup: { id: "A!" }, display: {} } })).status).toBe(400);
  });
});

describe("secrets and demo", () => {
  it("never leaks the LTA key in any response body or header", async () => {
    const seen = mockLta((p) => (p.startsWith("/TrainServiceAlerts") ? 500 : fixture("bus-arrival-83139")));
    const env = makeEnv();
    const b = await create(env, cfg([{ kind: "bus", code: "83139", services: ["15"] }, { kind: "mrt", code: "EW13" }]));
    const paths = [`/api/d/${b.displayId}`, `/api/d/${b.displayId}/frames`, "/api/d/demo", "/api/stops?q=83139", "/api/stops/83139", "/api/stops.json", "/api/stations?q=city", "/api/nope", `/api/boards/${b.boardId}`];
    for (const p of paths) {
      const r = await call(env, p, { key: b.editKey });
      const text = new TextDecoder("latin1").decode(await r.arrayBuffer());
      expect(text).not.toContain(KEY);
      expect([...r.headers.values()].join("\n")).not.toContain(KEY);
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s.key === KEY)).toBe(true); // key sent upstream only
  });

  it("demo mode: no key => demo payload, demo directory, no upstream calls", async () => {
    const seen = mockLta(() => 500);
    const env = makeEnv({ DEMO: "auto", LTA_ACCOUNT_KEY: undefined });
    const b = await create(env, cfg([{ kind: "bus", code: "83139", services: ["15"] }]));
    const p = (await (await call(env, `/api/d/${b.displayId}`)).json()) as { demo: boolean; places: { rows: { state: string }[] }[] };
    expect(p.demo).toBe(true);
    expect(p.places[0].rows[0].state).toBe("ok");
    expect(((await (await call(env, "/api/d/demo")).json()) as { demo: boolean }).demo).toBe(true);
    const s = (await (await call(env, "/api/stops?q=bedok")).json()) as { stops: { demo?: boolean }[] };
    expect(s.stops.length).toBeGreaterThan(0);
    expect(s.stops[0].demo).toBe(true);
    const sj = (await (await call(env, "/api/stops.json")).json()) as { loaded: boolean; stops: unknown[] };
    expect(sj.loaded).toBe(false);
    expect(sj.stops.length).toBeGreaterThanOrEqual(8);
    expect((await call(env, "/api/stations?q=city hall")).status).toBe(200);
    expect(seen.length).toBe(0);
  });

  it("stops: code lookup falls back to live services when directory is empty", async () => {
    mockLta((p) => (p.startsWith("/v3/BusArrival") ? fixture("bus-arrival-83139") : { value: [] }));
    const r = await call(makeEnv(), "/api/stops/83139");
    expect(((await r.json()) as { services: string[] }).services).toContain("15");
  });

  it("stops: once the directory has loaded, an unknown code is a 404 with no LTA calls", async () => {
    const seen = mockLta(() => ({ value: [] }));
    const env = makeEnv();
    await env.DB.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('dir', ?)")
      .bind(JSON.stringify({ phase: "done", page: 0, startedAt: 0, doneAt: 0, everDone: true }))
      .run();
    expect((await call(env, "/api/stops/99999")).status).toBe(404);
    expect(seen.length).toBe(0);
  });

  it("stops: search and code lookups are rate limited", async () => {
    mockLta(() => ({ value: [] }));
    const env = makeEnv({ RL_STOPS: { limit: async () => ({ success: false }) } } as never);
    expect((await call(env, "/api/stops?q=bedok")).status).toBe(429);
    expect((await call(env, "/api/stops/83139")).status).toBe(429);
  });
});
