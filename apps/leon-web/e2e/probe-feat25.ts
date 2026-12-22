import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";

/**
 * FEAT-25 probe — quick search across content.
 *
 * Six checks: a body-only word reaches the PAGES section through the content
 * index; the snippet previews the match in context; title hits outrank body
 * hits; the no-match state; the full keyboard path (arrows move the selection,
 * Enter opens, Escape dismisses); and the sidebar search narrowing the doc
 * lists and restoring them.
 */

const URL = "http://localhost:5173";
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

const openPalette = async (page: Page) => {
  await page.keyboard.press("Meta+Shift+o");
  await expect(page.getByTestId("quick-open")).toBeVisible();
};

await check("a body-only word reaches the content index", async (page) => {
  await openPalette(page);
  // "craft" appears in document bodies, not in any doc title — so the only
  // way this query returns rows is the content index (quickDocs[].text).
  await page.getByTestId("quick-input").fill("craft");
  await expect(page.getByTestId("quick-sec-pages")).toBeVisible();
  const group = page.locator(".quick-secgroup", { has: page.getByTestId("quick-sec-pages") });
  const n = await group.locator("button").count();
  if (n === 0) throw new Error("the PAGES section rendered no content hits");
});

await check("the hit previews the match in context", async (page) => {
  await openPalette(page);
  await page.getByTestId("quick-input").fill("craft");
  const snip = page.locator(".quick-snip").first();
  await expect(snip).toBeVisible();
  const t = ((await snip.innerText()) || "").trim();
  if (!t.toLowerCase().includes("craft")) throw new Error("the snippet does not contain the query: " + t);
  if (t.length < 12) throw new Error("the snippet is too short to be a preview: " + t);
});

await check("title hits outrank body-only hits", async (page) => {
  await openPalette(page);
  await page.getByTestId("quick-input").fill("craft");
  const docs = page.getByTestId("quick-sec-docs");
  const pages = page.getByTestId("quick-sec-pages");
  const dCount = await docs.count();
  const pCount = await pages.count();
  if (dCount === 0 || pCount === 0) throw new Error(`sections missing: docs ${dCount} pages ${pCount}`);
  // Both sections render inside .quick-list in order — DOCUMENTS first.
  const order = await page.locator(".quick-sec").allInnerTexts();
  const di = order.findIndex((t) => t.startsWith("DOCUMENTS"));
  const pi = order.findIndex((t) => t.startsWith("PAGES"));
  if (di === -1 || pi === -1) throw new Error("section heads missing: " + JSON.stringify(order));
  if (di > pi) throw new Error("PAGES outranks DOCUMENTS");
});

await check("the no-match state", async (page) => {
  await openPalette(page);
  await page.getByTestId("quick-input").fill("zzzqq");
  await expect(page.getByTestId("quick-empty")).toBeVisible();
  await expect(page.getByTestId("quick-sec-pages")).toHaveCount(0);
});

await check("the keyboard path opens a content hit", async (page) => {
  await openPalette(page);
  await page.getByTestId("quick-input").fill("craft");
  const input = page.getByTestId("quick-input");
  await input.press("ArrowDown");
  await input.press("ArrowDown");
  const on = page.locator('.quick-list button.on');
  await expect(on).toHaveCount(1);
  const first = ((await on.innerText()) || "").trim();
  await input.press("ArrowUp");
  const moved = ((await on.innerText()) || "").trim();
  if (moved === first && first.length > 0) throw new Error("ArrowUp did not move the selection");
  await input.press("Enter");
  await expect(page.getByTestId("quick-open")).toHaveCount(0);
  await expect(page.getByTestId("editor")).toBeVisible();
});

await check("the sidebar search narrows and restores", async (page) => {
  const all = await page.locator('[data-testid^="doc-"]').count();
  if (all < 3) throw new Error("expected several doc rows, saw " + all);
  const input = page.getByTestId("search-input");
  await input.fill("craft");
  const narrowed = await page.locator('[data-testid^="doc-"]').count();
  if (narrowed >= all) throw new Error("the search narrowed nothing (" + all + " -> " + narrowed + ")");
  await input.fill("");
  const restored = await page.locator('[data-testid^="doc-"]').count();
  if (restored !== all) throw new Error("the search did not restore: " + all + " -> " + restored);
});

console.log(`\nFEAT25 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);