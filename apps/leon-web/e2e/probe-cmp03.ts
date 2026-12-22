/**
 * CMP-03 probe — the block row's right-click menu.
 *
 * Eight checks: a right-click opening the block menu on the row it came from
 * and docking it on that row's floating-toolbar anchor, Copy writing the
 * clipboard and closing
 * the surface, the ⋯ and the right-click being ONE menu, both close paths
 * (Escape and a pointerdown outside it), the menu acting on the row under the
 * cursor rather than the previous selection, Move down reordering, and the
 * motion pair — the shared pop-in, and reduced motion dropping it.
 *
 * Console errors are collected and filtered (house clean() pattern); one
 * browser per check so a leak cannot mask another check's console error.
 */
import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";

declare global {
  interface Window { __clip: string[] }
}

const URL = "http://localhost:5173";
/** The demo doc — 33 blocks, so every index a check needs really exists. */
const DOC = "doc-demo-0001";

const clean = (errs: string[]) =>
  errs.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));

let pass = 0;
let fail = 0;

async function check(name: string, fn: (page: Page) => Promise<void>, reduced = false) {
  const browser = await chromium.launch();
  const context = await browser.newContext(reduced ? { reducedMotion: "reduce" } : {});
  const page = await context.newPage();
  const errs: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errs.push(m.text());
  });
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(URL, { waitUntil: "networkidle" });
  try {
    await fn(page);
    pass += 1;
    console.log("PASS", name);
  } catch (e) {
    fail += 1;
    console.log("FAIL", name);
    console.log("  ", String(e).split("\n").slice(0, 4).join("\n   "));
  }
  const bad = clean(errs);
  if (bad.length > 0) console.log("  console:", bad.length, "—", bad[0]);
  await browser.close();
}

/** The clipboard stub: writes land in window.__clip so a headless page can read
 *  them back without a permission grant. */
const stubClipboard = (page: Page) =>
  page.addInitScript(() => {
    window.__clip = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (t: string) => { window.__clip.push(t); return Promise.resolve(); },
        readText: () => Promise.resolve(window.__clip.at(-1) ?? ""),
      },
    });
  });

const firstClip = (page: Page) => page.evaluate(() => window.__clip.at(-1) ?? "");

/** The block rows, scoped to the editor column exactly like the journey does. */
const rows = (page: Page) => page.locator('#editor > .col > div[data-testid^="block-"]');

const openDoc = async (page: Page, id = DOC) => {
  await page.getByTestId("doc-" + id).click();
  await expect(page.getByTestId("editor")).toBeVisible();
  await expect(rows(page).first()).toBeVisible();
};

/** Right-click a row: it becomes the selection and the menu opens on it. */
const rightClickRow = async (page: Page, i: number) => {
  const row = page.getByTestId("block-" + i);
  await row.scrollIntoViewIfNeeded();
  await row.click({ button: "right" });
  await expect(page.getByTestId("block-menu")).toBeVisible();
};

const textOf = async (page: Page, i: number) =>
  ((await page.getByTestId("block-" + i).innerText()) || "").trim();

