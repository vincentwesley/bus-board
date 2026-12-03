import type { BoardConfig, Setup } from "./types";

export const MAX_PLACES = 4;
export const MAX_SERVICES = 10;
export const MAX_SETUPS = 5;
export const MAX_RULES = 10;

export const servicesLeft = (s: Setup): number =>
  MAX_SERVICES - s.places.reduce((n, p) => n + (p.kind === "bus" ? p.services.length : 0), 0);
export const placesLeft = (s: Setup): number => MAX_PLACES - s.places.length;

export function defaultConfig(): BoardConfig {
  return {
    v: 1,
    name: "Home",
    setups: [{ id: "home", name: "Home", places: [] }],
    defaultSetupId: "home",
    rules: [],
    override: null,
    quiet: null,
    display: { width: 64, size: "normal", theme: "amber", brightness: 100 },
  };
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAYS = ["wd", "sat", "sun"];

export function validateConfig(c: unknown): { ok: true; config: BoardConfig } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const err = (m: string) => errors.push(m);
  const keys = (o: Obj, allowed: string[], where: string) => {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) err(`${where}: unknown field "${k}"`);
  };
  const str = (v: unknown, max: number, where: string): v is string => {
    if (typeof v !== "string" || v.trim() === "") return err(`${where} is required`), false;
    if (v.length > max) return err(`${where} is too long (max ${max} characters)`), false;
    return true;
  };

  if (!isObj(c)) return { ok: false, errors: ["Config must be an object"] };
  keys(c, ["v", "name", "setups", "defaultSetupId", "rules", "override", "quiet", "display"], "Config");
  if (c.v !== 1) err("Config version must be 1");
  str(c.name, 24, "Board name");

  const ids = new Set<string>();
  if (!Array.isArray(c.setups) || c.setups.length < 1) err("Add at least one setup");
  else {
    if (c.setups.length > MAX_SETUPS) err(`${c.setups.length} setups, the limit is ${MAX_SETUPS}`);
    c.setups.forEach((s: unknown, i) => {
      const w0 = `Setup ${i + 1}`;
      if (!isObj(s)) return err(`${w0} must be an object`);
      keys(s, ["id", "name", "places"], w0);
      if (typeof s.id !== "string" || !/^[a-z0-9]{1,12}$/.test(s.id)) err(`${w0}: id must be 1-12 lowercase letters or digits`);
      else if (ids.has(s.id)) err(`${w0}: duplicate setup id "${s.id}"`);
      else ids.add(s.id);
      const nameOk = str(s.name, 24, `${w0} name`);
      const w = nameOk ? (s.name as string) : w0;
      if (!Array.isArray(s.places)) return err(`${w}: places must be a list`);
      if (s.places.length > MAX_PLACES) err(`${w}: ${s.places.length} places chosen, the limit is ${MAX_PLACES}`);
      const seen = new Set<string>();
      let services = 0;
      s.places.forEach((p: unknown, j) => {
        const pw = `${w}, place ${j + 1}`;
        if (!isObj(p)) return err(`${pw} must be an object`);
        if (p.kind !== "bus" && p.kind !== "mrt") return err(`${pw}: kind must be "bus" or "mrt"`);
        keys(p, p.kind === "bus" ? ["kind", "code", "label", "services"] : ["kind", "code", "label"], pw);
        const re = p.kind === "bus" ? /^\d{5}$/ : /^[A-Z]{2,3}\d{0,2}$/;
        if (typeof p.code !== "string" || !re.test(p.code))
          err(`${pw}: ${p.kind === "bus" ? "bus stop code must be 5 digits" : 'station code looks like "EW13"'}`);
        else if (seen.has(`${p.kind}${p.code}`)) err(`${w}: ${p.code} is added twice`);
        else seen.add(`${p.kind}${p.code}`);
        if (p.label !== undefined && (typeof p.label !== "string" || p.label.length > 16)) err(`${pw}: label must be at most 16 characters`);
        if (p.kind === "bus") {
          if (!Array.isArray(p.services) || p.services.length < 1) return err(`${pw}: choose at least one bus service`);
          const sv = new Set<string>();
          for (const x of p.services) {
            if (typeof x !== "string" || !/^[0-9A-Za-z]{1,5}$/.test(x)) err(`${pw}: "${String(x)}" is not a valid service number`);
            else if (sv.has(x)) err(`${pw}: service ${x} is added twice`);
            else sv.add(x);
          }
          services += p.services.length;
        }
      });
      if (services > MAX_SERVICES) err(`${w}: ${services} services chosen, the limit is ${MAX_SERVICES}`);
    });
  }

  if (typeof c.defaultSetupId !== "string" || !ids.has(c.defaultSetupId)) err("Default setup does not exist");

  if (!Array.isArray(c.rules)) err("Rules must be a list");
  else {
    if (c.rules.length > MAX_RULES) err(`${c.rules.length} rules, the limit is ${MAX_RULES}`);
    c.rules.forEach((r: unknown, i) => {
      const w = `Rule ${i + 1}`;
      if (!isObj(r)) return err(`${w} must be an object`);
      keys(r, ["setupId", "days", "start", "end"], w);
      if (typeof r.setupId !== "string" || !ids.has(r.setupId)) err(`${w}: setup does not exist`);
      if (!Array.isArray(r.days) || r.days.length < 1 || r.days.some((d) => !DAYS.includes(d as string))) err(`${w}: pick days (wd, sat, sun)`);
      for (const k of ["start", "end"] as const) if (typeof r[k] !== "string" || !HHMM.test(r[k])) err(`${w}: ${k} must be HH:MM`);
    });
  }

  if (c.override !== null) {
    if (!isObj(c.override)) err("Override must be null or an object");
    else {
      keys(c.override, ["setupId", "until"], "Override");
      if (typeof c.override.setupId !== "string" || !ids.has(c.override.setupId)) err("Override: setup does not exist");
      if (typeof c.override.until !== "number" || !Number.isFinite(c.override.until)) err("Override: until must be a time");
    }
  }

  if (c.quiet !== null) {
    if (!isObj(c.quiet)) err("Quiet hours must be null or an object");
    else {
      keys(c.quiet, ["start", "end", "mode"], "Quiet hours");
      for (const k of ["start", "end"] as const) if (typeof c.quiet[k] !== "string" || !HHMM.test(c.quiet[k])) err(`Quiet hours: ${k} must be HH:MM`);
      if (c.quiet.mode !== "dim" && c.quiet.mode !== "off") err('Quiet hours: mode must be "dim" or "off"');
    }
  }

  const d = c.display;
  if (!isObj(d)) err("Display settings are required");
  else {
    keys(d, ["width", "size", "theme", "brightness"], "Display");
    if (d.width !== 64 && d.width !== 128) err("Display width must be 64 or 128");
    if (d.size === undefined) d.size = "normal";
    if (d.size !== "normal" && d.size !== "large") err('Display size must be "normal" or "large"');
    if (d.theme !== "amber" && d.theme !== "white" && d.theme !== "mint") err("Theme must be amber, white or mint");
    if (typeof d.brightness !== "number" || !Number.isInteger(d.brightness) || d.brightness < 10 || d.brightness > 100) err("Brightness must be 10 to 100");
  }

  return errors.length ? { ok: false, errors } : { ok: true, config: c as unknown as BoardConfig };
}
