// Shared by the settings specs. Demo mode (no LTA key) serves the built-in stop list: 01012 "Hotel Grand Pacific" (12,33,961), 83139 "Blk 80" (15,150,155).
import { expect, type Page } from "@playwright/test";

export async function startNew(page: Page, name = "Home") {
  // the Worker rate-limits board creation per IP (5/min); give each test its own address
  await page.context().setExtraHTTPHeaders({ "cf-connecting-ip": `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}` });
  await page.goto("/new");
  await page.getByLabel("Board name").fill(name);
  await page.getByRole("button", { name: "Next: choose your stops" }).click();
  await expect(page.getByLabel("Find a bus stop or MRT station")).toBeVisible();
}

export async function addStop(page: Page, query: string, name: string) {
  await page.getByLabel("Find a bus stop or MRT station").fill(query);
  await page.getByRole("button", { name: `Add ${name}`, exact: true }).click();
}

/** Creates a board and returns its links. */
export async function createBoardWith(page: Page, query = "83139", stop = "Blk 80", services = ["150"]) {
  await startNew(page);
  await addStop(page, query, stop);
  for (const s of services) await page.getByRole("button", { name: s, exact: true }).click();
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByRole("heading", { name: "Your board is ready" })).toBeVisible();
  const display = await page.locator("#url-display").inputValue();
  const settings = await page.locator("#url-settings").inputValue();
  return { display, settings };
}
