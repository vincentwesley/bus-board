import { attribution } from "../shared/arrivals";
import { getDisplay, getFrames } from "./api";
import { boardHref, readBoards } from "./common";
import { mountLedSim, mountTabletView, type TabletView } from "./sim";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
$("attr").textContent = attribution(Date.now());

const boards = readBoards();
const mine = $("mine");
for (const b of boards.slice(0, 3)) {
  const a = document.createElement("a");
  a.className = "hs-btn hs-btn--alt";
  a.href = boardHref(b);
  a.textContent = boards.length === 1 ? "Open my board" : `Open ${b.name || "board"}`;
  mine.append(a);
}

const led = $<HTMLCanvasElement>("led");
const tabEl = $("tab");
const err = $("demo-err");
const sim = mountLedSim(led);
let tablet: TabletView | null = null;
let view: "led" | "tablet" = "led";
let timer = 0;
let gen = 0;

async function run(v: "led" | "tablet", g: number) {
  let next = 30000;
  try {
    if (v === "led") {
      const d = await getFrames("demo");
      sim.show(d, Date.now());
      next = Math.max(5, d.pollS || 20) * 1000;
    } else {
      const p = await getDisplay("demo");
      if (tablet) tablet.update(p);
      else tablet = mountTabletView(tabEl, p);
      next = Math.max(5000, p.pollMs);
    }
    err.hidden = true;
  } catch {
    err.hidden = false;
  }
  if (g === gen) timer = window.setTimeout(() => void run(v, g), next);
}

function setView(v: "led" | "tablet") {
  view = v;
  clearTimeout(timer);
  led.hidden = v !== "led";
  tabEl.hidden = v !== "tablet";
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === v));
  void run(v, ++gen);
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.addEventListener("click", () => setView(b.dataset.view === "tablet" ? "tablet" : "led"));
setView(view);
