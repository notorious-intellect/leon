// probe-feat39.ts — FEAT-39 first-run onboarding acceptance: a cold start
// lands on the vault's Getting Started doc and writes the leon.onboarded
// flag once; the doc's tab persists in the strip; a reload with the flag and
// a boot deep link both skip onboarding; the keyboard path opens the doc;
// the templates gallery carries its themed empty state; the doc renders its
// themed backdrop; storage-off still onboards (the error state).
import { chromium } from "playwright";
import { expect } from "playwright/test";

let passed = 0;
let failed = 0;
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log("PASS " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + "\n   " + String(e).split("\n").slice(0, 5).join("\n   "));
  }
}

const GS_ROW = "doc-88b74a02-9b56-fa2f-8256-a841dc18c796";
const GS_TAB = "tab-88b74a02-9b56-fa2f-8256-a841dc18c796";

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setViewportSize({ width: 1280, height: 900 });
const errors: string[] = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto("http://localhost:5173");
await page.waitForSelector('[data-testid="tab-bar"]');

await check("cold start lands on the Getting Started doc", async () => {
  await expect(page.locator(".doc-meta strong")).toContainText("Getting Started");
  await expect(page.getByTestId("editor")).toBeVisible();
  await expect(page.locator('[data-testid="block-0"]')).toBeVisible();
});

await check("the onboarded flag is written once", async () => {
  const v = await page.evaluate(() => localStorage.getItem("leon.onboarded"));
  expect(v).toBe("1");
});

await check("the Getting Started tab persists in the strip", async () => {
  await page.getByTestId("doc-doc-demo-0001").click();
  await expect(page.getByTestId("tab-strip")).toBeVisible();
  await expect(page.getByTestId(GS_TAB)).toBeVisible();
});

await check("reload with the flag restores the saved state", async () => {
  // a query string forces a real load (a bare goto would be a same-document
  // hash navigation); no hash on boot + the flag set → onboarding skips and
  // FEAT-40 restoration reopens the saved active doc (the demo tab)
  await page.goto("http://localhost:5173/?r=" + Date.now());
  await page.waitForSelector('[data-testid="tab-bar"]');
  await expect(page.locator(".doc-meta strong")).toContainText("demo");
  const v = await page.evaluate(() => localStorage.getItem("leon.onboarded"));
  expect(v).toBe("1");
});

await check("a deep link beats onboarding", async () => {
  await page.evaluate(() => localStorage.removeItem("leon.onboarded"));
  await page.goto("http://localhost:5173#doc-plain-0003");
  await page.waitForSelector('[data-testid="tab-bar"]');
  await expect(page.getByTestId("doc-doc-plain-0003")).toHaveClass(/on/);
  // the deep link skipped onboarding WITHOUT consuming the flag — a later
  // bare load still gets the first run
  const v = await page.evaluate(() => localStorage.getItem("leon.onboarded"));
  expect(v).toBeNull();
});

await check("keyboard: focus the Getting Started row, Enter opens it", async () => {
  await page.getByTestId(GS_ROW).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".doc-meta strong")).toContainText("Getting Started");
});

await check("the templates gallery opens with its themed empty state", async () => {
  await page.getByTestId("templates-btn").click();
  await expect(page.getByTestId("tpl-view")).toBeVisible();
  await expect(page.locator('[data-testid^="tpl-card-"]').first()).toBeVisible();
  await page.getByTestId("tpl-filter").fill("zzz-no-such-template");
  await expect(page.getByTestId("tpl-empty")).toBeVisible();
  await page.getByTestId("tpl-clear").click();
  await expect(page.getByTestId("tpl-empty")).toHaveCount(0);
  await page.getByTestId("tpl-close").click();
  await expect(page.getByTestId("tpl-view")).toHaveCount(0);
});

await check("the Getting Started doc renders its themed backdrop", async () => {
  await page.getByTestId(GS_ROW).click();
  await expect(page.locator(".doc-meta strong")).toContainText("Getting Started");
  const style = (await page.locator("#editor").getAttribute("style")) ?? "";
  if (!style.includes("linear-gradient")) throw new Error("themed backdrop missing: " + style);
});

await check("storage off still runs onboarding (error state)", async () => {
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new Error("storage off"); } });
  });
  await p2.goto("http://localhost:5173");
  await p2.waitForSelector('[data-testid="tab-bar"]');
  await expect(p2.locator(".doc-meta strong")).toContainText("Getting Started");
  await ctx.close();
});

await check("no console errors", async () => {
  const real = errors.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));
  expect(real, real.join("\n")).toEqual([]);
});

console.log(`FEAT39 ${passed}/${passed + failed}`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
