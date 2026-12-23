// FEAT-42 — block conflict resolution, driven end to end.
//
// A three-way merge needs an ANCESTOR, and leon's ancestor is the copy of a
// document as the app first saw it. So every check here opens a document
// (capturing the base), moves ONE side in the editor, and only then moves
// the other — through a rewritten /leon-live.json registered AFTER load,
// which is exactly the "the space moved while you were typing" case.
//
// Run from apps/leon-web:  bun e2e/probe-feat42.ts

import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setTableCell } from "@leon/core";

const APP = "http://localhost:5173";
const SNAP = fileURLToPath(new URL("../public/leon-live.json", import.meta.url));

/** One empty text block — the smallest document in the vault, so a single
 *  edited block is the whole story and nothing else can muddy a verdict. */
const RULES = "1DE92A9F-3A1B-4D15-857A-7820AF71BEB5";
/** Twelve children including the only table in the vault. */
const KITCHEN = "8D94827C-77E6-46D1-8E3B-3436E1E98F21";
/** Thirty-two children, mostly prose — two independent blocks to fight over. */
const GETTING = "88b74a02-9b56-fa2f-8256-a841dc18c796";

interface SnapBlock { id: string; type?: string; markdown?: string }
interface LeonSnap { docs: { id: string; title?: string; block?: { content?: SnapBlock[] } }[] }

const pristine = (): LeonSnap => JSON.parse(readFileSync(SNAP, "utf8")) as LeonSnap;

const blockIdAt = (docId: string, i: number): string =>
  pristine().docs.find((d) => d.id === docId)?.block?.content?.[i]?.id ?? "";

const tableMarkdown = (docId: string): string =>
  pristine().docs.find((d) => d.id === docId)?.block?.content?.find((c) => c.id === blockIdAt(docId, 3))?.markdown ?? "";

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

/** Serve a rewritten snapshot to every fetch AFTER this point. Registered
 *  after load, so the vault's own first fetch already succeeded and the
 *  ancestor stays the pristine copy — which is what makes the merge three-way. */
const serve = (page: Page, mutate: (s: LeonSnap) => void) =>
  page.route("**/leon-live.json", async (route) => {
    const s = pristine();
    mutate(s);
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(s) });
  });

const editRemote = (docId: string, blockId: string, markdown: string) => (s: LeonSnap): void => {
  const b = s.docs.find((d) => d.id === docId)?.block?.content?.find((c) => c.id === blockId);
  if (b !== undefined) b.markdown = markdown;
};

/** Click the badge and wait for the reconcile pass to finish. */
const resync = async (page: Page): Promise<void> => {
  const done = page.waitForResponse((r) => r.url().includes("leon-live.json"));
  await page.getByTestId("sync-badge").click();
  await done;
  await page.waitForTimeout(200); // the merge runs once the body has resolved
};

/** Open a document. Call ONCE — re-clicking the row re-imports it from the
 *  snapshot and discards edits that have not been persisted yet. */
const openDoc = async (page: Page, docId: string): Promise<void> => {
  await page.getByTestId("doc-" + docId).click();
  await expect(page.getByTestId("editor")).toBeVisible();
};

/** Move a block in the editor. Blur commits — the styled block render and the
 *  edit area are mutually exclusive, so fill-then-blur is the only write. */
const editBlock = async (page: Page, i: number, text: string): Promise<void> => {
  await page.getByTestId("block-" + i).click();
  await page.getByTestId("edit-area").fill(text);
  await page.locator("header h1").click(); // blur → commit
};

/** Move one cell of a table the way a user does: click the cell, type, Enter.
 *  Row 0 is the header and renders as <th>, so data rows are offset by one. */
const editCell = async (page: Page, blockIdx: number, cols: number, row: number, col: number, text: string): Promise<void> => {
  await page.getByTestId("block-" + blockIdx).locator("td").nth((row - 1) * cols + col).click();
  await page.getByTestId("table-cell-input").fill(text);
  await page.keyboard.press("Enter");
};

