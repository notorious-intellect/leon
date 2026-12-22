/**
 * FEAT-64 probe — the share sheet, leon's share-target surface. Six checks
 * mirror the catalogue acceptance: cold-start receive, insert into the doc,
 * Escape close, empty state, error state, and a full keyboard path. Console
 * errors are collected and filtered (house clean() pattern).
 */
import { chromium } from "playwright";
import { expect } from "playwright/test";

const URL = "http://localhost:5173";

let pass = 0;
let fail = 0;
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    pass++;
    console.log("PASS", name);
  } catch (e) {
    fail++;
    console.log("FAIL", name, "\n  ", e instanceof Error ? e.message : String(e));
  }
}

const clean = (errs: string[]) =>
  errs.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setViewportSize({ width: 1280, height: 900 });
const errs: string[] = [];
page.on("pageerror", (e) => errs.push(String(e)));

const blockCount = () =>
  page.locator('[data-testid="editor"] [data-testid^="block-"]').count();

// 1 — a cold start with a shared link opens the sheet holding the item.
await check("cold start: ?share= opens the sheet with the received link", async () => {
  await page.goto(URL + "/?share=" + encodeURIComponent("https://craft.do/guide"));
  await page.waitForSelector('[data-testid="editor"]');
  await expect(page.getByTestId("share-sheet")).toBeVisible();
  await expect(page.locator(".share-row").first()).toContainText("https://craft.do/guide");
});

// 2 — Insert appends the shared payload to the open document.
await check("insert appends the shared payload to the doc", async () => {
  const before = await blockCount();
  await page.locator(".share-insert").first().click();
  await expect
    .poll(async () => await blockCount(), { timeout: 10000 })
    .toBeGreaterThan(before);
});

// 3 — Escape closes the sheet (count-based: the scrim unmounts).
await check("Escape closes the sheet", async () => {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("share-scrim")).toHaveCount(0);
});

// 4 — empty state: a fresh load + the Share button shows the empty inbox.
await check("empty state shows when nothing is shared", async () => {
  await page.goto(URL + "/?r=" + Date.now());
  await page.waitForSelector('[data-testid="editor"]');
  await page.getByTestId("share-btn").click();
  await expect(page.getByTestId("share-empty")).toBeVisible();
});

// 5 — error state: an unreadable share shows the banner.
await check("error state shows for an unreadable share", async () => {
  await page.goto(URL + "/?share=" + encodeURIComponent("   "));
  await page.waitForSelector('[data-testid="editor"]');
  await expect(page.getByTestId("share-error")).toBeVisible();
});

// 6 — keyboard path: focus lands on close, Tab reaches Insert, Enter inserts,
//     Escape closes.
await check("keyboard path: Tab to Insert, Enter inserts, Escape closes", async () => {
  await page.goto(URL + "/?share=" + encodeURIComponent("https://craft.do/kb"));
  await page.waitForSelector('[data-testid="editor"]');
  await expect(page.getByTestId("share-sheet")).toBeVisible();
  // Focus lands on the close button one frame after open (rAF-deferred).
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? ""), { timeout: 10000 })
    .toBe("share-close");
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? "");
  expect(focused).toMatch(/^share-insert-/);
  const before = await blockCount();
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => await blockCount(), { timeout: 10000 })
    .toBeGreaterThan(before);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("share-scrim")).toHaveCount(0);
});

await browser.close();
const bad = clean(errs);
console.log(bad.length === 0 ? "console: clean" : "console errors: " + bad.join(" | "));
console.log(`FEAT64 ${pass}/${pass + fail}`);
process.exit(fail === 0 && bad.length === 0 ? 0 : 1);