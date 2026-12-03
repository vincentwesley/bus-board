// Tiny DOM helpers for the settings pages. All text goes through text nodes / textContent, never innerHTML.
type Child = Node | string | null | false | undefined;
const PROPS = new Set(["value", "checked", "disabled", "hidden", "maxLength", "min", "max", "step", "type"]);

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") e.className = String(v);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v as EventListener);
    else if (PROPS.has(k)) (e as unknown as Record<string, unknown>)[k] = v;
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}

/** Disclosure row: 48px tap target, title plus a short hint of the current value. */
export const sum = (title: string, value: string) => h("summary", {}, h("span", { class: "st-disc__t" }, title), h("span", { class: "st-disc__v" }, value));

export const debounce = <A extends unknown[]>(fn: (...a: A) => void, ms: number) => {
  let t = 0;
  return (...a: A) => {
    clearTimeout(t);
    t = window.setTimeout(() => fn(...a), ms);
  };
};

let seq = 0;
export const uid = (p: string) => `${p}${++seq}-${Math.random().toString(36).slice(2, 6)}`;

/** A label wrapping a field, with optional hint text. */
export function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
  const id = uid("f");
  input.id = id;
  const wrap = h("div", { class: "st-field" }, h("label", { for: id }, label), input);
  if (hint) {
    const hid = uid("hint");
    wrap.append(h("p", { class: "st-hint", id: hid }, hint));
    input.setAttribute("aria-describedby", hid);
  }
  return wrap;
}

/** Re-render while keeping keyboard focus on the element carrying the same data-fk. */
export function keepFocus(fn: () => void): void {
  const key = (document.activeElement as HTMLElement | null)?.dataset?.fk;
  fn();
  if (key) document.querySelector<HTMLElement>(`[data-fk="${CSS.escape(key)}"]`)?.focus();
}

// ---- toast (house rule: every toast has a 44px close button)
export function toast(msg: string): void {
  let host = document.getElementById("toasts");
  if (!host) {
    host = h("div", { id: "toasts", class: "st-toasts", role: "status", "aria-live": "polite" });
    document.body.append(host);
  }
  const t = h("div", { class: "st-toast" }, h("span", {}, msg));
  const close = h("button", { class: "st-toast__x", type: "button", "aria-label": "Close message", onclick: () => t.remove() }, "\u00d7");
  t.append(close);
  host.append(t);
  window.setTimeout(() => t.remove(), 8000);
}

// ---- confirm dialog (native <dialog>)
export function ask(o: { title: string; body: string; ok: string; typed?: string }): Promise<boolean> {
  return new Promise((resolve) => {
    const dlg = h("dialog", { class: "st-dialog", "aria-labelledby": "dlg-h" });
    const ok = h("button", { class: "hs-btn st-danger", type: "submit", value: "ok" }, o.ok);
    const cancel = h("button", { class: "hs-btn hs-btn--alt", type: "submit", value: "cancel", formnovalidate: true }, "Cancel");
    const form = h("form", { method: "dialog" }, h("h2", { id: "dlg-h" }, o.title), h("p", {}, o.body));
    if (o.typed !== undefined) {
      const want = o.typed.trim();
      ok.disabled = true;
      const inp = h("input", { type: "text", autocomplete: "off", maxLength: 40, oninput: () => (ok.disabled = inp.value.trim() !== want) });
      form.append(field(`Type "${want}" to confirm`, inp));
    }
    form.append(h("div", { class: "st-row" }, cancel, ok));
    dlg.append(form);
    dlg.addEventListener("close", () => {
      resolve(dlg.returnValue === "ok");
      dlg.remove();
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}
