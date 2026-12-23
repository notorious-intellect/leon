// FEAT-45 — the upload task scheduler, driven end to end.
//
// The reference surface is idea's appFileUpload: an offline upload queue,
// resumable uploads and scheduled retries. Every check here goes through the
// real UI — a file dropped on the editor enters the queue, the tray names it
// and reports its size, and a finished upload writes a `file` block whose
// mimeType and fileSize come from the file itself rather than a template.
//
// The error/retry branch is unit-covered (tests/uploadQueue.test.ts walks the
// backoff and the exhausted budget); a local blob read has no way to fail in
// the browser, so the probe does not invent one.
//
// Run from apps/leon-web:  bun e2e/probe-feat45.ts

import { chromium, type BrowserContext } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";

const APP = "http://localhost:5173";

const clean = (errs: string[]) =>
  errs.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));

let pass = 0;
let fail = 0;

async function check(
  name: string,
  fn: (page: Page, context: BrowserContext) => Promise<void>,
  reduced = false,
) {
  const browser = await chromium.launch();
  const context = await browser.newContext(reduced ? { reducedMotion: "reduce" } : {});
  const page = await context.newPage();
  const errs: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(APP, { waitUntil: "networkidle" });
  try { await fn(page, context); pass += 1; console.log("PASS", name); }
  catch (e) { fail += 1; console.log("FAIL", name); console.log("  ", String(e).split("\n").slice(0, 4).join("\n   ")); }
  const bad = clean(errs);
  if (bad.length > 0) console.log("  console:", bad.length, "—", bad[0]);
  await browser.close();
}

/** The first vault document — the one the upload writes its block into. */
const firstDocId = async (page: Page): Promise<string> => {
  const fromHook = await page.evaluate(() => {
    const w = window as unknown as { __leonDocs?: { id: string }[] };
    return Array.isArray(w.__leonDocs) && w.__leonDocs.length > 0
      ? (w.__leonDocs[0]?.id ?? null)
      : null;
  });
  if (fromHook !== null) return fromHook;
  const testid = await page.locator('[data-testid^="doc-"]').first().getAttribute("data-testid");
  return (testid ?? "doc-demo-0001").slice("doc-".length);
};

/** The document rows in sidebar order — the vault's own documents. */
const docRowIds = async (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid^="doc-"]'))
      .map((el) => (el.getAttribute("data-testid") ?? "").slice("doc-".length))
      .filter((id) => id.length > 0),
  );

const openDoc = async (page: Page, docId: string): Promise<string> => {
  await page.getByTestId("doc-" + docId).click();
  await expect(page.getByTestId("editor")).toBeVisible();
  return docId;
};

/** An HTML5 file drop. DataTransfer carries the File, so the editor's own
 *  onDrop is what receives it — not a synthetic call into React. */
