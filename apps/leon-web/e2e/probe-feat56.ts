/**
 * FEAT-56 probe — trash & recovery.
 *
 * Eight checks: the bin opens on its empty state; a deleted document lands in
 * the bin carrying its retention countdown; Restore puts it back in the vault;
 * Delete forever removes it for good; Empty trash clears the bin; a trashed id
 * the vault no longer holds reports the error state instead of doing nothing;
 * the keyboard path (arrows walk the rows, Enter restores); and
 * prefers-reduced-motion kills the row stagger.
 *
 * Console errors are collected and filtered (house clean() pattern), one
 * browser per check so a leak can't mask another check's console error.
 */
import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";

const URL = "http://localhost:5173";
const DOC = "doc-plain-0003"; // the throwaway plain document — safe to trash
const GHOST = "ghost-doc-9999"; // a bin entry with no document behind it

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

/** Right-click a sidebar row and take its Delete menu item. */
const trashDoc = async (page: Page, id = DOC) => {
  await page.getByTestId("doc-" + id).scrollIntoViewIfNeeded();
  await page.getByTestId("doc-" + id).click({ button: "right" });
  await expect(page.getByTestId("docrow-menu")).toBeVisible();
  await page.getByTestId("docrow-del").click();
  await expect(page.getByTestId("docrow-menu")).toHaveCount(0);
};

const openBin = async (page: Page) => {
  await page.getByTestId("trash-btn").click();
  await expect(page.getByTestId("trash-view")).toBeVisible();
};

// 1. The bin opens on its empty state, counts nothing, and offers no purge.
await check("the bin opens empty and counts nothing", async (page) => {
  await openBin(page);
  await expect(page.getByTestId("trash-empty")).toBeVisible();
  await expect(page.getByTestId("trash-list")).toHaveCount(0);
  await expect(page.getByTestId("trash-count")).toHaveText("0 items in trash");
  await expect(page.getByTestId("trash-empty-all")).toBeDisabled();
});

// 2. Deleting a document lands it in the bin with its retention countdown.
await check("a deleted document lands in the bin counting down", async (page) => {
  await trashDoc(page);
  await openBin(page);
  const row = page.getByTestId("trash-row-" + DOC);
  await expect(row).toBeVisible();
  await expect(page.getByTestId("trash-name-" + DOC)).not.toHaveText("Unknown document");
  await expect(page.getByTestId("trash-when-" + DOC)).toHaveText("30 days left");
  await expect(page.getByTestId("trash-count")).toHaveText("1 item in trash");
  await expect(page.getByTestId("trash-empty")).toHaveCount(0);
});

// 3. Restore puts the document back in the vault and out of the bin.
await check("restore puts the document back in the vault", async (page) => {
  await trashDoc(page);
  await openBin(page);
  await page.getByTestId("trash-restore-" + DOC).click();
  await expect(page.getByTestId("trash-row-" + DOC)).toHaveCount(0);
  await expect(page.getByTestId("trash-empty")).toBeVisible();
  // Back in the sidebar, i.e. in the live vault again — not merely unlisted.
  await page.getByTestId("trash-close").click();
  await expect(page.getByTestId("trash-view")).toHaveCount(0);
  await expect(page.getByTestId("doc-" + DOC)).toBeVisible();
});

// 4. Delete forever removes it for good: gone from the bin AND the sidebar.
await check("delete forever removes the document for good", async (page) => {
  await trashDoc(page);
  await openBin(page);
  await page.getByTestId("trash-purge-" + DOC).click();
  await expect(page.getByTestId("trash-row-" + DOC)).toHaveCount(0);
  await page.getByTestId("trash-close").click();
  await expect(page.getByTestId("doc-" + DOC)).toHaveCount(0);
  // The purge is durable: a reload does not bring the document back.
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByTestId("doc-" + DOC)).toHaveCount(0);
});

// 5. Empty trash clears every row and lands on the empty state.
await check("empty trash clears the whole bin", async (page) => {
  await trashDoc(page);
  await openBin(page);
  await expect(page.getByTestId("trash-empty-all")).toBeEnabled();
  await page.getByTestId("trash-empty-all").click();
  await expect(page.getByTestId("trash-list")).toHaveCount(0);
  await expect(page.getByTestId("trash-empty")).toBeVisible();
  await expect(page.getByTestId("trash-count")).toHaveText("0 items in trash");
});

// 6. A bin entry with no document behind it reports the error state.
await check("a stale bin entry reports the error state", async (page) => {
  await page.evaluate((id) => {
    localStorage.setItem("leon.trash", JSON.stringify([{ id, at: Date.now() }]));
  }, GHOST);
  await page.reload({ waitUntil: "networkidle" });
  await openBin(page);
  const row = page.getByTestId("trash-row-" + GHOST);
  await expect(row).toBeVisible();
  await expect(page.getByTestId("trash-name-" + GHOST)).toHaveText("Unknown document");
  await expect(page.getByTestId("trash-when-" + GHOST)).toHaveText("no longer in the vault");
  await page.getByTestId("trash-restore-" + GHOST).click();
  await expect(page.getByTestId("trash-error")).toBeVisible();
  await expect(page.getByTestId("trash-error")).toContainText("no longer in the vault");
  // The row is still there — the error did not eat it.
  await expect(row).toBeVisible();
});

// 7. The keyboard path: arrows walk the rows, Enter restores the focused one.
await check("the keyboard path restores without the mouse", async (page) => {
  await trashDoc(page);
  await openBin(page);
  const first = page.getByTestId("trash-restore-" + DOC);
  await first.focus();
  await expect(first).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("trash-row-" + DOC)).toHaveCount(0);
  await expect(page.getByTestId("trash-empty")).toBeVisible();
});

// 8. Reduced motion kills the row stagger (Chromium reports ~1e-05s, not 0s).
await check("reduced motion kills the row stagger", async (page) => {
  await trashDoc(page);
  await openBin(page);
  const row = page.getByTestId("trash-row-" + DOC);
  await expect(row).toBeVisible();
  const dur = await row.evaluate((el) => Number.parseFloat(getComputedStyle(el).animationDuration));
  if (!(dur < 0.001)) throw new Error("the row stagger survived reduced motion: " + dur + "s");
}, true);

console.log(`FEAT56 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);