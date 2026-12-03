// /new: name the board, set up the first stops, create it, then show the links.
import { attribution } from "../../shared/arrivals";
import { defaultConfig } from "../../shared/limits";
import { createBoard } from "../api";
import { saveBoard } from "./store";
import { field, h } from "./dom";
import { mountEditor } from "./editor";
import { renderLinks } from "./links";
import "../settings.css";

const app = document.getElementById("app")!;
document.getElementById("attr")!.textContent = attribution(Date.now());

const cfg = defaultConfig();
cfg.setups[0].name = "Main";

function step1() {
  const name = h("input", { type: "text", maxLength: 24, value: "Home", autocomplete: "off", required: true });
  const form = h("form", { class: "hs-card st-card", onsubmit: (e: Event) => { e.preventDefault(); cfg.name = name.value.trim() || "Home"; step2(); } },
    h("h2", {}, "Name your board"),
    field("Board name", name, "For example Home, Grandma's flat or Office."),
    h("button", { class: "hs-btn", type: "submit" }, "Next: choose your stops"));
  app.replaceChildren(form);
  name.focus();
}

function step2() {
  const mount = h("div", { class: "st-editor" });
  app.replaceChildren(h("h2", { class: "st-step" }, `Set up "${cfg.name}"`), h("p", { class: "st-hint" }, "Find your bus stop, pick the buses you take, then create the board."), mount);
  mountEditor(mount, {
    config: cfg,
    saveLabel: "Create board",
    async onSave(c) {
      c.name = cfg.name;
      const r = await createBoard(c);
      saveBoard({ boardId: r.boardId, key: r.editKey, name: c.name });
      done({ name: c.name, boardId: r.boardId, key: r.editKey, displayId: r.displayId });
    },
  });
}

function done(i: { name: string; boardId: string; key: string; displayId: string }) {
  const links = h("div", { class: "st-links" });
  renderLinks(links, i);
  app.replaceChildren(h("h2", { class: "st-ready", tabindex: "-1", id: "ready" }, "Your board is ready"), h("p", {}, "Open the display link on your tablet or TV. Keep the settings link to change the board later."), links);
  document.getElementById("ready")?.focus();
  scrollTo(0, 0);
}

step1();
