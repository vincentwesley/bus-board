// Full-screen kiosk: /d?id=<displayId> (tablet board) or &led=1 (LED simulator).
import "../tokens.css";
import "./app.css";
import { sgClock } from "../shared/schedule";
import { MAX_SLEEP_POLL_MS, MIN_POLL_MS, framePollMs } from "../shared/timing";
import { getDisplay, getFrames, isApiError } from "./api";
import { $, mountAttribution, startPoller } from "./common";
import { mountLedSim, mountTabletView, type TabletView } from "./sim";

const q = new URLSearchParams(location.search);
const id = (q.get("id") ?? "").trim();
const led = q.get("led") === "1";
const stage = $("stage");
const banner = $("banner");
const sleepEl = $("sleep");
const sleepText = $("sleep-text");
const sleepClock = $("sleep-clock");
mountAttribution();

function missing() {
  stage.hidden = true;
  sleepEl.hidden = true;
  banner.hidden = true;
  $("missing").hidden = false;
}

// ---- idle cursor, fullscreen, wake lock
let idleT = 0;
const wake = () => {
  document.body.classList.remove("idle");
  clearTimeout(idleT);
  idleT = window.setTimeout(() => document.body.classList.add("idle"), 3000);
};
for (const ev of ["pointermove", "pointerdown", "keydown", "focusin"]) addEventListener(ev, wake);
wake();

const fs = $<HTMLButtonElement>("fs");
if (document.fullscreenEnabled) {
  fs.hidden = false;
  fs.addEventListener("click", () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()));
  document.addEventListener("fullscreenchange", () => (fs.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen"));
}

let lock: WakeLockSentinel | null = null;
async function keepAwake() {
  try {
    if ("wakeLock" in navigator && document.visibilityState === "visible" && !lock) {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => (lock = null));
    }
  } catch {
    /* denied (battery saver, no gesture): the screen may dim, nothing else breaks */
  }
}
document.addEventListener("visibilitychange", () => void keepAwake());
addEventListener("pointerdown", () => void keepAwake());
void keepAwake();

// ---- views
let tablet: TabletView | null = null;
let sim: ReturnType<typeof mountLedSim> | null = null;

function setSleep(until: number | null) {
  stage.hidden = until !== null;
  sleepEl.hidden = until === null;
  if (until !== null) {
    sleepText.textContent = until > 0 ? `Sleeping until ${sgClock(until)}` : "Screen off";
    sleepClock.textContent = sgClock(Date.now());
  }
}
setInterval(() => (sleepClock.textContent = sgClock(Date.now())), 15000);

let lastOk = 0;
let bannerMin = -1;
function showBanner() {
  const min = Math.floor((Date.now() - lastOk) / 60000);
  if (min === bannerMin && !banner.hidden) return;
  bannerMin = min;
  banner.hidden = false;
  banner.textContent = lastOk ? `Offline. Last updated ${min < 1 ? "just now" : `${min} min ago`}. Retrying.` : "Can't reach Bus Board. Retrying.";
}

async function pollTablet(): Promise<number> {
  const p = await getDisplay(id);
  if (!tablet) tablet = mountTabletView(stage, p);
  else tablet.update(p); // also covers configVersion changes: re-render, no reload
  document.title = `${p.boardName} - Bus Board`;
  const off = p.mode === "off" || (p.sleepUntil !== null && p.sleepUntil > p.now);
  setSleep(off ? (p.sleepUntil ?? 0) : null);
  if (p.sleepUntil !== null && p.sleepUntil > p.now) return Math.min(MAX_SLEEP_POLL_MS, p.sleepUntil - p.now + 1000);
  return Math.max(MIN_POLL_MS, p.pollMs);
}

async function pollLed(): Promise<number> {
  const d = await getFrames(id);
  if (!sim) {
    const canvas = document.createElement("canvas");
    canvas.className = "kiosk__led";
    stage.replaceChildren(canvas);
    sim = mountLedSim(canvas);
  }
  sim.show(d, Date.now());
  const off = (d.flags & 2) !== 0 || d.sleepS > 0;
  setSleep(off ? (d.sleepS > 0 ? Date.now() + d.sleepS * 1000 : 0) : null);
  if (d.sleepS > 0) return Math.min(MAX_SLEEP_POLL_MS, d.sleepS * 1000 + 1000);
  return framePollMs(d.pollS);
}

let failing = false;
setInterval(() => failing && showBanner(), 30000);

if (!/^[A-Za-z0-9]{1,32}$/.test(id)) missing();
else
  startPoller(() => (led ? pollLed() : pollTablet()), {
    onOk() {
      failing = false;
      lastOk = Date.now();
      banner.hidden = true;
    },
    onFail(e) {
      if (isApiError(e) && e.status === 404) {
        missing();
        return false;
      }
      failing = true;
      showBanner();
    },
  });
