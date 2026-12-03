// Typed fetch helpers for every Worker endpoint (contract: docs/ARCHITECTURE.md). Errors are thrown as ApiError.
import { decodeFrames, type DecodedFrames } from "../shared/frames";
import type { BoardConfig, DisplayPayload, DisplaySettings, Setup } from "../shared/types";

export type ApiError = { code: string; message: string; status: number };
export type StopHit = { code: string; name: string; road: string; lat: number; lon: number; services: string[] };
export type Station = { code: string; name: string; lines: string[] };
export type StopsJson = { v: number; loaded?: boolean; demo?: boolean; stops: [string, string, string, number, number][] };

export const isApiError = (e: unknown): e is ApiError =>
  typeof e === "object" && e !== null && typeof (e as ApiError).code === "string" && typeof (e as ApiError).status === "number";

async function req(path: string, init: { method?: string; body?: unknown; key?: string } = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (init.key) headers.Authorization = `Bearer ${init.key}`;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw { code: "network", message: "Can't reach Bus Board. Check your connection.", status: 0 } satisfies ApiError;
  }
  if (!res.ok) {
    const err: ApiError = { code: "error", message: `Something went wrong (${res.status}).`, status: res.status };
    try {
      const j = (await res.json()) as { error?: { code?: unknown; message?: unknown } };
      if (typeof j.error?.code === "string") err.code = j.error.code;
      if (typeof j.error?.message === "string") err.message = j.error.message;
    } catch {
      /* non-JSON error body: keep the generic message */
    }
    throw err;
  }
  return res;
}
const json = async <T>(path: string, init?: Parameters<typeof req>[1]): Promise<T> => (await req(path, init)).json() as Promise<T>;
const enc = encodeURIComponent;

export const getDisplay = (displayId: string) => json<DisplayPayload>(`/api/d/${enc(displayId)}`);

export async function getFrames(displayId: string): Promise<DecodedFrames> {
  const res = await req(`/api/d/${enc(displayId)}/frames`);
  return decodeFrames(new Uint8Array(await res.arrayBuffer()));
}

export const createBoard = (config: BoardConfig) =>
  json<{ boardId: string; editKey: string; displayId: string; configVersion: number }>("/api/boards", { method: "POST", body: { config } });

export const getBoard = (boardId: string, key: string) =>
  json<{ config: BoardConfig; configVersion: number; displayId: string }>(`/api/boards/${enc(boardId)}`, { key });

export const putBoard = (boardId: string, key: string, config: BoardConfig, configVersion: number) =>
  json<{ configVersion: number }>(`/api/boards/${enc(boardId)}`, { method: "PUT", key, body: { config, configVersion } });

export const rotateKey = (boardId: string, key: string) =>
  json<{ editKey: string }>(`/api/boards/${enc(boardId)}/rotate`, { method: "POST", key });

export const deleteBoard = async (boardId: string, key: string): Promise<void> => {
  await req(`/api/boards/${enc(boardId)}`, { method: "DELETE", key });
};

export const searchStops = async (q: string) => (await json<{ stops: StopHit[] }>(`/api/stops?q=${enc(q)}`)).stops;
export const getStop = (code: string) => json<StopHit>(`/api/stops/${enc(code)}`);
export const stopsJson = () => json<StopsJson>("/api/stops.json");
export const searchStations = async (q: string) => (await json<{ stations: Station[] }>(`/api/stations?q=${enc(q)}`)).stations;

export async function previewFrames(setup: Setup, display: DisplaySettings): Promise<DecodedFrames> {
  const res = await req("/api/preview/frames", { method: "POST", body: { setup, display } });
  return decodeFrames(new Uint8Array(await res.arrayBuffer()));
}
