import { MIN_POLL_MS, framePollMs } from "../shared/timing";
import { getDisplay, getFrames } from "./api";
import { $, boardHref, mountAttribution, readBoards, startPoller } from "./common";
import { mountLedSim, mountTabletView, type TabletView } from "./sim";

mountAttribution();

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
let stop = () => {};

async function run(v: "led" | "tablet"): Promise<number> {
  if (v === "led") {
    const d = await getFrames("demo");
    sim.show(d, Date.now());
    return framePollMs(d.pollS);
  }
  const p = await getDisplay("demo");
  if (tablet) tablet.update(p);
  else tablet = mountTabletView(tabEl, p);
  return Math.max(MIN_POLL_MS, p.pollMs);
}

function setView(v: "led" | "tablet") {
  stop();
  led.hidden = v !== "led";
  tabEl.hidden = v !== "tablet";
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === v));
  stop = startPoller(() => run(v), { base: 15000, onOk: () => (err.hidden = true), onFail: () => { err.hidden = false; } }); // first retry after 30 s
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-view]")) b.addEventListener("click", () => setView(b.dataset.view === "tablet" ? "tablet" : "led"));
setView("led");