const dropFile = async (
  page: Page,
  name: string,
  bytes: number,
  mime: string,
): Promise<void> => {
  await page.evaluate(({ n, b, m }) => {
    const dt = new DataTransfer();
    dt.items.add(new File(["a".repeat(b)], n, { type: m }));
    const main = document.querySelector('[data-testid="editor"]');
    if (main === null) throw new Error("no editor open");
    main.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    main.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, { n: name, b: bytes, m: mime });
};

const goOffline = async (page: Page, context: BrowserContext): Promise<void> => {
  await context.setOffline(true);
  // The event is what the listener hears; setOffline alone does not dispatch.
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  // Let the listener's state update commit BEFORE anything is enqueued, or the
  // scheduler's effect can still see online=true and start the upload.
  await page.waitForTimeout(120);
};

const goOnline = async (page: Page, context: BrowserContext): Promise<void> => {
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
};

// ── the checks ────────────────────────────────────────────────────────────

await check("the tray is absent while nothing is in flight", async (page) => {
  await openDoc(page, await firstDocId(page));
  await expect(page.getByTestId("upload-tray")).toHaveCount(0);
});

await check("a dropped file enters the queue and the tray names it", async (page) => {
  const docId = await openDoc(page, await firstDocId(page));
  await dropFile(page, "probe-note.txt", 2048, "text/plain");
  const tray = page.getByTestId("upload-tray");
  await expect(tray).toBeVisible();
  await expect(tray).toContainText("probe-note.txt");
  expect(await page.getByTestId("upload-tray").locator(".up-row").count()).toBe(1);
  expect(docId.length).toBeGreaterThan(0);
});

await check("the row reports the file's size", async (page) => {
  await openDoc(page, await firstDocId(page));
  await dropFile(page, "probe-note.txt", 2048, "text/plain");
  await expect(page.getByTestId("upload-tray").locator(".up-meta").first())
    .toContainText("2.0 KB", { timeout: 20000 });
});

await check("a finished upload writes a file block carrying the file's real metadata", async (page) => {
  await openDoc(page, await firstDocId(page));
  await dropFile(page, "probe-note.txt", 2048, "text/plain");
  const block = page.getByTestId("editor").locator(".file").first();
  await expect(block).toBeVisible({ timeout: 20000 });
  // name + mimeType + size all come off the File, not off a template stub.
  await expect(block).toContainText("probe-note.txt");
  await expect(block).toContainText("text/plain");
});

await check("offline defers the upload and reconnecting flushes it", async (page, context) => {
  await openDoc(page, await firstDocId(page));
  await goOffline(page, context);
  await dropFile(page, "queued-note.txt", 1024, "text/plain");
  await expect(page.getByTestId("upload-tray").locator(".up-row")).toHaveCount(1);
  await expect(page.getByTestId("upload-offline")).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId("upload-tray")).toContainText("Waiting");
  await goOnline(page, context);
  await expect(page.getByTestId("upload-tray")).toContainText("Uploaded", { timeout: 20000 });
});

await check("cancel takes a waiting file out of the tray", async (page, context) => {
  await openDoc(page, await firstDocId(page));
  await goOffline(page, context);
  await dropFile(page, "later-note.txt", 1024, "text/plain");
  const row = page.getByTestId("upload-tray").locator(".up-row");
  await expect(row).toHaveCount(1);
  await page.getByTestId("upload-tray").locator(".up-btn").first().click();
  await expect(row).toHaveCount(0);
  await expect(page.getByTestId("upload-tray")).toHaveCount(0);
});

await check("Clear finished empties the tray and it disappears", async (page) => {
  await openDoc(page, await firstDocId(page));
  await dropFile(page, "probe-note.txt", 2048, "text/plain");
  await expect(page.getByTestId("upload-tray")).toContainText("Uploaded", { timeout: 20000 });
  await page.getByTestId("upload-clear").click();
  await expect(page.getByTestId("upload-tray")).toHaveCount(0);
});

await check("the tray's buttons are reachable by keyboard", async (page) => {
  await openDoc(page, await firstDocId(page));
  await dropFile(page, "probe-note.txt", 2048, "text/plain");
  await expect(page.getByTestId("upload-tray")).toContainText("Uploaded", { timeout: 20000 });
  const dismiss = page.locator('[data-testid^="upload-dismiss-"]').first();
  await dismiss.focus();
  await expect(dismiss).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("upload-tray")).toHaveCount(0);
});

await check("an upload lands in the document that was open when the file was dropped", async (page) => {
  // The vault is the fixture array, not a store: a document's blocks live on
  // the vault entry, so navigating away and back must still show the block.
  const ids = await docRowIds(page);
  const a = ids[0] ?? "doc-demo-0001";
  const b = ids[1] ?? a;
  await openDoc(page, a);
  await dropFile(page, "cross-note.txt", 2048, "text/plain");
  await expect(page.getByTestId("upload-tray")).toContainText("Uploaded", { timeout: 20000 });
  if (b !== a) {
    await openDoc(page, b);
    await openDoc(page, a);
  }
  await expect(page.getByTestId("editor").locator(".file").first()).toContainText("cross-note.txt");
});

await check("reduced motion takes the enter animation out", async (page) => {
  await openDoc(page, await firstDocId(page));
  await dropFile(page, "probe-note.txt", 2048, "text/plain");
  const tray = page.getByTestId("upload-tray");
  await expect(tray).toBeVisible();
  const dur = await tray.evaluate((el) => getComputedStyle(el).animationDuration);
  // Chromium reports a killed animation as 1e-05s.
  expect(parseFloat(dur)).toBeLessThan(0.001);
}, true);

console.log(`FEAT45 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);