// ---------------------------------------------------------------- 1. silent
await check("a clean resync opens nothing", async (page) => {
  await openDoc(page, RULES);
  await resync(page);
  // Nothing moved on either side, so the merge is silent: no panel, no noise.
  await expect(page.getByTestId("conflict-panel")).toHaveCount(0);
});

// ------------------------------------------------------- 2. the conflict row
await check("a block both sides moved raises a conflict", async (page) => {
  const bid = blockIdAt(RULES, 0);
  await openDoc(page, RULES);
  await editBlock(page, 0, "mine");
  await serve(page, editRemote(RULES, bid, "theirs"));
  await resync(page);
  await expect(page.getByTestId("conflict-panel")).toBeVisible();
  await expect(page.getByTestId("conflict-row-" + bid)).toBeVisible();
});

// ------------------------------------------------------------ 3. both sides
await check("the row names the block and shows both copies", async (page) => {
  const bid = blockIdAt(RULES, 0);
  await openDoc(page, RULES);
  await editBlock(page, 0, "mine");
  await serve(page, editRemote(RULES, bid, "theirs"));
  await resync(page);
  const row = page.getByTestId("conflict-row-" + bid);
  await expect(row).toBeVisible();
  await expect(row.locator(".conflict-label")).toContainText("mine");
  await expect(row.locator(".conflict-theirs")).toContainText("theirs");
  await expect(row.getByText("Keep mine")).toBeVisible();
  await expect(row.getByText("Take theirs")).toBeVisible();
});

// ------------------------------------------------------------- 4. keep mine
await check("keep mine settles the row and keeps the local text", async (page) => {
  const bid = blockIdAt(RULES, 0);
  await openDoc(page, RULES);
  await editBlock(page, 0, "mine");
  await serve(page, editRemote(RULES, bid, "theirs"));
  await resync(page);
  await page.getByTestId("conflict-mine-" + bid).click();
  await expect(page.getByTestId("conflict-row-" + bid)).toHaveCount(0);
  // The panel STAYS OPEN — a settled row drops off the list, it does not
  // close the surface. With nothing left to settle, it says so.
  await expect(page.getByTestId("conflict-panel")).toBeVisible();
  await expect(page.getByTestId("conflict-empty")).toBeVisible();
  await expect(page.getByTestId("block-0")).toContainText("mine");
});

// ----------------------------------------------------------- 5. take theirs
await check("take theirs settles the row and takes the remote text", async (page) => {
  const bid = blockIdAt(RULES, 0);
  await openDoc(page, RULES);
  await editBlock(page, 0, "mine");
  await serve(page, editRemote(RULES, bid, "theirs"));
  await resync(page);
  await page.getByTestId("conflict-theirs-" + bid).click();
  await expect(page.getByTestId("conflict-row-" + bid)).toHaveCount(0);
  await expect(page.getByTestId("block-0")).toContainText("theirs");
});

// ----------------------------------------------------------- 6. resolve all
await check("resolve all settles every row in one pass", async (page) => {
  const a = blockIdAt(GETTING, 3);
  const b = blockIdAt(GETTING, 4);
  await openDoc(page, GETTING);
  await editBlock(page, 3, "first fight");
  await editBlock(page, 4, "second fight");
  await serve(page, (s) => {
    editRemote(GETTING, a, "their first")(s);
    editRemote(GETTING, b, "their second")(s);
  });
  await resync(page);
  await expect(page.getByTestId("conflict-row-" + a)).toBeVisible();
  await expect(page.getByTestId("conflict-row-" + b)).toBeVisible();
  await page.getByTestId("conflict-all-theirs").click();
  await expect(page.getByTestId("conflict-row-" + a)).toHaveCount(0);
  await expect(page.getByTestId("conflict-row-" + b)).toHaveCount(0);
  await expect(page.getByTestId("conflict-empty")).toBeVisible();
  await expect(page.getByTestId("block-3")).toContainText("their first");
  await expect(page.getByTestId("block-4")).toContainText("their second");
});

