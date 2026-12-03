import { applyTheme, nextTheme, type Theme } from "../theme";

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
