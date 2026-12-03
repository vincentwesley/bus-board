// A7: the simulator canvas draws exactly the /frames bytes the device gets.
import { expect, test } from "@playwright/test";
import { decodeFrames } from "../src/shared/frames";

test("demo LED canvas matches the decoded frame", async ({ page }) => {
  const resp = page.waitForResponse((r) => r.url().endsWith("/api/d/demo/frames"));
  await page.goto("/");
  const d = decodeFrames(new Uint8Array(await (await resp).body()));
  const canvas = page.locator("canvas#led");
  await expect(canvas).toHaveAttribute("data-page", /^\d+:\d+$/);
  const [s, p] = ((await canvas.getAttribute("data-page")) ?? "0:0").split(":").map(Number);
  const px = d.frames[s][p];
  const lit: number[] = [];
  const unlit: number[] = [];
  px.forEach((v, i) => (v ? lit : unlit).length < 400 && (v ? lit : unlit).push(i));
  expect(lit.length).toBeGreaterThan(10);
  const step = (a: number[]) => a.filter((_, k) => k % Math.ceil(a.length / 25) === 0);
  const read = (idx: number[]) =>
    canvas.evaluate(
      (c: HTMLCanvasElement, a: { idx: number[]; w: number }) => {
        const ctx = c.getContext("2d")!;
        const cell = c.width / a.w;
        return a.idx.map((i) => {
          const [r, g, b] = ctx.getImageData(Math.floor(((i % a.w) + 0.5) * cell), Math.floor((Math.floor(i / a.w) + 0.5) * cell), 1, 1).data;
          return Math.max(r, g, b);
        });
      },
      { idx, w: d.width },
    );
  const litV = await read(step(lit));
  const unlitV = await read(step(unlit));
  expect(litV.every((v) => v > 40)).toBe(true);
  expect(unlitV.every((v) => v < 40)).toBe(true);
});
