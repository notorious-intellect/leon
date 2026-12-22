// probe-feat40.ts — FEAT-40 state restoration acceptance: the tab model
// (order + active doc) persists to leon.tabs and survives a reload; the
// empty state (no saved model) lands on the vault doc; storage-off neither
// restores nor crashes; a boot deep link beats the saved active doc while
// the saved order merges into the strip; corrupt saved state filters
// cleanly; the tab strip carries a full keyboard path (arrows · Enter ·
// Delete); console stays clean.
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

const GS_TAB = "tab-88b74a02-9b56-fa2f-8256-a841dc18c796";
const DEMO_TAB = "tab-doc-demo-0001";
const PLAIN_TAB = "tab-doc-plain-0003";
const PICKER = '.tabstrip .tab.on button[data-testid^="tab-"]:not([data-testid^="tab-close-"])';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setViewportSize({ width: 1280, height: 900 });
const errors: string[] = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto("http://localhost:5173");
await page.waitForSelector('[data-testid="tab-bar"]');

// 1 — the tab model persists: the onboarding doc and a clicked doc both
// land in leon.tabs with the active doc tracked.
await check("the tab model persists to leon.tabs", async () => {
  await page.getByTestId("doc-doc-demo-0001").click();
  await expect(page.locator(".tabstrip .tab")).toHaveCount(2);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("leon.tabs") ?? "null"));
  expect(saved.order).toContain("doc-demo-0001");
  expect(saved.order).toContain("88b74a02-9b56-fa2f-8256-a841dc18c796");
  expect(saved.active).toBe("doc-demo-0001");
});

// 2 — a reload restores the saved order and active doc verbatim.
await check("reload restores the saved order and active doc", async () => {
  const readStrip = () =>
    page.locator(".tabstrip .tab").evaluateAll((els) =>
      els.map((el) => el.querySelector("button")?.getAttribute("data-testid") ?? ""));
  const before = await readStrip();
  await page.reload();
  await page.waitForSelector('[data-testid="tab-strip"]');
  const after = await readStrip();
  expect(after).toEqual(before);
  await expect(page.locator(".doc-meta strong")).toContainText("demo");
});

// 3 — empty state: a cold context with no saved model lands on the vault
// doc (onboarding) with nothing to restore.
await check("empty state: no saved model lands on the vault doc", async () => {
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.setViewportSize({ width: 1280, height: 900 });
  await p2.goto("http://localhost:5173");
  await p2.waitForSelector('[data-testid="tab-bar"]');
  await expect(p2.locator(".doc-meta strong")).toContainText("Getting Started");
  expect(await p2.locator('[data-testid="tab-strip"]').count()).toBe(0); // one tab → no pills
  await ctx.close();
});

// 4 — error state: storage-off neither restores nor crashes.
await check("storage off neither restores nor crashes", async () => {
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.setViewportSize({ width: 1280, height: 900 });
  const errs: string[] = [];
  p2.on("pageerror", (e) => errs.push(String(e)));
  await p2.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { configurable: true, get() { throw new Error("storage off"); } });
  });
  await p2.goto("http://localhost:5173");
  await p2.waitForSelector('[data-testid="tab-bar"]');
  await expect(p2.locator(".doc-meta strong")).toContainText("Getting Started");
  expect(errs).toEqual([]);
  await ctx.close();
});

// 5 — deep link beats the saved active doc; the saved order merges in so
// every tabbed doc stays a tab.
await check("deep link beats the saved active doc", async () => {
  await page.goto("http://localhost:5173/?r=" + Date.now() + "#doc-plain-0003");
  await page.waitForSelector('[data-testid="tab-strip"]');
  await expect(page.locator(PICKER)).toHaveAttribute("data-testid", PLAIN_TAB);
  await expect(page.getByTestId(GS_TAB)).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("leon.tabs") ?? "null"));
  expect(saved.order).toContain("doc-demo-0001");
  expect(saved.order).toContain("doc-plain-0003");
  expect(saved.active).toBe("doc-plain-0003");
});

// 6 — corrupt saved state: unknown ids filter out, malformed JSON reads as
// empty — neither crashes the boot.
await check("corrupt saved state filters cleanly", async () => {
  await page.evaluate(() =>
    localStorage.setItem("leon.tabs", JSON.stringify({ order: ["ghost-1", "doc-demo-0001"], active: "ghost-2" })));
  await page.goto("http://localhost:5173/?r=" + Date.now());
  await page.waitForSelector('[data-testid="tab-bar"]');
  await expect(page.locator(".doc-meta strong")).toContainText("demo"); // ghost active → first valid entry
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("leon.tabs") ?? "null"));
  expect(saved.order).toEqual(["doc-demo-0001"]); // ghost filtered from the persisted model
  await page.evaluate(() => localStorage.setItem("leon.tabs", '{"order":'));
  await page.goto("http://localhost:5173/?r=" + Date.now());
  await page.waitForSelector('[data-testid="tab-bar"]');
  await expect(page.locator(".doc-meta strong")).toContainText("demo"); // parse error → empty state → default
});

// 7 — keyboard path: arrows move focus between tabs, Enter activates,
// Delete closes the focused tab.
await check("keyboard: arrows move focus, Enter activates, Delete closes", async () => {
  await page.getByTestId("doc-doc-demo-0001").click();
  await page.getByTestId("doc-doc-plain-0003").click();
  await expect(page.locator(".tabstrip .tab")).toHaveCount(2);
  await page.getByTestId(DEMO_TAB).focus();
  await page.keyboard.press("ArrowRight");
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("data-testid"));
  expect(focused).toBe(PLAIN_TAB);
  await page.keyboard.press("Enter");
  await expect(page.locator(PICKER)).toHaveAttribute("data-testid", PLAIN_TAB);
  await page.keyboard.press("Delete");
  await expect(page.getByTestId(PLAIN_TAB)).toHaveCount(0);
  expect(await page.locator('[data-testid="tab-strip"]').count()).toBe(0); // one tab → no pills
  await expect(page.locator(".doc-meta strong")).toContainText("demo");
});

// 8 — console cleanliness across every boot and reload above.
await check("no console errors", async () => {
  const real = errors.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));
  expect(real, real.join("\n")).toEqual([]);
});

console.log(`FEAT40 ${passed}/${passed + failed}`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
