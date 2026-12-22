// Generic house checks. Set PATHS to the project's pages. Needs @playwright/test and @axe-core/playwright.
// Preview servers do not apply _headers/_redirects: those are unit-tested in tests/redirects.test.ts.
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PATHS = ["/", "/new", "/privacy", "/about"];

for (const path of PATHS) {
  for (const theme of ["dark", "light"] as const) {
    test(`${path}: axe, same-origin only, no overflow (${theme})`, async ({ page, baseURL }) => {
      const off: string[] = [];
      page.on("request", (r) => {
        if (r.url().startsWith("http") && !r.url().startsWith(baseURL!)) off.push(r.url());
      });
      await page.setViewportSize({ width: 375, height: 812 });
      await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await page.goto(path);
      if (theme === "light") await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.waitForTimeout(800); // let entrance animations settle before axe
      const bad = (await new AxeBuilder({ page }).analyze()).violations.filter((v) =>
        ["serious", "critical"].includes(v.impact ?? ""),
      );
      expect(bad).toEqual([]);
      expect(off).toEqual([]);
    });
  }

  test(`${path}: reduced motion runs no animations`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await page.mouse.wheel(0, 2000);
    await page.locator(".site-top__brand").first().hover();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
}
// Secondary (outline) buttons: the build loads tokens.css after app.css, which once kept them green and made their text
// turn the same green on hover (also a phone's sticky hover after a tap), so the label vanished.
test("secondary buttons are outlined and stay readable on hover", async ({ page }) => {
  await page.context().setExtraHTTPHeaders({ "cf-connecting-ip": `10.66.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}` });
  await page.goto("/new");
  await page.getByLabel("Board name").fill("Home");
  await page.getByRole("button", { name: "Next: choose your stops" }).click();
  const add = page.getByRole("button", { name: "Add a setup" });
  const look = () => add.evaluate((b) => { const c = getComputedStyle(b); return { fg: c.color, bg: c.backgroundColor }; });
  const rest = await look();
  expect(rest.bg).toBe("rgba(0, 0, 0, 0)");
  await add.hover();
  const hover = await look();
  expect(hover.fg).not.toBe(rest.fg); // turns the accent colour...
  expect(hover.bg).toBe("rgba(0, 0, 0, 0)"); // ...on no fill, so it stays readable
});
