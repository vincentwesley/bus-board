// A12 (UI parts): bad links, rotated keys, stale saves, delete confirmation.
import { expect, test } from "@playwright/test";
import { createBoardWith } from "./helpers";

test.use({ viewport: { width: 375, height: 812 } });

test("a link without a key shows a friendly page", async ({ page }) => {
  await page.goto("/board");
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Make a new board" })).toHaveAttribute("href", "/new");
});

test("a wrong key shows the same friendly page", async ({ page }) => {
  await page.goto("/board#b=AAAAAAAAAAAAAAAA&k=nope");
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
});

test("changing the key kills the old link", async ({ page }) => {
  const { settings } = await createBoardWith(page);
  await page.goto(settings);
  await page.getByText("Change key or delete").click();
  await page.getByRole("button", { name: "Change key" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Change key" }).click();
  await expect(page.getByText("New key made.")).toBeVisible();
  await page.goto("/");
  await page.goto(settings);
  await expect(page.getByRole("heading", { name: "This link doesn't work any more" })).toBeVisible();
});

test("a stale save offers to keep or replace", async ({ page, context }) => {
  const { settings } = await createBoardWith(page);
  await page.goto(settings);
  const other = await context.newPage();
  await other.goto(settings);
  await other.getByLabel("Name of this setup").fill("Other");
  await other.getByRole("button", { name: "Save changes" }).click();
  await expect(other.getByText("Saved.")).toBeVisible();
  await page.getByLabel("Name of this setup").fill("Mine");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Someone else changed this board just now.")).toBeVisible();
  await page.getByRole("button", { name: "Keep my changes" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved. Your board updates within a minute.")).toBeVisible();
});

test("delete needs the board name typed", async ({ page }) => {
  const { settings } = await createBoardWith(page);
  await page.goto(settings);
  await page.getByText("Change key or delete").click();
  await page.getByRole("button", { name: "Delete board" }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Delete board" });
  await expect(confirm).toBeDisabled();
  await page.getByRole("dialog").getByLabel(/Type/).fill("Home");
  await confirm.click();
  await expect(page.getByRole("heading", { name: "Board deleted" })).toBeVisible();
});

test("the QR card prints without the key", async ({ page }) => {
  const { settings } = await createBoardWith(page);
  const key = new URL(settings).hash.match(/k=([^&]+)/)![1];
  const card = page.locator(".qr-card");
  await expect(card.getByText("Scan to change the bus board")).toBeVisible();
  expect(await card.innerHTML()).not.toContain(key);
});