// ------------------------------------------------- 7. the table, cell by cell
await check("a table merges cell by cell across a decision", async (page) => {
  const tid = blockIdAt(KITCHEN, 3);
  await openDoc(page, KITCHEN);
  await editCell(page, 3, 3, 1, 0, "mine"); // data row 1, col 0
  await serve(page, (s) => {
    const b = s.docs.find((d) => d.id === KITCHEN)?.block?.content?.find((c) => c.id === tid);
    if (b !== undefined) b.markdown = setTableCell(tableMarkdown(KITCHEN), 2, 1, "theirs");
  });
  await resync(page);
  const row = page.getByTestId("conflict-row-" + tid);
  await expect(row).toBeVisible();
  // The decision is a TIE-BREAK, not an eraser: the other side's independent
  // cell survives the pick. This is the whole point of a cell-by-cell merge.
  await page.getByTestId("conflict-mine-" + tid).click();
  await expect(row).toHaveCount(0);
  const table = page.getByTestId("block-3");
  await expect(table).toContainText("mine");
  await expect(table).toContainText("theirs");
});

// --------------------------------------------------------- 8. the error state
await check("tables that disagree on column count report an error", async (page) => {
  const tid = blockIdAt(KITCHEN, 3);
  await openDoc(page, KITCHEN);
  await editCell(page, 3, 3, 1, 0, "mine");
  await serve(page, (s) => {
    const b = s.docs.find((d) => d.id === KITCHEN)?.block?.content?.find((c) => c.id === tid);
    if (b !== undefined) b.markdown = "| a | b |\n| --- | --- |\n| 1 | 2 |";
  });
  await resync(page);
  await expect(page.getByTestId("conflict-error")).toBeVisible();
  await expect(page.getByTestId("conflict-error")).toContainText("column count");
  await expect(page.getByTestId("conflict-row-" + tid)).toBeVisible();
});

// --------------------------------------------------------- 9. the keys path
await check("the keyboard path closes it three ways", async (page) => {
  const bid = blockIdAt(RULES, 0);
  await openDoc(page, RULES);
  await editBlock(page, 0, "mine");
  await serve(page, editRemote(RULES, bid, "theirs"));
  await resync(page);
  await expect(page.getByTestId("conflict-panel")).toBeVisible();
  // Focus lands on the close button on open — deferred by a frame so the
  // panel's own pointerdown does not steal it back.
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.getAttribute("data-testid")))
    .toBe("conflict-close");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("conflict-panel")).toHaveCount(0);
  await resync(page); // reopen through the badge
  await expect(page.getByTestId("conflict-panel")).toBeVisible();
  await page.getByTestId("conflict-close").click();
  await expect(page.getByTestId("conflict-panel")).toHaveCount(0);
  await resync(page);
  await expect(page.getByTestId("conflict-panel")).toBeVisible();
  await page.getByTestId("conflict-scrim").click({ position: { x: 4, y: 4 } });
  await expect(page.getByTestId("conflict-panel")).toHaveCount(0);
});

// -------------------------------------------------------- 10. reduced motion
await check("reduced motion kills the enter", async (page) => {
  const bid = blockIdAt(RULES, 0);
  await openDoc(page, RULES);
  await editBlock(page, 0, "mine");
  await serve(page, editRemote(RULES, bid, "theirs"));
  await resync(page);
  await expect(page.getByTestId("conflict-panel")).toBeVisible();
  const dur = await page.$eval(".conflict-panel", (el) => getComputedStyle(el).animationDuration);
  // A killed animation still reports a non-zero duration in Chromium.
  if (!(parseFloat(dur) < 0.001)) throw new Error("enter still runs: " + dur);
}, true);

console.log(`FEAT42 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);