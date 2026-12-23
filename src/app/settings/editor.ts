// The board editor shared by /new and /board: setups, places, schedule, quiet hours, display, live preview.
import { MAX_PLACES, MAX_RULES, MAX_SERVICES, MAX_SETUPS, placesLeft, servicesLeft, validateConfig } from "../../shared/limits";
import { sgClock } from "../../shared/schedule";
import type { BoardConfig, Day, Place, Rule, Setup } from "../../shared/types";
import { getDisplay, getStop, previewFrames, searchStations, type Station, type StopHit, isApiError } from "../api";
import { mountLedSim, mountTabletView, type TabletView } from "../sim";
import { ask, debounce, field, h, keepFocus, sum, uid } from "./dom";
import { helpStop } from "./links";
import { fieldProblems } from "./problems";
import { distText, findStops, loadStops, nearest, ready } from "./stops";

export type EditorOpts = {
  config: BoardConfig;
  saveLabel: string;
  showName?: boolean;
  displayId?: string;
  /** Resolve false when nothing was saved (for example a conflict the user still has to settle); throw on errors. */
  onSave(cfg: BoardConfig): Promise<void | boolean>;
};
export type Editor = {
  getConfig(): BoardConfig;
  setConfig(c: BoardConfig): void;
  notice(el: HTMLElement | null): void;
  /** Forget unsaved changes, so leaving the page no longer asks (the board was deleted). */
  markClean(): void;
};

const DAYS: [Day, string][] = [["wd", "Weekdays"], ["sat", "Saturday"], ["sun", "Sunday"]];
const svcSort = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const newId = () => uid("s").replace("-", ""); // setup ids are 1-12 lowercase letters/digits
// Quiet-hours select: [option value, label, quiet mode (null = never)]
const MODES: [string, string, "dim" | "off" | null][] = [["off", "Never", null], ["dim", "Dim the screen", "dim"], ["screen", "Switch the screen off", "off"]];

type Result = { kind: "bus"; code: string; name: string; road: string; dist?: number } | { kind: "mrt"; code: string; name: string; lines: string[] };

