// A13 + A15: axe (serious/critical) in dark and light on every page; attribution and credits card present.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createBoardWith } from "./helpers";

const SODL = /Singapore Open Data Licence/;
const CREDITS = new Set(["/", "/new", "/board", "/privacy", "/about"]);

test.use({ viewport: { width: 375, height: 812 } });

test("axe + attribution + credits on every page, dark and light", async ({ page }) => {
  test.setTimeout(120_000);
  const { display, settings } = await createBoardWith(page);
  const id = new URL(display).search; // ?id=...
  const pages = ["/", "/new", settings, `/d${id}`, `/d${id}&led=1`, "/privacy", "/about"];
  for (const theme of ["dark", "light"] as const) {
    await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
    for (const url of pages) {
      await page.goto(url);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      if (url.startsWith("/board")) await expect(page.getByRole("button", { name: "Save changes" })).toBeVisible();
      if (url.startsWith("/d?")) await expect(page.locator("#stage canvas, #stage .tb__title").first()).toBeVisible({ timeout: 15000 });
      await page.waitForTimeout(800);
      const bad = (await new AxeBuilder({ page }).analyze()).violations.filter((v) => ["serious", "critical"].includes(v.impact ?? ""));
      expect(bad, `${theme} ${url}`).toEqual([]);
      await expect(page.getByText(SODL).first(), `${theme} ${url} SODL`).toBeAttached();
      if (CREDITS.has(url.split(/[?#]/)[0])) await expect(page.getByRole("heading", { name: "Credits" }), `${theme} ${url} credits`).toBeVisible();
    }
  }
});
