/**
 * FEAT-41 probe — delta sync transactions.
 *
 * Nine checks: a cold start reads the empty state; a document mutation and an
 * edit both queue a delta; re-mutating the same document coalesces instead of
 * stacking; the queue survives a reload; a resync pushes it and returns the
 * badge to the empty state; a failed push is the error state and leaves the
 * queue intact; the keyboard path pushes without the mouse; the spinner runs
 * while the push is in flight; and prefers-reduced-motion kills the spin.
 *
 * The two motion checks share one technique — a delayed snapshot route holds
 * the `syncing` phase open long enough to read it — so the spin assertion is
 * the real thing, not an injected class. Console errors are collected and
 * filtered (house clean() pattern), one browser per check.
 */
import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";

const URL = "http://localhost:5173";
const DOC = "doc-plain-0003"; // the throwaway plain document — safe to mutate

const clean = (errs: string[]) =>
  errs.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));

let pass = 0;
let fail = 0;

async function check(name: string, fn: (page: Page) => Promise<void>, reduced = false) {
  const browser = await chromium.launch();
  const context = await browser.newContext(reduced ? { reducedMotion: "reduce" } : {});
  const page = await context.newPage();
  const errs: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(URL, { waitUntil: "networkidle" });
  try { await fn(page); pass += 1; console.log("PASS", name); }
  catch (e) { fail += 1; console.log("FAIL", name); console.log("  ", String(e).split("\n").slice(0, 4).join("\n   ")); }
  const bad = clean(errs);
  if (bad.length > 0) console.log("  console:", bad.length, "—", bad[0]);
  await browser.close();
}

/** Hold the snapshot route open so `syncing` is observable. Registered AFTER
 *  load, so the vault's own first fetch already succeeded. */
const slowSnapshot = (page: Page, ms = 700) =>
  page.route("**/leon-live.json", async (route) => {
    await new Promise((r) => setTimeout(r, ms));
    await route.continue();
  });

/** Right-click a sidebar row and take its Delete menu item (the FEAT-56 path). */
const trashDoc = async (page: Page, id = DOC) => {
  await page.getByTestId("doc-" + id).scrollIntoViewIfNeeded();
  await page.getByTestId("doc-" + id).click({ button: "right" });
  await expect(page.getByTestId("docrow-menu")).toBeVisible();
  await page.getByTestId("docrow-del").click();
  await expect(page.getByTestId("docrow-menu")).toHaveCount(0);
};

const badge = (page: Page) => page.getByTestId("sync-badge");
const label = (page: Page) => page.getByTestId("sync-label");

// 1. Cold start: nothing is owed, so the badge reads the empty state.
await check("a cold start reads the synced empty state", async (page) => {
  await expect(badge(page)).toBeVisible();
  await expect(label(page)).toHaveText("Synced");
  await expect(page.getByTestId("sync-empty")).toHaveText("Up to date");
  await expect(page.getByTestId("sync-count")).toHaveCount(0);
  await expect(page.getByTestId("sync-error")).toHaveCount(0);
});

// 2. A document mutation queues a delta and the badge counts it.
await check("a document mutation queues a delta", async (page) => {
  await trashDoc(page);
  await expect(label(page)).toHaveText("Queued");
  await expect(page.getByTestId("sync-count")).toHaveText("1");
  await expect(page.getByTestId("sync-empty")).toHaveCount(0);
});

// 3. Editing the open document is a delta too.
await check("editing the open document queues its delta", async (page) => {
  await page.getByTestId("doc-" + DOC).click();
  await expect(page.getByTestId("editor")).toBeVisible();
  await page.getByTestId("block-0").click();
  await page.getByTestId("edit-area").fill("sync probe edit");
  await page.locator("header h1").click(); // blur → commit
  await expect(label(page)).toHaveText("Queued");
  await expect(page.getByTestId("sync-count")).toHaveText("1");
});

