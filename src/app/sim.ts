// LED simulator (canvas) and tablet/TV board (HTML). Both draw the same data the hardware gets.
import { minutesText } from "../shared/arrivals";
import type { DecodedFrames } from "../shared/frames";
import type { Bus, DisplayPayload, PlaceView } from "../shared/types";

export function mountLedSim(canvas: HTMLCanvasElement, opts: { scale?: number } = {}): { show(decoded: DecodedFrames, receivedAt: number): void; destroy(): void } {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "LED display preview");
  let dec: DecodedFrames | null = null;
  let at = 0;
  let shown = "";

  // Firmware rule: set 0 now, set 1 after 60 s, set 2 after 120 s; pages step every pageMs.
  const pick = (d: DecodedFrames) => {
    const el = Math.max(0, Date.now() - at);
    return [Math.min(d.sets - 1, Math.floor(el / 60000)), Math.floor(el / Math.max(500, d.pageMs)) % d.pages] as const;
  };

  function paint(d: DecodedFrames, px: Uint8Array) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cssW = opts.scale ? d.width * opts.scale : canvas.clientWidth || d.width * 6;
    const bw = Math.round(cssW * dpr);
    const bh = Math.round(((cssW * d.height) / d.width) * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    if (opts.scale) canvas.style.width = `${cssW}px`;
    canvas.style.aspectRatio = `${d.width} / ${d.height}`;
    canvas.style.setProperty("--ar", String(d.width / d.height));
    ctx!.fillStyle = "#050505";
    ctx!.fillRect(0, 0, bw, bh);
    const cell = bw / d.width;
    const k = Math.max(0.06, d.brightness / 255);
    ctx!.fillStyle = "#1a1a1a"; // unlit LEDs, faintly visible
    ctx!.beginPath();
    for (let i = 0; i < px.length; i++)
      if (!px[i]) {
        const cx = ((i % d.width) + 0.5) * cell;
        const cy = (Math.floor(i / d.width) + 0.5) * cell;
        ctx!.moveTo(cx + cell * 0.34, cy);
        ctx!.arc(cx, cy, cell * 0.34, 0, 6.2832);
      }
    ctx!.fill();
    for (const pass of [0, 1]) // pass 0 = soft glow (static, no animation), pass 1 = LED core
      for (let i = 0; i < px.length; i++) {
        if (!px[i]) continue;
        const [r, g, b] = d.palette[px[i]];
        const cx = ((i % d.width) + 0.5) * cell;
        const cy = (Math.floor(i / d.width) + 0.5) * cell;
        ctx!.fillStyle = pass ? `rgb(${r * k | 0},${g * k | 0},${b * k | 0})` : `rgba(${r},${g},${b},${0.2 * k})`;
        ctx!.beginPath();
        ctx!.arc(cx, cy, cell * (pass ? 0.36 : 0.62), 0, 6.2832);
        ctx!.fill();
      }
  }

  function draw(force = false) {
    if (!dec) return;
    const [s, p] = pick(dec);
    const id = `${s}:${p}`;
    if (!force && id === shown) return;
    shown = id;
    canvas.dataset.page = id; // set:page, lets e2e compare the canvas to the decoded frame
    paint(dec, dec.frames[s][p] ?? dec.frames[s][0]);
  }

  const timer = window.setInterval(() => draw(), 250);
  const ro = opts.scale ? null : new ResizeObserver(() => draw(true));
  ro?.observe(canvas);
  return {
    show(d, receivedAt) {
      dec = d;
      at = receivedAt;
      draw(true);
    },
    destroy() {
      clearInterval(timer);
      ro?.disconnect();
    },
  };
}

// ---------------------------------------------------------------- tablet / TV board

const LOAD: Record<string, string> = { SEA: "Seats available", SDA: "Standing available", LSD: "Limited standing" };
const CROWD: Record<string, string> = { l: "Light crowd", m: "Moderate crowd", h: "Heavy crowd" };
const sgClock = (now: number) => new Date(now + 8 * 3600000).toISOString().slice(11, 16);

function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export type TabletView = { update(payload: DisplayPayload): void; destroy(): void };

