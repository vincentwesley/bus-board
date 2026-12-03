// Shared types (browser + Worker). Contract: docs/ARCHITECTURE.md
export type Day = "wd" | "sat" | "sun";
export type BusPlace = { kind: "bus"; code: string; label?: string; services: string[] };
export type MrtPlace = { kind: "mrt"; code: string; label?: string };
export type Place = BusPlace | MrtPlace;
export type Setup = { id: string; name: string; places: Place[] };
export type Rule = { setupId: string; days: Day[]; start: string; end: string };
export type Quiet = { start: string; end: string; mode: "dim" | "off" } | null;
export type Theme = "amber" | "white" | "mint";
export type DisplaySettings = { width: 64 | 128; size: "normal" | "large"; theme: Theme; brightness: number };
export type BoardConfig = {
  v: 1;
  name: string;
  setups: Setup[];
  defaultSetupId: string;
  rules: Rule[];
  override: { setupId: string; until: number } | null;
  quiet: Quiet;
  display: DisplaySettings;
};

export type Bus = {
  eta: number; // epoch ms
  monitored: boolean;
  load: "SEA" | "SDA" | "LSD" | "";
  type: "SD" | "DD" | "BD" | "";
  wab: boolean;
};
export type ServiceArrival = { service: string; operator: string; next: Bus[] };
export type RouteWindow = { first: string; last: string }; // "HHMM"; "-" or "" = unknown
export type RouteTimes = Record<Day, RouteWindow | null>;

export type BusRow = { service: string; state: "ok" | "no-est" | "not-operating"; next: Bus[] };
export type PlaceView =
  | { kind: "bus"; code: string; label: string; rows: BusRow[]; error?: "unavailable" }
  | {
      kind: "mrt";
      code: string;
      label: string;
      lines: { line: string; status: "normal" | "disrupted" | "unknown"; message?: string }[];
      crowd: "l" | "m" | "h" | "NA";
    };
export type DisplayPayload = {
  now: number;
  fetchedAt: number;
  pollMs: number;
  sleepUntil: number | null;
  configVersion: number;
  mode: "on" | "dim" | "off";
  boardName: string;
  setupName: string;
  demo: boolean;
  display: DisplaySettings;
  places: PlaceView[];
  attribution: string;
};
