/**
 * FEAT-59 probe — the Settings Connections pane, leon's API-key manager.
 * Seven checks mirror the catalogue acceptance: the empty state on a fresh
 * store, add (CRUD create), the error state on a bad add, edit-in-place (CRUD
 * update), revoke (CRUD delete), the full keyboard path, and persistence
 * across a reload. Console errors are collected and filtered (house clean()
 * pattern).
 */
import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";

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

/** Open Settings and switch to the Connections pane. */
async function openConnections(page: Page) {
  await page.getByTestId("settings-btn").click();
  await expect(page.getByTestId("set-view")).toBeVisible();
  await page.getByTestId("set-nav-connections").click();
  await expect(page.getByTestId("set-pane-connections")).toBeVisible();
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setViewportSize({ width: 1280, height: 900 });
const errs: string[] = [];
page.on("pageerror", (e) => errs.push(String(e)));
await page.goto(URL);
await expect(page.getByTestId("editor")).toBeVisible();

// 1. empty state on a fresh store
await check("connections pane shows the empty state on a fresh store", async () => {
  await openConnections(page);
  await expect(page.getByTestId("conn-empty")).toBeVisible();
  await expect(page.locator(".conn-row")).toHaveCount(0);
});

// 2. add a key — the row appears, the kind is labelled, the secret is masked
await check("adding a connection shows a masked row", async () => {
  await page.getByTestId("conn-name").fill("Prod MCP");
  await page.getByTestId("conn-kind").selectOption("mcp");
  await page.getByTestId("conn-key").fill("key-prod-aaaa");
  await page.getByTestId("conn-add").click();
  await expect(page.getByTestId("conn-empty")).toHaveCount(0);
  await expect(page.locator(".conn-row")).toHaveCount(1);
  await expect(page.locator(".conn-rowkey")).toContainText("aaaa");
  await expect(page.locator(".conn-rowkind")).toContainText("MCP server");
});

// 3. error state on a nameless add
await check("a nameless add shows the error state", async () => {
  await page.getByTestId("conn-add").click();
  await expect(page.getByTestId("conn-error")).toBeVisible();
  await expect(page.locator(".conn-row")).toHaveCount(1);
});

// 4. edit in place — the mask follows the new secret
await check("editing a connection updates its mask", async () => {
  await page.locator(".conn-row").first().getByTestId(/^conn-edit-/).click();
  await page.getByTestId("conn-key").fill("key-prod-cccc");
  await page.getByTestId("conn-add").click();
  await expect(page.locator(".conn-row").first().locator(".conn-rowkey")).toContainText("cccc");
  await expect(page.locator(".conn-row")).toHaveCount(1);
});

// 5. revoke — the row is removed and the empty state returns
await check("revoking a connection restores the empty state", async () => {
  await page.locator(".conn-row").first().getByTestId(/^conn-revoke-/).click();
  await expect(page.locator(".conn-row")).toHaveCount(0);
  await expect(page.getByTestId("conn-empty")).toBeVisible();
});

// 6. the full keyboard path — the add form submits on Enter
await check("the add form submits on Enter (keyboard path)", async () => {
  await page.getByTestId("conn-name").focus();
  await page.keyboard.type("KB key");
  await page.getByTestId("conn-key").focus();
  await page.keyboard.type("key-kb-dddd");
  await page.getByTestId("conn-add").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("conn-empty")).toHaveCount(0);
  await expect(page.locator(".conn-row")).toHaveCount(1);
  await expect(page.locator(".conn-rowkey")).toContainText("dddd");
});

// 7. persistence — the key survives a reload
await check("connections persist across a reload", async () => {
  await page.reload();
  await expect(page.getByTestId("editor")).toBeVisible();
  await openConnections(page);
  await expect(page.locator(".conn-row")).toHaveCount(1);
  await expect(page.locator(".conn-rowkey")).toContainText("dddd");
});

await browser.close();
const bad = clean(errs);
console.log(bad.length === 0 ? "console: clean" : "console errors: " + bad.join(" | "));
console.log(`FEAT59 ${pass}/${pass + fail}`);
process.exit(fail === 0 && bad.length === 0 ? 0 : 1);