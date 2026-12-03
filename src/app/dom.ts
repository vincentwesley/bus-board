// Tiny DOM builder. All text goes through text nodes / textContent, never innerHTML.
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
