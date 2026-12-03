// /board#b=<boardId>&k=<key>: the settings page. The key stays in the hash (never in a query, never in logs) and is sent only as a Bearer header.
import { attribution } from "../../shared/arrivals";
import type { BoardConfig } from "../../shared/types";
import { deleteBoard, getBoard, isApiError, putBoard, rotateKey } from "../api";
import { boardHref, readBoards } from "../common";
import { ask, field, h, sum, toast } from "./dom";
import { mountEditor, type Editor } from "./editor";
import { renderLinks } from "./links";
import { removeBoard, saveBoard } from "./store";
import "../settings.css";

const app = document.getElementById("app")!;
document.getElementById("attr")!.textContent = attribution(Date.now());
const hp = new URLSearchParams(location.hash.slice(1));
const boardId = hp.get("b") ?? "";
let key = hp.get("k") ?? "";
addEventListener("hashchange", () => location.reload());

function problem(title: string, text: string, retry?: () => void) {
  const mine = readBoards();
  app.replaceChildren(
    h("section", { class: "hs-card st-card" },
      h("h2", {}, title), h("p", {}, text),
      h("div", { class: "st-row" },
        retry ? h("button", { class: "hs-btn", type: "button", onclick: retry }, "Try again") : null,
        h("a", { class: retry ? "hs-btn hs-btn--alt" : "hs-btn", href: "/new" }, "Make a new board")),
      mine.length ? h("div", {}, h("p", { class: "st-lbl" }, "Boards on this phone"), ...mine.map((b) => h("p", {}, h("a", { class: "hs-btn hs-btn--alt", href: boardHref(b) }, `Open ${b.name}`)))) : null));
}

async function load() {
  if (!boardId || !key) return problem("This link doesn't work any more", "The key may have been changed, or the link is missing a part. Ask someone at home for the latest settings link.");
  app.replaceChildren(h("p", { role: "status" }, "Loading your board..."));
  try {
    const b = await getBoard(boardId, key);
    start(b.config, b.configVersion, b.displayId);
  } catch (e) {
    if (isApiError(e) && e.status >= 400 && e.status < 500 && e.status !== 429)
      problem("This link doesn't work any more", "The key may have been changed, or the board was deleted. Ask someone at home for the latest settings link.");
    else problem("Can't load your board", isApiError(e) ? e.message : "Check your connection and try again.", () => void load());
  }
}

function start(config: BoardConfig, version0: number, displayId: string) {
  let version = version0;
  let name = config.name;
  saveBoard({ boardId, key, name });
  const mine = readBoards();
  const mount = h("div", { class: "st-editor" });
  const links = h("div", { class: "st-links" });
  const drawLinks = () => renderLinks(links, { name, boardId, key, displayId });
  const switcher = mine.length > 1 ? (() => {
    const sel = h("select", { onchange: () => { const b = mine.find((x) => x.boardId === sel.value); if (b) location.href = boardHref(b); } },
      ...mine.map((b) => h("option", { value: b.boardId }, b.name)));
    sel.value = boardId;
    return field("My boards", sel, "Boards saved on this phone.");
  })() : null;

  async function save(c: BoardConfig) {
    try {
      const r = await putBoard(boardId, key, c, version);
      version = r.configVersion;
      name = c.name;
      saveBoard({ boardId, key, name });
      drawLinks();
      ed.notice(null);
      toast("Saved. Your board updates within a minute.");
    } catch (e) {
      if (!(isApiError(e) && e.status === 409)) throw e;
      const latest = await getBoard(boardId, key);
      ed.notice(h("div", { class: "st-warn", role: "alert" },
        h("strong", {}, "Someone else changed this board just now."),
        h("p", {}, "Nothing of yours is lost yet. Choose what to keep."),
        h("div", { class: "st-row" },
          h("button", { class: "hs-btn", type: "button", onclick: () => { version = latest.configVersion; ed.notice(null); toast("Their changes are replaced. Press Save to confirm."); } }, "Keep my changes"),
          h("button", { class: "hs-btn hs-btn--alt", type: "button", onclick: () => { version = latest.configVersion; name = latest.config.name; ed.setConfig(latest.config); ed.notice(null); } }, "Load their changes"))));
    }
  }
  const danger = h("details", { class: "hs-card st-card st-disc" }, sum("Change key or delete", "Old links stop working"),
    h("p", { class: "st-hint" }, "Changing the key makes a new settings link. Old links and QR codes stop working."),
    h("div", { class: "st-row" },
      h("button", { class: "hs-btn hs-btn--alt", type: "button", onclick: () => void change() }, "Change key"),
      h("button", { class: "hs-btn hs-btn--alt st-danger", type: "button", onclick: () => void del() }, "Delete board")));
  async function change() {
    if (!(await ask({ title: "Change the key?", body: "Your old settings link and any printed QR code will stop working. The display link keeps working.", ok: "Change key" }))) return;
    try {
      key = (await rotateKey(boardId, key)).editKey;
      history.replaceState(null, "", boardHref({ boardId, key, name }));
      saveBoard({ boardId, key, name });
      drawLinks();
      toast("New key made. Use the new link and QR code below.");
      linksBox.open = true;
      links.scrollIntoView();
    } catch (e) {
      toast(isApiError(e) ? e.message : "Couldn't change the key. Try again.");
    }
  }
  async function del() {
    if (!(await ask({ title: "Delete this board?", body: "The display link stops working and everything stored for this board is removed. This can't be undone.", ok: "Delete board", typed: name }))) return;
    try {
      await deleteBoard(boardId, key);
      removeBoard(boardId);
      app.replaceChildren(h("section", { class: "hs-card st-card" }, h("h2", {}, "Board deleted"), h("p", {}, "Its links no longer work."), h("a", { class: "hs-btn", href: "/new" }, "Make a new board")));
    } catch (e) {
      toast(isApiError(e) ? e.message : "Couldn't delete. Try again.");
    }
  }

  const linksBox = h("details", { class: "hs-card st-card st-disc" }, sum("Links and QR code", "Display link, settings link"), links);
  app.replaceChildren(...[switcher, mount, linksBox, danger].filter((x): x is HTMLElement => !!x));
  const ed: Editor = mountEditor(mount, { config, saveLabel: "Save changes", showName: true, displayId, onSave: save });
  drawLinks();
}

void load();
