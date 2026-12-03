// Link cards (display link, settings link + warning, printable QR) shared by /new and /board.
import { renderSVG } from "uqr";
import { boardHref } from "../common";
import { h, toast } from "./dom";

export type LinkInfo = { name: string; boardId: string; key: string; displayId: string };

async function copy(inp: HTMLInputElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(inp.value);
    toast("Link copied.");
  } catch {
    inp.select();
    toast("Press and hold the link, then choose Copy.");
  }
}

function linkRow(o: { title: string; hint: string; url: string; open?: boolean; shareTitle?: string; id: string }): HTMLElement {
  const inp = h("input", { type: "text", readonly: true, value: o.url, id: o.id, class: "st-url", onfocus: () => inp.select() });
  const row = h("div", { class: "st-row" }, h("button", { class: "hs-btn", type: "button", onclick: () => void copy(inp) }, "Copy link"));
  if (typeof navigator.share === "function" && o.shareTitle) {
    const title = o.shareTitle;
    row.append(
      h("button", { class: "hs-btn hs-btn--alt", type: "button", onclick: () => void navigator.share({ title, url: o.url }).catch(() => undefined) }, "Share"),
    );
  }
  if (o.open) row.append(h("a", { class: "hs-btn hs-btn--alt", href: o.url, target: "_blank", rel: "noopener noreferrer" }, "Open it"));
  return h("div", {}, h("label", { for: o.id, class: "st-lbl" }, o.title), h("p", { class: "st-hint" }, o.hint), inp, row);
}

export function qrCard(name: string, settingsUrl: string): HTMLElement {
  const svg = renderSVG(settingsUrl, { ecc: "M", border: 2 });
  const img = h("img", { class: "st-qr", alt: "QR code. Scan it to change the bus board.", width: 220, height: 220, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
  return h(
    "div",
    { class: "st-qrwrap" },
    h("div", { class: "qr-card" }, img, h("p", { class: "qr-card__t" }, "Scan to change the bus board"), h("p", { class: "qr-card__n" }, name)),
    h("p", { class: "st-hint" }, "Stick this on the fridge so anyone at home can change the board. It works like the settings link."),
    h("button", { class: "hs-btn hs-btn--alt", type: "button", onclick: () => window.print() }, "Print QR code"),
  );
}

export function helpTv(): HTMLElement {
  return h(
    "details",
    { class: "st-help" },
    h("summary", {}, "How do I put this on a TV or tablet?"),
    h("p", {}, "Open the display link in the browser on the tablet or TV, then tap Full screen. Keep the screen plugged in so it stays awake."),
    h("p", {}, "No keyboard? Send yourself the display link, or scan it from the tablet. It never needs a password."),
  );
}

export function helpStop(): HTMLElement {
  return h(
    "details",
    { class: "st-help" },
    h("summary", {}, "How do I find my stop number?"),
    h("p", {}, "The bus stop number is the 5-digit code on the sign at the stop. You can also type the road or stop name and pick it from the list."),
    h("p", {}, "Tap Near me to see the stops closest to you. Your location stays on your phone."),
  );
}

export function renderLinks(into: HTMLElement, i: LinkInfo): void {
  const origin = location.origin;
  const displayUrl = `${origin}/d?id=${encodeURIComponent(i.displayId)}`;
  const settingsUrl = origin + boardHref({ boardId: i.boardId, key: i.key, name: i.name });
  into.replaceChildren(
    h(
      "section",
      { class: "hs-card st-card", "aria-labelledby": "lk-d" },
      h("h3", { id: "lk-d" }, "Display link"),
      linkRow({ title: "Open this on the tablet or TV", hint: "This shows the bus times. It cannot change anything, so it is safe to share.", url: displayUrl, open: true, id: "url-display" }),
      helpTv(),
    ),
    h(
      "section",
      { class: "hs-card st-card", "aria-labelledby": "lk-s" },
      h("h3", { id: "lk-s" }, "Settings link"),
      h("div", { class: "st-warn", role: "note" }, h("strong", {}, "Keep this one private."), " Anyone with this link can change your board. Share it only with your household."),
      linkRow({ title: "Use this to change the board later", hint: "Save it in your messages or notes.", url: settingsUrl, shareTitle: "Change our bus board", id: "url-settings" }),
    ),
    h("section", { class: "hs-card st-card", "aria-labelledby": "lk-q" }, h("h3", { id: "lk-q" }, "QR code for settings"), qrCard(i.name, settingsUrl)),
  );
}
