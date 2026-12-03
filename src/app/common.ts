import { attribution } from "../shared/arrivals";
import { BACKOFF_CAP_MS, DEFAULT_POLL_MS } from "../shared/timing";
import { applyTheme, nextTheme, type Theme } from "../theme";

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Fills #attr with the LTA DataMall licence line. */
export const mountAttribution = (): void => {
  $("attr").textContent = attribution(Date.now());
};

const KEY = "theme";
const read = (): Theme => {
  try {
    return localStorage.getItem(KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
};

/** Wires the #theme toggle button (dark default, light opt-in). */
export function initTheme(): void {
  const btn = document.querySelector<HTMLButtonElement>("#theme");
  if (!btn) return;
  const sync = (t: Theme) => {
    applyTheme(t);
    btn.setAttribute("aria-pressed", String(t === "light"));
    btn.textContent = t === "light" ? "Dark theme" : "Light theme";
  };
  sync(read());
  btn.addEventListener("click", () => {
    const t = nextTheme(read());
    try {
      localStorage.setItem(KEY, t);
    } catch {
      /* storage blocked: theme just won't persist */
    }
    sync(t);
  });
}

export type SavedBoard = { boardId: string; key: string; name: string };
export const BOARDS_KEY = "bb-boards";

/** Boards saved on this device by the settings page (localStorage only, never sent anywhere). */
export function readBoards(): SavedBoard[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(BOARDS_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (b): b is SavedBoard => !!b && typeof b.boardId === "string" && typeof b.key === "string" && typeof b.name === "string",
    );
  } catch {
    return [];
  }
}

export const boardHref = (b: SavedBoard) => `/board#b=${encodeURIComponent(b.boardId)}&k=${encodeURIComponent(b.key)}`;

/**
 * Self-rescheduling poller. `fn` returns the next delay in ms. Failures back off exponentially from the last good delay
 * (cap 5 min). Paused while the tab is hidden; resumes at once when it is visible again. `onFail` returning false stops it.
 * Returns a cancel function.
 */
export function startPoller(
  fn: () => Promise<number>,
  o: { base?: number; onOk?(): void; onFail?(e: unknown, fails: number): boolean | void } = {},
): () => void {
  let base = o.base ?? DEFAULT_POLL_MS;
  let fails = 0;
  let timer = 0;
  let gen = 0; // bumped per run so a superseded or cancelled run drops its result
  const run = async () => {
    clearTimeout(timer);
    const g = ++gen;
    if (document.hidden) return; // visibilitychange resumes
    let next: number;
    try {
      next = await fn();
      if (g !== gen) return;
      base = next;
      fails = 0;
      o.onOk?.();
    } catch (e) {
      if (g !== gen) return;
      if (o.onFail?.(e, ++fails) === false) return;
      next = Math.min(BACKOFF_CAP_MS, base * 2 ** fails);
    }
    timer = window.setTimeout(() => void run(), next);
  };
  const onVis = () => {
    if (!document.hidden) void run();
  };
  document.addEventListener("visibilitychange", onVis);
  void run();
  return () => {
    gen++;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVis);
  };
}