export function mountEditor(root: HTMLElement, opts: EditorOpts): Editor {
  let cfg: BoardConfig = structuredClone(opts.config);
  let curId = cfg.setups.find((s) => s.id === cfg.defaultSetupId)?.id ?? cfg.setups[0].id;
  let tried = false; // after a failed save, inline problems turn red
  const stopInfo = new Map<string, StopHit>();
  const stationInfo = new Map<string, Station>();
  const cur = (): Setup => cfg.setups.find((s) => s.id === curId) ?? cfg.setups[0];

  const tabsEl = h("section", { class: "hs-card st-card", "aria-labelledby": "st-h-setups" });
  const placesEl = h("section", { class: "hs-card st-card", "aria-labelledby": "st-h-places" });
  const addEl = h("section", { class: "hs-card st-card", "aria-labelledby": "st-h-add" });
  const previewEl = h("section", { class: "hs-card st-card", "aria-labelledby": "st-h-prev" });
  const scheduleEl = h("details", { class: "hs-card st-card st-disc" });
  const quietEl = h("details", { class: "hs-card st-card st-disc" });
  const displayEl = h("details", { class: "hs-card st-card st-disc" });
  const noticeEl = h("div", { class: "st-notice" });
  const errEl = h("div", { class: "st-errors", role: "alert" });
  const saveBtn = h("button", { class: "hs-btn st-save__btn", type: "button" }, opts.saveLabel);
  const dirtyEl = h("p", { class: "st-dirty", "aria-live": "polite" });
  const bar = h("div", { class: "st-save" }, noticeEl, errEl, dirtyEl, saveBtn);

  // Unsaved changes: compared with the last saved (or loaded) config. Leaving the page then asks first.
  let savedJson = JSON.stringify(cfg);
  const isDirty = () => JSON.stringify(cfg) !== savedJson;
  const showDirty = () => { dirtyEl.textContent = isDirty() ? "You have unsaved changes." : ""; };
  const markSaved = () => { savedJson = JSON.stringify(cfg); showDirty(); };
  addEventListener("beforeunload", (e) => {
    if (!isDirty()) return;
    e.preventDefault();
    e.returnValue = ""; // older browsers need it set to show the prompt
  });

  // Inline problems: after a failed save, each field that needs fixing says why right under it (aria-invalid,
  // aria-describedby), and the message goes away as soon as it is fixed. Keys come from fieldProblems().
  const inline = new Map<string, { input: HTMLElement; msg: HTMLElement }>();
  function inlineErr(key: string, input: HTMLElement): HTMLElement {
    const msg = h("p", { class: "st-bad", id: uid("err"), hidden: true });
    inline.set(key, { input, msg });
    return msg;
  }
  function paintInline() {
    const probs = tried ? fieldProblems(cfg) : new Map<string, string>();
    for (const [key, { input, msg }] of inline) {
      const text = probs.get(key);
      msg.textContent = text ?? "";
      msg.hidden = !text;
      const ids = (input.getAttribute("aria-describedby") ?? "").split(" ").filter((x) => x && x !== msg.id);
      if (text) { input.setAttribute("aria-invalid", "true"); ids.unshift(msg.id); } else input.removeAttribute("aria-invalid");
      if (ids.length) input.setAttribute("aria-describedby", ids.join(" ")); else input.removeAttribute("aria-describedby");
    }
  }

  // ---------------------------------------------------------------- setups
  function renderTabs() {
    const s = cur();
    const tabs = h("div", { class: "seg st-tabs", role: "group", "aria-label": "Your setups" });
    cfg.setups.forEach((x) =>
      tabs.append(h("button", { type: "button", "aria-pressed": String(x.id === curId), "data-fk": `tab:${x.id}`, onclick: () => { curId = x.id; renderAll(); } }, x.name || "Untitled")),
    );
    const nameIn = h("input", { type: "text", maxLength: 24, value: s.name, autocomplete: "off", "data-fk": `setupname:${s.id}`, oninput: () => { s.name = nameIn.value; changed(false); } });
    nameIn.addEventListener("change", () => keepFocus(renderTabs));
    for (const k of [...inline.keys()]) if (k.startsWith("setup:")) inline.delete(k);
    const nameErr = inlineErr(`setup:${s.id}`, nameIn);
    const full = cfg.setups.length >= MAX_SETUPS;
    const del = h("button", { class: "hs-btn hs-btn--alt", type: "button", disabled: cfg.setups.length < 2, onclick: () => void removeSetup() }, "Delete this setup");
    tabsEl.replaceChildren(
      h("h2", { id: "st-h-setups" }, "Setups"),
      h("p", { class: "st-hint" }, "A setup is a list of stops, for example \"Morning\" for the school run and \"Evening\" for the way home. Most boards only need one."),
      tabs,
      field("Name of this setup", nameIn),
      nameErr,
      h("div", { class: "st-row" },
        h("button", { class: "hs-btn hs-btn--alt", type: "button", disabled: full, onclick: () => addSetup(false) }, "Add a setup"),
        h("button", { class: "hs-btn hs-btn--alt", type: "button", disabled: full, onclick: () => addSetup(true) }, "Copy this setup"),
        del,
      ),
      full ? h("p", { class: "st-hint" }, `You have ${MAX_SETUPS} setups, which is the most a board can hold.`) : "",
    );
  }
  function addSetup(copy: boolean) {
    const base = cur();
    const s: Setup = copy
      ? { ...structuredClone(base), id: newId(), name: `${base.name} 2`.slice(0, 24) }
      : { id: newId(), name: `Setup ${cfg.setups.length + 1}`, places: [] };
    cfg.setups.push(s);
    curId = s.id;
    changed();
  }
  async function removeSetup() {
    const s = cur();
    if (!(await ask({ title: `Delete "${s.name}"?`, body: "Its stops and any time rules that use it are removed. You can still undo by not saving.", ok: "Delete setup" }))) return;
    cfg.setups = cfg.setups.filter((x) => x.id !== s.id);
    cfg.rules = cfg.rules.filter((r) => r.setupId !== s.id);
    if (cfg.override?.setupId === s.id) cfg.override = null;
    if (cfg.defaultSetupId === s.id) cfg.defaultSetupId = cfg.setups[0].id;
    curId = cfg.defaultSetupId;
    changed();
  }

  // ---------------------------------------------------------------- places
  const stopName = (code: string) => stopInfo.get(code)?.name ?? `Stop ${code}`;
  function ensureInfo(p: Place) {
    if (p.kind === "bus" && !stopInfo.has(p.code)) {
      stopInfo.set(p.code, { code: p.code, name: `Stop ${p.code}`, road: "", lat: 0, lon: 0, services: [] }); // placeholder, no refetch loop
      getStop(p.code).then((s) => { stopInfo.set(p.code, s); keepFocus(renderPlaces); }).catch(() => undefined);
    }
    if (p.kind === "mrt" && !stationInfo.has(p.code)) {
      stationInfo.set(p.code, { code: p.code, name: p.code, lines: [] });
      searchStations(p.code).then((r) => { const s = r.find((x) => x.code === p.code); if (s) { stationInfo.set(p.code, s); keepFocus(renderPlaces); } }).catch(() => undefined);
    }
  }
  function move(i: number, d: number) {
    const ps = cur().places;
    [ps[i], ps[i + d]] = [ps[i + d], ps[i]];
    changed();
  }
  const meter = h("p", { class: "st-meter", role: "status", "aria-live": "polite" });
  function renderPlaces() {
    const s = cur();
    meter.textContent = `${s.places.length} of ${MAX_PLACES} stops · ${servicesLeft(s)} of ${MAX_SERVICES} services left`;
    const list = h("div", { class: "st-places" });
    s.places.forEach((p, i) => {
      ensureInfo(p);
      const name = p.kind === "bus" ? stopName(p.code) : (stationInfo.get(p.code)?.name ?? p.code);
      const card = h("article", { class: "st-place" });
      const head = h("div", { class: "st-place__head" },
        h("div", {}, h("h3", {}, name), h("p", { class: "st-hint" }, p.kind === "bus" ? `Bus stop ${p.code}${stopInfo.get(p.code)?.road ? ` \u00b7 ${stopInfo.get(p.code)?.road}` : ""}` : "MRT station")),
        h("div", { class: "st-row st-row--tight" },
          h("button", { class: "st-ico", type: "button", "aria-label": `Move ${name} up`, disabled: i === 0, "data-fk": `up:${p.code}`, onclick: () => move(i, -1) }, "\u2191"),
          h("button", { class: "st-ico", type: "button", "aria-label": `Move ${name} down`, disabled: i === s.places.length - 1, "data-fk": `dn:${p.code}`, onclick: () => move(i, 1) }, "\u2193"),
          h("button", { class: "st-ico", type: "button", "aria-label": `Remove ${name}`, onclick: () => { s.places.splice(i, 1); changed(); } }, "\u00d7")));
      const lab = h("input", { type: "text", maxLength: 16, value: p.label ?? "", placeholder: name.slice(0, 16), autocomplete: "off",
        oninput: () => { if (lab.value.trim()) p.label = lab.value; else delete p.label; changed(false); } });
      card.append(head, field("Short name shown on the board (optional)", lab, "Up to 16 letters, like \"School\" or \"Work\"."));
      if (p.kind === "bus") {
        const all = [...new Set([...(stopInfo.get(p.code)?.services ?? []), ...p.services])].sort(svcSort);
        const chips = h("div", { class: "st-chips", role: "group", "aria-label": `Buses at ${name}` });
        const left = servicesLeft(s);
        for (const sv of all) {
          const on = p.services.includes(sv);
          chips.append(h("button", { class: "st-chip", type: "button", "aria-pressed": String(on), disabled: !on && left <= 0, "data-fk": `chip:${p.code}:${sv}`,
            onclick: () => { p.services = on ? p.services.filter((x) => x !== sv) : [...p.services, sv].sort(svcSort); changed(); } }, sv));
        }
        card.append(h("p", { class: "st-lbl" }, "Which buses do you want?"), all.length ? chips : h("p", { class: "st-hint" }, "Loading the buses for this stop..."));
        if (left <= 0) card.append(h("p", { class: "st-hint" }, `Limit reached: remove a service first (${MAX_SERVICES} is the most one setup can show).`));
        if (!p.services.length) card.append(h("p", { class: tried ? "st-bad" : "st-hint" }, "Pick at least one bus for this stop."));
      } else {
        const lines = stationInfo.get(p.code)?.lines ?? [];
        card.append(h("p", { class: "st-hint" }, `Shows train status and crowding${lines.length ? ` for ${lines.join(", ")}` : ""}. Uses no bus slots.`));
      }
      list.append(card);
    });
    placesEl.replaceChildren(h("h2", { id: "st-h-places" }, `Stops in "${s.name || "this setup"}"`), meter,
      s.places.length ? list : h("p", { class: tried ? "st-bad" : "st-empty" }, "No stops yet. Search below for the bus stop near you."));
  }

  // ---------------------------------------------------------------- add a stop
  let results: Result[] = [];
  let seq = 0;
  const statusEl = h("p", { class: "st-hint", role: "status", "aria-live": "polite" });
  const resultsEl = h("ul", { class: "st-results" });
  const search = h("input", { type: "search", maxLength: 40, autocomplete: "off", placeholder: "Road, stop name, 5-digit number or station", enterkeyhint: "search" });
  const nearBtn = h("button", { class: "hs-btn hs-btn--alt", type: "button", onclick: () => void nearMe() }, "Near me");
  const nearNote = h("p", { class: "st-hint" }, "Your location stays on your phone.");

  function renderResults() {
    const full = placesLeft(cur()) <= 0;
    resultsEl.replaceChildren(...results.map((r) => {
      const added = cur().places.some((p) => p.kind === r.kind && p.code === r.code);
      const sub = r.kind === "bus" ? `Stop ${r.code} \u00b7 ${r.road}${r.dist !== undefined ? ` \u00b7 ${distText(r.dist)} away` : ""}` : `MRT station ${r.code} \u00b7 ${r.lines.join(", ")}`;
      const b = h("button", { class: "hs-btn hs-btn--alt", type: "button", disabled: added || full, "aria-label": `${added ? "Added" : "Add"} ${r.name}`, onclick: () => void addResult(r) }, added ? "Added" : "Add");
      return h("li", { class: "st-result" }, h("div", {}, h("strong", {}, r.name), h("p", { class: "st-hint" }, sub)), b);
    }));
    if (full) statusEl.textContent = `You have ${MAX_PLACES} stops. Remove one to add another.`;
  }
  async function addResult(r: Result) {
    const s = cur();
    if (placesLeft(s) <= 0 || s.places.some((p) => p.kind === r.kind && p.code === r.code)) return;
    if (r.kind === "bus") {
      try { stopInfo.set(r.code, await getStop(r.code)); } catch { statusEl.textContent = "Couldn't load that stop. Check the number and try again."; return; }
      s.places.push({ kind: "bus", code: r.code, services: [] });
    } else {
      stationInfo.set(r.code, { code: r.code, name: r.name, lines: r.lines });
      s.places.push({ kind: "mrt", code: r.code });
    }
    statusEl.textContent = r.kind === "bus" ? `Added ${r.name}. Now pick the buses you want.` : `Added ${r.name}.`;
    changed();
    document.querySelector<HTMLElement>(`[data-fk^="chip:${r.code}:"]`)?.focus();
  }
  async function runSearch(q: string) {
    const my = ++seq;
    q = q.trim();
    if (!q || (!/^\d{5}$/.test(q) && q.length < 2)) { results = []; renderResults(); statusEl.textContent = q ? "Type at least 2 letters, or the 5-digit stop number." : ""; return; }
    statusEl.textContent = "Searching...";
    const digits = /^\d{5}$/.test(q);
    try {
      const [stops, stations] = await Promise.all([findStops(q), digits ? Promise.resolve([] as Station[]) : searchStations(q).catch(() => [] as Station[])]);
      if (my !== seq) return;
      results = [
        ...stops.rows.map((s): Result => ({ kind: "bus", code: s.code, name: s.name, road: s.road })),
        ...stations.slice(0, 6).map((s): Result => ({ kind: "mrt", code: s.code, name: s.name, lines: s.lines })),
      ];
      if (digits && !results.length) {
        // A brand new stop may not be in the list yet: try it directly.
        try { const s = await getStop(q); if (my === seq) { stopInfo.set(s.code, s); results = [{ kind: "bus", code: s.code, name: s.name, road: s.road }]; } } catch { /* none */ }
      }
      statusEl.textContent = results.length ? `${results.length} found.` : `Nothing found for "${q}". Check the spelling or try the 5-digit number on the stop sign.`;
      if (stops.listLoading) statusEl.textContent += " The full stop list is still loading (first day only). You can add a stop by its 5-digit code.";
      renderResults();
    } catch (e) {
      if (my === seq) statusEl.textContent = isApiError(e) ? e.message : "Search didn't work. Try again.";
    }
  }
  const searchSoon = debounce((q: string) => void runSearch(q), 300);
  search.addEventListener("input", () => searchSoon(search.value));
  search.addEventListener("focus", () => void loadStops().catch(() => undefined), { once: true });

  function disableNear() {
    nearBtn.hidden = true;
    nearNote.textContent = "Near me will work after the stop list loads (weekly).";
  }
  async function nearMe() {
    if (!("geolocation" in navigator)) { statusEl.textContent = "This browser can't share its location. Search by name or stop number instead."; return; }
    statusEl.textContent = "Finding where you are...";
    try {
      const l = await loadStops();
      if (!ready(l)) { disableNear(); statusEl.textContent = ""; return; }
      const pos = await new Promise<GeolocationPosition>((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 15000, maximumAge: 60000 }));
      seq++;
      results = nearest(l.stops, pos.coords.latitude, pos.coords.longitude).map((s): Result => ({ kind: "bus", code: s.code, name: s.name, road: s.road, dist: s.dist }));
      statusEl.textContent = `${results.length} stops closest to you.`;
      renderResults();
    } catch (e) {
      const code = (e as GeolocationPositionError)?.code;
      statusEl.textContent = code === 1 ? "Location is switched off for this site. Allow it in your browser settings, or search by name." : "Couldn't find your location. Search by name or stop number instead.";
    }
  }
  function renderAdd() {
    addEl.replaceChildren(h("h2", { id: "st-h-add" }, "Add a stop"), field("Find a bus stop or MRT station", search, "The bus stop number is the 5-digit code on the stop's sign."),
      h("div", { class: "st-row" }, nearBtn), nearNote, statusEl, resultsEl, helpStop());
    loadStops().then((l) => { if (!ready(l)) disableNear(); }).catch(() => undefined);
    renderResults();
  }

  // ---------------------------------------------------------------- schedule / quiet / display
  const timeIn = (v: string, label: string, set: (t: string) => void) =>
    h("input", { type: "time", value: v, required: true, "aria-label": label, oninput: (e: Event) => { const t = (e.target as HTMLInputElement).value; if (t) { set(t); changed(false); } } });
  function renderSchedule() {
    const s = cur();
    const mine = cfg.rules.filter((r) => r.setupId === s.id);
    const isDef = cfg.defaultSetupId === s.id;
    const ov = cfg.override?.setupId === s.id && cfg.override.until > Date.now() ? cfg.override : null;
    for (const k of [...inline.keys()]) if (k.startsWith("rule:")) inline.delete(k);
    const ruleEls = mine.map((r) => {
      const days = h("div", { class: "st-days", role: "group", "aria-label": "Days" });
      const daysErr = inlineErr(`rule:${cfg.rules.indexOf(r)}`, days);
      for (const [d, label] of DAYS) {
        const cb = h("input", { type: "checkbox", checked: r.days.includes(d), onchange: () => { r.days = DAYS.map(([x]) => x).filter((x) => (x === d ? cb.checked : r.days.includes(x))); changed(false); } });
        days.append(h("label", { class: "st-check" }, cb, h("span", {}, label)));
      }
      return h("div", { class: "st-rule" }, days, daysErr,
        h("div", { class: "st-times" }, h("span", {}, "From"), timeIn(r.start, "From time", (t) => (r.start = t)), h("span", {}, "to"), timeIn(r.end, "To time", (t) => (r.end = t))),
        h("button", { class: "hs-btn hs-btn--alt", type: "button", onclick: () => { cfg.rules = cfg.rules.filter((x) => x !== r); changed(); } }, "Remove"));
    });
    scheduleEl.replaceChildren(
      sum("When should this setup show?", `${isDef ? "Default setup" : "Not the default"}${mine.length ? ` · ${mine.length} time${mine.length > 1 ? "s" : ""}` : ""}`),
      h("p", { class: "st-hint" }, "Times are Singapore time. If no time matches, the board shows its default setup."),
      isDef ? h("p", { class: "st-ok" }, "This is the default setup. It shows whenever no time below matches.") : h("button", { class: "hs-btn hs-btn--alt", type: "button", onclick: () => { cfg.defaultSetupId = s.id; changed(); } }, "Show this when no time matches"),
      ruleEls.length ? h("div", {}, ...ruleEls) : h("p", { class: "st-empty" }, "No times yet. Add one, like weekdays 7:00 to 9:00."),
      h("button", { class: "hs-btn hs-btn--alt", type: "button", disabled: cfg.rules.length >= MAX_RULES, onclick: () => { cfg.rules.push({ setupId: s.id, days: ["wd"], start: "07:00", end: "09:00" } satisfies Rule); changed(); } }, "Add a time"),
      ov ? h("p", { class: "st-ok" }, `Showing this setup until ${sgClock(ov.until)} (Singapore time).`) : "",
      h("div", { class: "st-row" },
        h("button", { class: "hs-btn hs-btn--alt", type: "button", onclick: () => { cfg.override = { setupId: s.id, until: Date.now() + 2 * 3600000 }; changed(); } }, "Show now for 2 hours"),
        ov ? h("button", { class: "hs-btn hs-btn--alt", type: "button", onclick: () => { cfg.override = null; changed(); } }, "Go back to the schedule") : null),
      h("p", { class: "st-hint" }, "Changes apply when you save."),
    );
  }
  function renderQuiet() {
    const q = cfg.quiet;
    const sel = h("select", { onchange: () => { const mode = MODES.find((m) => m[0] === sel.value)?.[2]; cfg.quiet = mode ? { start: q?.start ?? "23:00", end: q?.end ?? "06:00", mode } : null; changed(); } },
      ...MODES.map(([value, label]) => h("option", { value }, label)));
    sel.value = MODES.find((m) => m[2] === (q?.mode ?? null))![0];
    quietEl.replaceChildren(sum("Quiet hours", !q ? "Never" : `${q.mode === "dim" ? "Dim" : "Screen off"} ${q.start}-${q.end}`), field("At night, the board should", sel, "Good for a bedroom or hallway."),
      q ? h("div", { class: "st-times" }, h("span", {}, "From"), timeIn(q.start, "Quiet from", (t) => (q.start = t)), h("span", {}, "to"), timeIn(q.end, "Quiet until", (t) => (q.end = t))) : "");
  }
  function radios<T extends string | number>(name: string, label: string, cur: T, opts: [T, string][], set: (v: T) => void, hint?: string) {
    const g = h("fieldset", { class: "st-radios" }, h("legend", {}, label));
    for (const [v, t] of opts) {
      const r = h("input", { type: "radio", name, checked: v === cur, onchange: () => { set(v); changed(); } });
      g.append(h("label", { class: "st-check" }, r, h("span", {}, t)));
    }
    if (hint) g.append(h("p", { class: "st-hint" }, hint));
    return g;
  }
  function renderDisplay() {
    const d = cfg.display;
    const br = h("input", { type: "range", min: 10, max: 100, step: 5, value: String(d.brightness), "aria-describedby": "st-br-v" });
    const out = h("output", { id: "st-br-v", for: "st-br" }, `${d.brightness}%`);
    br.id = "st-br";
    br.addEventListener("input", () => { d.brightness = Number(br.value); out.textContent = `${d.brightness}%`; changed(false); });
    displayEl.replaceChildren(sum("How it looks", `${d.width === 64 ? "1 panel" : "2 panels"}, ${d.size === "large" ? "Large" : "Normal"}, ${d.theme[0].toUpperCase()}${d.theme.slice(1)}`),
      radios("w", "Screen size", d.width, [[64, "One panel (64 wide)"], [128, "Two panels (128 wide)"]], (v) => (d.width = v)),
      radios("sz", "Text size", d.size, [["normal", "Normal"], ["large", "Large"]], (v) => (d.size = v), "Large is easier to read from 5 m."),
      radios("th", "Colour", d.theme, [["amber", "Amber"], ["white", "White"], ["mint", "Mint"]], (v) => (d.theme = v)),
      h("div", { class: "st-field" }, h("label", { for: "st-br" }, "Brightness"), br, out));
  }

  // ---------------------------------------------------------------- preview
  const led = h("canvas", { class: "demo__led", width: 640, height: 320 });
  const tabEl = h("div", { class: "demo__tab", tabindex: "0", "aria-label": "Saved board on a tablet", hidden: true });
  const tagEl = h("p", { class: "st-hint", role: "status", "aria-live": "polite" }, "Loading preview...");
  const sim = mountLedSim(led);
  let tablet: TabletView | null = null;
  let view: "led" | "tablet" = "led";
  async function refreshPreview() {
    try {
      if (view === "tablet" && opts.displayId) {
        const p = await getDisplay(opts.displayId);
        if (tablet) tablet.update(p); else tablet = mountTabletView(tabEl, p);
        tagEl.textContent = p.demo ? "Saved board (demo data)" : "Saved board with live data";
        return;
      }
      const s = cur();
      const places = s.places.filter((p) => p.kind === "mrt" || p.services.length);
      if (!places.length) { tagEl.textContent = "Add a stop and pick its buses to see a preview."; return; }
      const d = await previewFrames({ ...s, places }, cfg.display);
      sim.show(d, Date.now());
      tagEl.textContent = d.flags & 1 ? "Preview (demo data)" : "Preview with live data";
    } catch {
      tagEl.textContent = "The preview isn't available right now. Your changes are still kept.";
    }
  }
  const previewSoon = debounce(() => void refreshPreview(), 800);
  window.setInterval(() => { if (!document.hidden) void refreshPreview(); }, 60000);
  function setView(v: "led" | "tablet") {
    view = v;
    led.hidden = v !== "led";
    tabEl.hidden = v !== "tablet";
    renderPreviewHead();
    void refreshPreview();
  }
  const headEl = h("div", {});
  function renderPreviewHead() {
    headEl.replaceChildren(opts.displayId ? h("div", { class: "seg", role: "group", "aria-label": "Preview style" },
      h("button", { type: "button", "aria-pressed": String(view === "led"), onclick: () => setView("led") }, "LED panel"),
      h("button", { type: "button", "aria-pressed": String(view === "tablet"), onclick: () => setView("tablet") }, "Tablet (saved)")) : "");
  }
  previewEl.append(h("h2", { id: "st-h-prev" }, "Preview"), headEl, h("div", { class: "demo__bezel" }, led, tabEl), tagEl);
  renderPreviewHead();

  // ---------------------------------------------------------------- save
  function changed(re = true) {
    errEl.replaceChildren();
    showDirty();
    if (re) renderAll(); // text inputs pass false: re-rendering would steal focus
    else paintInline();
    previewSoon();
  }
  function renderAll() {
    keepFocus(() => { renderTabs(); renderPlaces(); renderSchedule(); renderQuiet(); renderDisplay(); renderResults(); });
    paintInline();
  }
  function problems(): string[] {
    const v = validateConfig(cfg);
    const out = v.ok ? [] : [...v.errors];
    for (const s of cfg.setups) if (!s.places.length) out.push(`"${s.name || "Untitled"}" has no stops yet. Add at least one.`);
    return out;
  }
  saveBtn.addEventListener("click", async () => {
    const errs = problems();
    if (errs.length) {
      tried = true;
      errEl.replaceChildren(h("p", {}, "Please fix this before saving:"), h("ul", {}, ...errs.map((e) => h("li", {}, e))));
      renderAll();
      if ([...fieldProblems(cfg).keys()].some((k) => k.startsWith("rule:"))) scheduleEl.open = true; // show the time that needs days
      errEl.scrollIntoView({ block: "nearest" });
      return;
    }
    tried = false;
    errEl.replaceChildren(); // an earlier failed save's message is out of date now
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving...";
    try {
      const sent = JSON.stringify(cfg);
      if ((await opts.onSave(structuredClone(cfg))) !== false) { savedJson = sent; showDirty(); }
    } catch (e) {
      errEl.replaceChildren(h("p", {}, isApiError(e) ? e.message : "Couldn't save. Check your connection and try again."));
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = opts.saveLabel;
    }
  });

  const nameIn = h("input", { type: "text", maxLength: 24, value: cfg.name, autocomplete: "off", oninput: () => { cfg.name = nameIn.value; showDirty(); paintInline(); } });
  const boardNameErr = opts.showName ? inlineErr("board", nameIn) : null;
  root.replaceChildren(...[opts.showName ? h("section", { class: "hs-card st-card" }, field("Board name", nameIn), boardNameErr) : null, tabsEl, placesEl, addEl, previewEl, scheduleEl, quietEl, displayEl, bar].filter((x): x is HTMLElement => !!x));
  renderAdd();
  renderAll();
  void refreshPreview();

  return {
    getConfig: () => structuredClone(cfg),
    setConfig(c) {
      cfg = structuredClone(c);
      nameIn.value = cfg.name;
      curId = cfg.setups.find((s) => s.id === cfg.defaultSetupId)?.id ?? cfg.setups[0].id;
      errEl.replaceChildren();
      renderAll();
      previewSoon();
      markSaved(); // what the server holds now
    },
    notice(el) { noticeEl.replaceChildren(...(el ? [el] : [])); },
    markClean: markSaved,
  };
}
