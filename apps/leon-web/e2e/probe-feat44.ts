// FEAT-44 — document permissions, driven end to end.
//
// The reference surface is the idea app's PermissionsAPI: a
// DocumentAccessRequest / Permission / PermissionsResult triple that governs
// who may view or edit a document. Every check here goes through the real
// UI — a document row's menu opens the panel, the pickers and the request
// buttons write the record, and a reload proves it persisted.
//
// Run from apps/leon-web:  bun e2e/probe-feat44.ts

import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";

const APP = "http://localhost:5173";

/** One text block — the smallest document in the vault, so a read-only verdict
 *  has nothing else in it to muddy the assertion. */
const RULES = "1DE92A9F-3A1B-4D15-857A-7820AF71BEB5";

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
  await page.goto(APP, { waitUntil: "networkidle" });
  try { await fn(page); pass += 1; console.log("PASS", name); }
  catch (e) { fail += 1; console.log("FAIL", name); console.log("  ", String(e).split("\n").slice(0, 4).join("\n   ")); }
  const bad = clean(errs);
  if (bad.length > 0) console.log("  console:", bad.length, "—", bad[0]);
  await browser.close();
}

const openDoc = async (page: Page, docId: string): Promise<void> => {
  await page.getByTestId("doc-" + docId).click();
  await expect(page.getByTestId("editor")).toBeVisible();
};

/** The row's overflow menu. The ⋯ is a SIBLING of the row button inside the
 *  .docrow wrapper (a button cannot nest a button), hidden at rest by opacity
 *  only — so hover the wrapper first, exactly as the journey's menu step does. */
const openRowMenu = async (page: Page, docId: string): Promise<void> => {
  const row = page.locator(".docrow").filter({ has: page.getByTestId("doc-" + docId) }).first();
  await row.hover();
  await row.locator(".docrow-more").click();
  await expect(page.getByTestId("docrow-menu")).toBeVisible();
};

const openPerm = async (page: Page, docId: string): Promise<void> => {
  await openRowMenu(page, docId);
  await page.getByTestId("docrow-perm").click();
  await expect(page.getByTestId("perm-panel")).toBeVisible();
};

// ------------------------------------------------- 1. it opens, on the doc
await check("a document row's menu opens its permissions", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  await expect(page.getByTestId("perm-doc")).toHaveText("Good Rules");
  // A document with no grants at all belongs to its owner.
  await expect(page.getByTestId("perm-role-me")).toHaveValue("owner");
});

// -------------------------------------------------------- 2. the empty state
await check("an unshared document says only you have access", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  await expect(page.getByTestId("perm-empty")).toBeVisible();
  await expect(page.getByTestId("perm-list")).toHaveCount(0);
  await expect(page.getByTestId("perm-reqs")).toHaveCount(0);
});

// ------------------------------------------------------- 3. grant a person
await check("adding a collaborator writes a grant row", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  await page.getByTestId("perm-add-name").fill("Ada");
  await page.getByTestId("perm-add").click();
  await expect(page.getByTestId("perm-row-Ada")).toBeVisible();
  await expect(page.getByTestId("perm-role-Ada")).toHaveValue("editor");
  await expect(page.getByTestId("perm-empty")).toHaveCount(0);
});

// ------------------------------------------------------ 4. the error state
await check("a blank name is the panel's own error state", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  await page.getByTestId("perm-add-name").fill("Ada");
  await page.getByTestId("perm-add").click();
  await expect(page.getByTestId("perm-row-Ada")).toBeVisible();
  await page.getByTestId("perm-add-name").fill("   ");
  await page.getByTestId("perm-add").click();
  await expect(page.getByTestId("perm-error")).toHaveText("Name a person");
  // No grant is written for a name the panel rejected.
  await expect(page.getByTestId("perm-list").locator(".perm-row")).toHaveCount(1);
});

// --------------------------------------------- 5. a role change, and it sticks
await check("the role picker changes a grant and survives a reload", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  await page.getByTestId("perm-add-name").fill("Ada");
  await page.getByTestId("perm-add").click();
  await page.getByTestId("perm-role-Ada").selectOption("viewer");
  await expect(page.getByTestId("perm-role-Ada")).toHaveValue("viewer");
  await page.reload({ waitUntil: "networkidle" });
  // After a reload the document is not the open one, so this also walks the
  // path where the row menu opens the document AND the panel together.
  await openPerm(page, RULES);
  await expect(page.getByTestId("perm-row-Ada")).toBeVisible();
  await expect(page.getByTestId("perm-role-Ada")).toHaveValue("viewer");
});

// ---------------------------------------------------------- 6. take it back
await check("removing a collaborator drops the row", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  await page.getByTestId("perm-add-name").fill("Ada");
  await page.getByTestId("perm-add").click();
  await page.getByTestId("perm-remove-Ada").click();
  await expect(page.getByTestId("perm-row-Ada")).toHaveCount(0);
  await expect(page.getByTestId("perm-empty")).toBeVisible();
});

// ------------------------------------------------- 7. read-only really is
await check("dropping your own grant makes the document read-only", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  await page.getByTestId("perm-role-me").selectOption("viewer");
  await expect(page.getByTestId("perm-role-me")).toHaveValue("viewer");
  await expect(page.getByTestId("perm-readonly")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("perm-panel")).toHaveCount(0);
  // The edit affordance never opens, so the write path is genuinely closed.
  await page.getByTestId("block-0").click();
  await expect(page.getByTestId("edit-area")).toHaveCount(0);
  await openPerm(page, RULES);
  await expect(page.getByTestId("perm-role-me")).toHaveValue("viewer");
});

// ------------------------------------------- 8. request, grant, write again
await check("requesting access and granting it restores the write", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  await page.getByTestId("perm-role-me").selectOption("viewer");
  await page.getByTestId("perm-request").click();
  await expect(page.getByTestId("perm-waiting")).toBeVisible();
  const req = page.locator('[data-testid^="perm-req-"]');
  await expect(req).toHaveCount(1);
  await page.locator('[data-testid^="perm-grant-"]').first().click();
  // Granting is what the request was for: the read-only notice clears at once.
  await expect(page.getByTestId("perm-readonly")).toHaveCount(0);
  await expect(page.getByTestId("perm-role-me")).toHaveValue("editor");
  await page.keyboard.press("Escape");
  await page.getByTestId("block-0").click();
  await expect(page.getByTestId("edit-area")).toBeVisible();
});

// --------------------------------------------------------- 9. the keys path
await check("the keyboard path closes it three ways", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  // Focus lands on the close button on open — deferred by a frame so the
  // menu's own pointerdown does not steal it back.
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-testid")))
    .toBe("perm-close");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("perm-panel")).toHaveCount(0);
  await openPerm(page, RULES);
  await page.getByTestId("perm-close").click();
  await expect(page.getByTestId("perm-panel")).toHaveCount(0);
  await openPerm(page, RULES);
  await page.getByTestId("perm-scrim").click({ position: { x: 4, y: 4 } });
  await expect(page.getByTestId("perm-panel")).toHaveCount(0);
});

// -------------------------------------------------------- 10. reduced motion
await check("reduced motion kills the enter", async (page) => {
  await openDoc(page, RULES);
  await openPerm(page, RULES);
  const dur = await page.$eval(".perm-panel", (el) => getComputedStyle(el).animationDuration);
  // A killed animation still reports a non-zero duration in Chromium.
  if (!(parseFloat(dur) < 0.001)) throw new Error("enter still runs: " + dur);
}, true);

console.log(`FEAT44 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);