// 4. Re-mutating the SAME document coalesces — the badge counts documents.
await check("re-mutating a document coalesces instead of stacking", async (page) => {
  await page.getByTestId("doc-" + DOC).click();
  await page.getByTestId("block-0").click();
  await page.getByTestId("edit-area").fill("coalesce one");
  await page.locator("header h1").click();
  await page.getByTestId("block-0").click();
  await page.getByTestId("edit-area").fill("coalesce two");
  await page.locator("header h1").click();
  await expect(page.getByTestId("sync-count")).toHaveText("1");
  // A second document still counts beside it.
  await trashDoc(page, "doc-daily-0002");
  await expect(page.getByTestId("sync-count")).toHaveText("2");
});

// 5. The queue survives a reload — an offline mutation that dies on refresh
//    would be half a feature.
await check("the queue survives a reload", async (page) => {
  await trashDoc(page);
  await expect(page.getByTestId("sync-count")).toHaveText("1");
  await page.reload({ waitUntil: "networkidle" });
  await expect(label(page)).toHaveText("Queued");
  await expect(page.getByTestId("sync-count")).toHaveText("1");
});

// 6. A resync pushes the queue and returns the badge to the empty state.
await check("a resync pushes the queue and returns to synced", async (page) => {
  await trashDoc(page);
  await expect(page.getByTestId("sync-count")).toHaveText("1");
  await badge(page).click();
  await expect(label(page)).toHaveText("Synced");
  await expect(page.getByTestId("sync-empty")).toHaveText("Up to date");
  await expect(page.getByTestId("sync-count")).toHaveCount(0);
  // The push is durable: a reload does not bring the queue back.
  await page.reload({ waitUntil: "networkidle" });
  await expect(label(page)).toHaveText("Synced");
});

// 7. A failed push is the error state, and the queue survives it.
await check("a failed push reports the error state", async (page) => {
  await trashDoc(page);
  await expect(page.getByTestId("sync-count")).toHaveText("1");
  await page.route("**/leon-live.json", (route) => route.abort());
  await badge(page).click();
  await expect(label(page)).toHaveText("Offline");
  await expect(page.getByTestId("sync-error")).toBeVisible();
  await expect(page.getByTestId("sync-error")).toHaveText("snapshot unreachable");
  // The operation is still owed — the failure did not eat it.
  await expect(page.getByTestId("sync-count")).toHaveText("1");
});

// 8. The keyboard path: the badge is a real button, Enter pushes.
await check("the keyboard path pushes without the mouse", async (page) => {
  await trashDoc(page);
  await expect(page.getByTestId("sync-count")).toHaveText("1");
  await badge(page).focus();
  await expect(badge(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(label(page)).toHaveText("Synced");
  await expect(page.getByTestId("sync-count")).toHaveCount(0);
});

// 9a. The spinner is the transport made visible: it runs while pushing.
await check("the spinner runs while a push is in flight", async (page) => {
  await trashDoc(page);
  await slowSnapshot(page);
  await badge(page).click();
  const dot = page.locator(".sync-dot");
  await expect(dot).toHaveClass(/spin/);
  await expect(label(page)).toHaveText("Syncing");
  const name = await dot.evaluate((el) => getComputedStyle(el).animationName);
  if (name !== "sync-spin") throw new Error("the spin keyframe is not applied: " + name);
  await expect(label(page)).toHaveText("Synced"); // and it settles
});

// 9b. Reduced motion kills the spin (Chromium reports ~1e-05s, not 0s).
await check("reduced motion kills the spin", async (page) => {
  await trashDoc(page);
  await slowSnapshot(page);
  await badge(page).click();
  const dot = page.locator(".sync-dot");
  await expect(dot).toHaveClass(/spin/);
  const dur = await dot.evaluate((el) => Number.parseFloat(getComputedStyle(el).animationDuration));
  if (!(dur < 0.001)) throw new Error("the spin survived reduced motion: " + dur + "s");
}, true);

console.log(`FEAT41 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);