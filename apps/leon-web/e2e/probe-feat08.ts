// FEAT-08 — real-time collaboration & shared spaces, driven end to end.
//
// The reference surface is idea's: a share dialog, presence avatars AND live
// co-editing cursors. Leon had the avatars and nothing else — the design
// attribute read "presence avatars only, no live co-editing cursors
// (single-user)". Every check here goes through the real UI: the avatar stack
// opens the shared-space roster, a comment written on a block places that
// author's caret on that block, and a second comment moves it.
//
// The roster/caret math is unit-covered (tests/presence.test.ts); the probe
// does not re-derive colours, only that a real contribution produces a real
// caret with a stable identity.
//
// Run from apps/leon-web:  bun e2e/probe-feat08.ts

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

/** The vault's document rows, in sidebar order. */
const docRowIds = async (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid^="doc-"]'))
      .map((el) => (el.getAttribute("data-testid") ?? "").slice("doc-".length))
      .filter((id) => id.length > 0),
  );

const openDoc = async (page: Page, docId: string): Promise<void> => {
  await page.getByTestId("doc-" + docId).click();
  await expect(page.getByTestId("editor")).toBeVisible();
};

/** The first document the app opens on its own — no click needed. */
const currentDocId = async (page: Page): Promise<string> =>
  page.evaluate(() => {
    const w = window as unknown as { __leonDocs?: { id: string }[] };
    return Array.isArray(w.__leonDocs) && w.__leonDocs.length > 0 ? (w.__leonDocs[0]?.id ?? "") : "";
  });

/** Open the shared-space roster from the avatar stack. */
const openRoster = async (page: Page): Promise<void> => {
  await page.getByTestId("avatars").click();
  await expect(page.getByTestId("pres-roster")).toBeVisible();
};

/** Click a block row so it becomes the editing block, then comment on it. */
const commentOnBlock = async (page: Page, row: number, text: string): Promise<void> => {
  await page.getByTestId("block-" + row).click();
  await page.getByTestId("comment-input").fill(text);
  await page.getByTestId("comment-add").click();
};

await check("the avatar stack opens the shared-space roster", async (page) => {
  await openDoc(page, await currentDocId(page));
  await expect(page.getByTestId("pres-roster")).toHaveCount(0);
  await openRoster(page);
  await expect(page.getByTestId("pres-roster")).toContainText("Shared space");
});

await check("the roster lists collaborators with a role and an idle state", async (page) => {
  await openDoc(page, await currentDocId(page));
  await openRoster(page);
  const rows = page.getByTestId("pres-roster").locator(".pres-row");
  await expect(rows.first()).toBeVisible();
  const n = await rows.count();
  expect(n).toBeGreaterThan(0);
  // Every row carries a name, a role and a presence state — none of them blank.
  for (let i = 0; i < n; i += 1) {
    const row = rows.nth(i);
    expect((await row.locator(".pres-name").innerText()).trim().length).toBeGreaterThan(0);
    expect((await row.locator(".pres-role").innerText()).trim().length).toBeGreaterThan(0);
    expect((await row.locator(".pres-state").innerText()).trim()).toBe("idle");
  }
});

await check("the keyboard path opens the roster and Escape closes it", async (page) => {
  await openDoc(page, await currentDocId(page));
  await page.getByTestId("avatars").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("pres-roster")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pres-roster")).toHaveCount(0);
});

await check("a comment places the author's caret on the block it was written on", async (page) => {
  await openDoc(page, await currentDocId(page));
  await expect(page.getByTestId("pres-caret-tim")).toHaveCount(0);
  await commentOnBlock(page, 0, "presence probe");
  await expect(page.getByTestId("pres-caret-tim")).toHaveCount(1);
  await expect(page.getByTestId("pres-caret-tim")).toBeVisible();
});

await check("the caret carries that collaborator's initials and a colour", async (page) => {
  await openDoc(page, await currentDocId(page));
  await commentOnBlock(page, 0, "identity probe");
  const caret = page.getByTestId("pres-caret-tim");
  await expect(caret).toHaveText("TI");
  const bg = await caret.evaluate((el) => getComputedStyle(el).backgroundColor);
  // A real colour, not the inherited background: hsl() resolves to rgb().
  expect(bg).toMatch(/^rgb/);
});

await check("a second comment moves the caret to the new block", async (page) => {
  await openDoc(page, await currentDocId(page));
  await commentOnBlock(page, 0, "first");
  await expect(page.getByTestId("pres-caret-tim")).toHaveCount(1);
  await commentOnBlock(page, 1, "second");
  // One caret per author, pinned to their LAST block — the old one is gone.
  await expect(page.getByTestId("pres-caret-tim")).toHaveCount(1);
  await expect(page.getByTestId("block-0").locator(".pres-caret")).toHaveCount(0);
  await expect(page.getByTestId("block-1").locator(".pres-caret")).toHaveCount(1);
});

await check("the caret is drawn inside its own row, so it scrolls with content", async (page) => {
  await openDoc(page, await currentDocId(page));
  await commentOnBlock(page, 0, "scroll probe");
  const row = await page
    .getByTestId("pres-caret-tim")
    .evaluate((el) => el.closest('[data-testid^="block-"]')?.getAttribute("data-testid") ?? "");
  expect(row).toBe("block-0");
});

await check("the roster reports the collaborator as editing once they have a caret", async (page) => {
  await openDoc(page, await currentDocId(page));
  await commentOnBlock(page, 0, "state probe");
  await openRoster(page);
  await expect(page.getByTestId("pres-row-tim").locator(".pres-state")).toHaveText("editing");
});

await check("carets are per document — another document shows none", async (page) => {
  const ids = await docRowIds(page);
  const a = ids[0] ?? "";
  const b = ids[1] ?? a;
  await openDoc(page, a);
  await commentOnBlock(page, 0, "per-doc probe");
  await expect(page.getByTestId("pres-caret-tim")).toHaveCount(1);
  if (b !== a && b.length > 0) {
    await openDoc(page, b);
    await expect(page.getByTestId("pres-caret-tim")).toHaveCount(0);
    await openDoc(page, a);
    await expect(page.getByTestId("pres-caret-tim")).toHaveCount(1);
  }
});

await check("reduced motion takes the enter animations out", async (page) => {
  await openDoc(page, await currentDocId(page));
  await commentOnBlock(page, 0, "motion probe");
  await openRoster(page);
  const dur = await page.getByTestId("pres-roster").evaluate((el) => getComputedStyle(el).animationDuration);
  // Chromium reports a killed animation as 1e-05s.
  expect(parseFloat(dur)).toBeLessThan(0.001);
}, true);

console.log(`FEAT08 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);