export function mountTabletView(el: HTMLElement, payload: DisplayPayload): TabletView {
  let p = payload;
  let offset = p.now - Date.now(); // server clock minus device clock: ETAs are server time
  let mins: { el: HTMLElement; eta: number }[] = [];
  let clockEl: HTMLElement;
  let staleEl: HTMLElement;
  let lastSay = Date.now();
  const board = node("div", "tb__board");
  const live = node("div", "sr-only");
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  el.classList.add("tb");
  el.replaceChildren(board, live);

  const summary = (now: number) =>
    p.places
      .map((pl) =>
        pl.kind === "bus"
          ? `${pl.label}: ` + (pl.error ? "no data" : pl.rows.slice(0, 3).map((r) => (r.next[0] ? `${r.service} ${minutesText(r.next[0].eta, now).replace("Arr", "arriving")}` : `${r.service} none`)).join(", "))
          : `${pl.label}: ${pl.lines.map((l) => `${l.line} ${l.status}`).join(", ")}`,
      )
      .join(". ");

  function placeNode(pl: PlaceView): HTMLElement {
    const sec = node("section", pl.kind === "mrt" ? "tb__place tb__place--mrt" : "tb__place");
    sec.style.setProperty("--n", String(Math.max(1, pl.kind === "mrt" ? pl.lines.length : pl.rows.length))); // row-count weight for the kiosk layout
    sec.append(node("h2", "tb__label", pl.label));
    if (pl.kind === "mrt") {
      for (const l of pl.lines) {
        const row = node("div", `tb__row tb__line tb__line--${l.status}`);
        row.append(node("span", "tb__svc", l.line), node("span", "tb__state", l.status === "normal" ? "Normal service" : l.status === "disrupted" ? l.message || "Disrupted" : "Status unknown"));
        sec.append(row);
      }
      if (pl.crowd !== "NA") sec.append(node("p", "tb__crowd", CROWD[pl.crowd]));
      return sec;
    }
    if (pl.error || !pl.rows.length) {
      sec.append(node("p", "tb__state tb__state--bad", "NO DATA"));
      return sec;
    }
    for (const r of pl.rows) {
      const row = node("div", "tb__row");
      row.append(node("span", "tb__svc", r.service));
      if (r.state === "ok" && r.next.length) {
        const first = node("span", "tb__min");
        mins.push({ el: first, eta: r.next[0].eta });
        const wrap = node("span", "tb__first");
        wrap.append(first);
        const load = (b: Bus) => (LOAD[b.load] ? [node("span", `tb__load tb__load--${b.load.toLowerCase()}`), node("span", "sr-only", LOAD[b.load])] : []);
        wrap.append(...load(r.next[0]));
        const rest = node("span", "tb__rest");
        r.next.slice(1).forEach((b) => {
          const m = node("span", "tb__min2");
          mins.push({ el: m, eta: b.eta });
          rest.append(m);
        });
        row.append(wrap, rest);
      } else row.append(node("span", "tb__state", r.state === "not-operating" ? "Not in operation" : "No est."));
      sec.append(row);
    }
    return sec;
  }

  function build() {
    mins = [];
    el.dataset.tint = p.display.theme;
    el.dataset.places = String(p.places.length);
    el.classList.toggle("tb--dim", p.mode === "dim");
    const head = node("header", "tb__head");
    head.append(node("p", "tb__title", p.setupName || p.boardName));
    clockEl = node("span", "tb__clock");
    staleEl = node("span", "tb__stale");
    head.append(staleEl, clockEl);
    board.replaceChildren(head, ...p.places.map(placeNode));
    tick();
  }

  function tick() {
    const now = Date.now() + offset;
    for (const m of mins) {
      const t = minutesText(m.eta, now);
      if (m.el.textContent !== t) {
        m.el.textContent = t;
        m.el.classList.toggle("is-arr", t === "Arr");
      }
    }
    clockEl.textContent = sgClock(now);
    const age = Math.floor((now - p.fetchedAt) / 60000);
    staleEl.textContent = age >= 2 ? `Updated ${age} min ago` : "";
    if (Date.now() - lastSay >= 60000) {
      lastSay = Date.now();
      const s = summary(now);
      if (live.textContent !== s) live.textContent = s; // polite, at most once a minute
    }
  }

  build();
  live.textContent = summary(Date.now() + offset);
  const timer = window.setInterval(tick, 1000);
  return {
    update(next) {
      p = next;
      offset = p.now - Date.now();
      build();
    },
    destroy() {
      clearInterval(timer);
      el.replaceChildren();
    },
  };
}
