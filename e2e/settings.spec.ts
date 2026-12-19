// A4: limit UI. 4 stops, 10 services, 5 setups; friendly messages instead of errors.
import { expect, test } from "@playwright/test";
import { createBoardWith, startNew } from "./helpers";

test.use({ viewport: { width: 375, height: 812 } });

test("stop and service limits are shown and enforced in the UI", async ({ page }) => {
  await startNew(page);
  const search = page.getByLabel("Find a bus stop or MRT station");
  for (const [q, n] of [["01012", "Hotel Grand Pacific"], ["83139", "Blk 80"], ["84009", "Bedok Int"], ["75009", "Tampines Int"]] as const) {
    await search.fill(q);
    await page.getByRole("button", { name: `Add ${n}`, exact: true }).click();
  }
  await expect(page.getByText("4 of 4 stops")).toBeVisible();
  await search.fill("77009");
  await expect(page.getByRole("button", { name: "Add Punggol Int" })).toBeDisabled();
  await expect(page.getByText("You have 4 stops. Remove one to add another.")).toBeVisible();

  // 10 services across stops (Bedok Int has 9, plus one more)
  const bedok = page.getByRole("group", { name: "Buses at Bedok Int" });
  for (const s of ["2", "5", "7", "14", "16", "31", "34", "36", "155"]) await bedok.getByRole("button", { name: s, exact: true }).click();
  await page.getByRole("group", { name: "Buses at Blk 80" }).getByRole("button", { name: "15", exact: true }).click();
  await expect(page.getByText("0 of 10 services left")).toBeVisible();
  await expect(page.getByRole("group", { name: "Buses at Blk 80" }).getByRole("button", { name: "150", exact: true })).toBeDisabled();
  await expect(page.getByText("Limit reached: remove a service first").first()).toBeVisible();
});

test("a setup limit of 5 disables adding more", async ({ page }) => {
  await startNew(page);
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Add a setup" }).click();
  await expect(page.getByRole("button", { name: "Add a setup" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Copy this setup" })).toBeDisabled();
});

test("saving without stops shows friendly errors, nothing is sent", async ({ page }) => {
  let posted = false;
  await page.route("**/api/boards", (r) => { posted = true; return r.continue(); });
  await startNew(page);
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByRole("alert").getByText("has no stops yet")).toBeVisible();
  expect(posted).toBe(false);
});

test("leaving with unsaved changes asks first; after Save it doesn't", async ({ page }) => {
  const { settings } = await createBoardWith(page);
  await page.goto(settings);
  const name = page.getByLabel("Board name");
  await expect(name).toBeVisible();
  await expect(page.getByText("You have unsaved changes.")).toHaveCount(0);
  await name.fill("Home 2");
  await expect(page.getByText("You have unsaved changes.")).toBeVisible();

  const asked: string[] = [];
  page.on("dialog", (d) => { asked.push(d.type()); void d.dismiss(); });
  await page.close({ runBeforeUnload: true }).catch(() => {});
  await expect.poll(() => asked).toEqual(["beforeunload"]); // dismissed: the page stays open
  expect(page.isClosed()).toBe(false);

  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("You have unsaved changes.")).toHaveCount(0);
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => page.isClosed()).toBe(true);
  expect(asked).toEqual(["beforeunload"]); // no second prompt
});