// ── 1 ────────────────────────────────────────────────────────────────────────
await check("right-click opens the block menu on the row it came from", async (page) => {
  await openDoc(page);
  const row = page.getByTestId("block-2");
  await row.scrollIntoViewIfNeeded();
  await row.click({ button: "right" });
  const menu = page.getByTestId("block-menu");
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute("role", "menu");
  // The right-click IS the selection — that is what makes the menu act here.
  await expect(row).toHaveClass(/selected/);
  for (const id of ["bm-up", "bm-down", "bm-copy", "bm-dup", "bm-del"]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  // Docking: the menu hangs off the floating toolbar's anchor, and that toolbar
  // itself floats ABOVE the block — so the honest target is the toolbar, not the
  // row. Computed `top` (not boundingBox) because the pop-in scales the box
  // while it runs; `top` is transform-free and both share #editor as offset
  // parent, so the two values are directly comparable.
  const topOf = async (pg: Page, sel: string) =>
    parseFloat(await pg.locator(sel).first().evaluate((n) => getComputedStyle(n).top));
  const pillTop = await topOf(page, "#editor > .block-toolbar");
  const menuTop = await topOf(page, "#editor > .block-menu");
  // The row is position:relative, so its computed `top` is 0 — take its offset
  // from #editor's own box instead. The row does not animate, so its box is
  // honest here; only the toolbar and the menu need computed values.
  const edBox = await page.locator("#editor").boundingBox();
  const rowBox = await row.boundingBox();
  if (edBox === null || rowBox === null) throw new Error("the editor or the row has no box");
  const rowTop = rowBox.y - edBox.y;
  if (Math.abs(menuTop - (pillTop + 38)) > 0.5) {
    throw new Error(`menu not docked on its toolbar anchor: menu=${menuTop} pill=${pillTop}`);
  }
  if (menuTop > rowTop + 8) {
    throw new Error(`menu opened away from its toolbar: menu=${menuTop} row=${rowTop}`);
  }
});

// ── 2 ────────────────────────────────────────────────────────────────────────
await check("Copy writes the clipboard and closes the menu", async (page) => {
  await stubClipboard(page);
  await page.goto(URL, { waitUntil: "networkidle" });
  await openDoc(page);
  await rightClickRow(page, 1);
  await page.getByTestId("bm-copy").click();
  await expect(page.getByTestId("block-menu")).toHaveCount(0);
  await expect.poll(async () => (await firstClip(page)).length, { timeout: 20000 }).toBeGreaterThan(0);
  const clip = await firstClip(page);
  if (clip.length === 0) throw new Error("Copy wrote nothing to the clipboard");
});

// ── 3 ────────────────────────────────────────────────────────────────────────
await check("the ⋯ and a right-click open the same surface", async (page) => {
  await openDoc(page);
  await page.keyboard.press("Meta+a"); // the pill's own selection path
  await page.getByTestId("bt-more").click();
  await expect(page.getByTestId("block-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("block-menu")).toHaveCount(0);
  // Same testids, same role, same items — one menu, two entry points.
  await rightClickRow(page, 2);
  await expect(page.getByTestId("block-menu")).toHaveAttribute("role", "menu");
  await expect(page.getByTestId("bm-copy")).toBeVisible();
  await expect(page.getByTestId("bm-del")).toBeVisible();
});

// ── 4 ────────────────────────────────────────────────────────────────────────
await check("Escape and an outside pointerdown both close the menu", async (page) => {
  await openDoc(page);
  await rightClickRow(page, 2);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("block-menu")).toHaveCount(0);

  await rightClickRow(page, 2);
  // A LEFT click outside the menu closes it. A right-click would re-open it on
  // the new row, so the outside target has to be a plain click.
  await page.getByTestId("block-5").click();
  await expect(page.getByTestId("block-menu")).toHaveCount(0);
});

// ── 5 ────────────────────────────────────────────────────────────────────────
await check("the menu acts on the row under the cursor, not the last selection", async (page) => {
  await openDoc(page);
  const set = rows(page);
  const before = await set.count();
  const src = await textOf(page, 3);
  // Select everything first, so the duplicate cannot act on block 3 merely
  // because block 3 happened to be the last selection.
  await page.keyboard.press("Meta+a");
  await rightClickRow(page, 3);
  await page.getByTestId("bm-dup").click();
  await expect(page.getByTestId("block-menu")).toHaveCount(0);
  if ((await set.count()) !== before + 1) throw new Error("duplicate did not grow the doc");
  const twin = await textOf(page, 4); // dupBlock inserts at pillAnchor + 1
  if (twin !== src) throw new Error(`the copy landed on the wrong row: ${JSON.stringify(twin.slice(0, 40))}`);
});

// ── 6 ────────────────────────────────────────────────────────────────────────
await check("Move down reorders the row the menu came from", async (page) => {
  await openDoc(page);
  const a = await textOf(page, 1);
  const b = await textOf(page, 2);
  await rightClickRow(page, 1);
  await page.getByTestId("bm-down").click();
  const now1 = await textOf(page, 1);
  const now2 = await textOf(page, 2);
  if (now1 !== b) throw new Error("move down did not take the row below");
  if (now2 !== a) throw new Error("the row below did not take the moved one");
});

// ── 7 ────────────────────────────────────────────────────────────────────────
await check("the menu rides the shared pop-in", async (page) => {
  await openDoc(page);
  await rightClickRow(page, 2);
  await expect(page.getByTestId("block-menu")).toHaveCSS("animation-name", "block-pop-in");
});

// ── 8 ────────────────────────────────────────────────────────────────────────
await check("reduced motion kills the menu entrance", async (page) => {
  await openDoc(page);
  await rightClickRow(page, 2);
  await expect(page.getByTestId("block-menu")).toHaveCSS("animation-name", "none");
}, true);

console.log(`\nCMP03 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);