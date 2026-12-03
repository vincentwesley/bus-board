// A10/A11: a first-time user on a phone makes a board, finds stops three ways, saves, and the display follows a change.
import { expect, test } from "@playwright/test";
import { addStop, startNew } from "./helpers";

test.use({ viewport: { width: 375, height: 812 }, permissions: ["geolocation"], geolocation: { latitude: 1.3226, longitude: 103.9322 } });

test("stranger flow: search by name, by code, near me, save, display updates", async ({ page, context }) => {
  // make the display poll quickly (the page clamps to 5 s)
  await context.route(/\/api\/d\/[^/]+$/, async (route) => {
    const res = await route.fetch();
    const j = await res.json();
    await route.fulfill({ response: res, json: { ...j, pollMs: 1000 } });
  });

  await startNew(page);
  await expect(page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).resolves.toBe(true);

  // by name
  await addStop(page, "Hotel Grand", "Hotel Grand Pacific");
  await page.getByRole("button", { name: "12", exact: true }).click();

  // near me (location is mocked and never sent anywhere)
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.getByLabel("Find a bus stop or MRT station").fill("");
  await page.getByRole("button", { name: "Near me" }).click();
  await expect(page.getByRole("button", { name: "Add Blk 80" })).toBeVisible();
  expect(requests.some((u) => /lat|lon|1\.3226/.test(u))).toBe(false);
  await page.getByRole("button", { name: "Add Blk 80" }).click();
  await page.getByRole("button", { name: "150", exact: true }).click();

  // by 5-digit code (already added: shows as Added)
  await page.getByLabel("Find a bus stop or MRT station").fill("83139");
  await expect(page.getByRole("button", { name: "Added Blk 80" })).toBeDisabled();

  await expect(page.getByText("2 of 4 stops")).toBeVisible();
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByRole("heading", { name: "Your board is ready" })).toBeVisible();
  const display = await page.locator("#url-display").inputValue();
  const settings = await page.locator("#url-settings").inputValue();
  expect(display).toContain("/d?id=");
  expect(settings).toContain("/board#b=");

  // display shows the chosen service
  const tv = await context.newPage();
  await tv.goto(display);
  await expect(tv.locator(".tb__svc", { hasText: "150" })).toBeVisible({ timeout: 15000 });

  // change a service on the settings page
  await page.goto(settings);
  await page.getByRole("button", { name: "150", exact: true }).click();
  await page.getByRole("button", { name: "15", exact: true }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved. Your board updates within a minute.")).toBeVisible();

  // within one poll the display follows
  await expect(tv.locator(".tb__svc", { hasText: /^15$/ })).toBeVisible({ timeout: 20000 });
});
