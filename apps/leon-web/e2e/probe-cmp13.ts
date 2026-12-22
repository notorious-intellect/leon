/**
 * CMP-13 probe — the document row menu.
 *
 * Six checks: right-click docking the menu on the row (and the menu escaping
 * the sidebar's scroll container as a root-mounted, fixed-positioned popover),
 * the hover ⋯ opening the same surface, Star flipping the row glyph, Copy As
 * expanding in place and writing the clipboard, Move / Duplicate / Delete each
 * acting on their own row, and the two close paths plus the reduced-motion
 * fallback. Console errors are collected and filtered (house clean() pattern),
 * one browser per check so a leak can't mask another check's console error.
 */
import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";

declare global {
  interface Window { __clip: string[] }
}

const URL = "http://localhost:5173";
const DOC = "doc-plain-0003";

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

const titleOf = async (page: Page) =>
  ((await page.getByTestId("doc-" + DOC).locator(".trunc").innerText()) || "").trim();

/** Hover the row so the ⋯ leaves its opacity-0 resting state, then open it. */
const openViaHover = async (page: Page, id = DOC) => {
  await page.getByTestId("doc-" + id).scrollIntoViewIfNeeded();
  await page.getByTestId("doc-" + id).hover();
  await page.getByTestId("docrow-more-" + id).click();
  await expect(page.getByTestId("docrow-menu")).toBeVisible();
};

const openViaRightClick = (page: Page, id = DOC) =>
  page.getByTestId("doc-" + id).click({ button: "right" });

// 1. Right-click docks the menu on the row, headed with that row's title, and
//    the popover is a root-mounted sibling — not clipped by the sidebar.
await check("right-click docks the row menu on the row", async (page) => {
  const title = await titleOf(page);
  await openViaRightClick(page);
  const menu = page.getByTestId("docrow-menu");
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute("role", "menu");
  await expect(page.getByTestId("docrow-menu-head").locator(".trunc")).toHaveText(title);

  const inside = await page.evaluate(() => {
    const m = document.querySelector('[data-testid="docrow-menu"]');
    const side = document.querySelector(".sidebar");
    return m !== null && side !== null && side.contains(m);
  });
  if (inside) throw new Error("the menu is parented inside the sidebar and would be clipped");

  // Anchored at the row: the handler sets top to the row's top + 2px. Read the
  // COMPUTED top, not the box — the wb-ctx-in reveal is still scaling the box
  // when the menu first becomes visible, which would read as a 4px drift.
  await expect(menu).toHaveCSS("position", "fixed");
  const cssTop = await menu.evaluate((el) => Number.parseFloat(getComputedStyle(el).top));
  const rowBox = await page.getByTestId("doc-" + DOC).boundingBox();
  if (rowBox === null) throw new Error("no box for the row");
  if (Math.abs(cssTop - (rowBox.y + 2)) > 1.5) {
    throw new Error(`menu anchored at y=${cssTop.toFixed(1)}, row at y=${rowBox.y.toFixed(1)}`);
  }
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

// 2. The ⋯ is invisible at rest (opacity only — the title reserves its lane, so
//    revealing it never shifts layout) and opens the very same surface.
await check("the hover control reveals and opens the same menu", async (page) => {
  const more = page.getByTestId("docrow-more-" + DOC);
  await expect(more).toHaveAttribute("aria-haspopup", "menu");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(more).toHaveCSS("opacity", "0");
  // Park the row in view FIRST: hovering below the fold makes playwright scroll
  // the sidebar, and a scroll would read as "the trigger moved on hover".
  await page.getByTestId("doc-" + DOC).scrollIntoViewIfNeeded();
  const restBox = await more.boundingBox();

  await page.getByTestId("doc-" + DOC).hover();
  await expect(more).toHaveCSS("opacity", "1");
  // Opacity alone: the trigger never moves, so nothing reflows on hover.
  const hoverBox = await more.boundingBox();
  if (restBox !== null && hoverBox !== null) {
    if (Math.abs(restBox.x - hoverBox.x) > 0.5 || Math.abs(restBox.y - hoverBox.y) > 0.5) {
      throw new Error("the trigger moved on hover — the reveal is not opacity-only");
    }
  }

  await more.click();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("docrow-menu")).toBeVisible();
  await expect(page.getByTestId("docrow-open-tab")).toBeVisible();
});

// 3. Star is one source of truth: the row glyph and the menu's own label flip
//    together, and the row's title never shifts (the glyph rides a flex lane).
await check("Star flips the row glyph and the menu label together", async (page) => {
  await expect(page.getByTestId("doc-" + DOC).locator(".docrow-star")).toHaveCount(0);
  await openViaRightClick(page);
  await expect(page.getByTestId("docrow-star")).toHaveText("Star");
  await page.getByTestId("docrow-star").click();
  await expect(page.getByTestId("docrow-menu")).toHaveCount(0); // a pick closes the menu
  await expect(page.getByTestId("doc-" + DOC).locator(".docrow-star")).toHaveCount(1);

  await openViaRightClick(page);
  await expect(page.getByTestId("docrow-star")).toHaveText("Unstar");
  await expect(page.getByTestId("docrow-star")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("docrow-star").click();
  await expect(page.getByTestId("doc-" + DOC).locator(".docrow-star")).toHaveCount(0);
});

// 4. Copy As expands IN PLACE (an accordion, never a nested popover) and both
//    leaves write the clipboard — markdown keeps its syntax, plain text sheds it.
await check("Copy As expands in place and writes the clipboard", async (page) => {
  await stubClipboard(page);
  await page.goto(URL, { waitUntil: "networkidle" });
  // The demo document is the one whose markdown actually carries syntax (# and
  // **); the plain row is a single paragraph, so stripping it would prove
  // nothing there.
  const HEADED = "doc-demo-0001";
  await openViaRightClick(page, HEADED);
  const as = page.getByTestId("docrow-copyas");
  await expect(page.getByTestId("docrow-copyas-md")).toHaveCount(0);
  await as.click();
  await expect(as).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("docrow-copyas-md")).toBeVisible();
  await expect(page.getByTestId("docrow-copyas-text")).toBeVisible();

  await page.getByTestId("docrow-copyas-md").click();
  await expect(page.getByTestId("docrow-menu")).toHaveCount(0);
  const md = await firstClip(page);
  if (!md.startsWith("#")) throw new Error(`markdown copy lost its heading: ${JSON.stringify(md.slice(0, 40))}`);

  await openViaRightClick(page, HEADED);
  await page.getByTestId("docrow-copyas").click();
  await page.getByTestId("docrow-copyas-text").click();
  const text = await firstClip(page);
  // Assert on MARKDOWN SYNTAX, not on any lone "#": the demo doc also carries a
  // ::whiteboard: directive whose JSON has fill/stroke hex colours ("#FFE9A8"),
  // and those hashes are content, not syntax.
  if (/^#{1,6}\s/m.test(text)) throw new Error(`plain-text copy kept a heading: ${JSON.stringify(text.slice(0, 60))}`);
  if (/[*_]/.test(text)) throw new Error(`plain-text copy kept emphasis markers: ${JSON.stringify(text.slice(0, 60))}`);
});

// 5. Move / Duplicate / Delete each act on the row they were opened from — not
//    on whatever document happens to be open.
await check("Move, Duplicate and Delete act on their own row", async (page) => {
  const title = await titleOf(page);

  // Move to…: the collection list is real, and the doc lands in the collection.
  await openViaRightClick(page);
  await page.getByTestId("docrow-move").click();
  const cols = page.locator('[data-testid^="docrow-move-col-"]');
  const n = await cols.count();
  if (n === 0) throw new Error("Move to… listed no collections");
  const colId = ((await cols.first().getAttribute("data-testid")) ?? "").slice("docrow-move-col-".length);
  await cols.first().click();
  await expect(page.getByTestId("docrow-menu")).toHaveCount(0);
  await page.getByTestId("col-" + colId).click();
  await expect(page.getByTestId("collection-view")).toBeVisible();
  await expect(
    page.locator(`[data-testid="colrow-${DOC}"], [data-testid="colcard-${DOC}"]`),
  ).toBeVisible();

  // Duplicate: a "(copy)" row appears beside the original.
  await openViaRightClick(page);
  await page.getByTestId("docrow-dup").click();
  await expect(page.locator(".docrow").filter({ hasText: title + " (copy)" })).toHaveCount(1);
  await expect(page.getByTestId("doc-" + DOC)).toHaveCount(1); // the original survives

  // Delete: only the row it was opened from leaves the vault.
  await openViaRightClick(page);
  await page.getByTestId("docrow-del").click();
  await expect(page.getByTestId("doc-" + DOC)).toHaveCount(0);
  await expect(page.locator(".docrow").filter({ hasText: title + " (copy)" })).toHaveCount(1);
});

// 6. Both close paths work, and prefers-reduced-motion kills the reveal.
await check("Escape, an outside click and reduced motion all behave", async (page) => {
  await openViaRightClick(page);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("docrow-menu")).toHaveCount(0);

  await openViaHover(page);
  await page.getByTestId("editor").click({ position: { x: 400, y: 300 } });
  await expect(page.getByTestId("docrow-menu")).toHaveCount(0);

  await openViaHover(page);
  await expect(page.getByTestId("docrow-menu")).toHaveCSS("animation-name", "wb-ctx-in");
});

await check("reduced motion kills the popover reveal", async (page) => {
  await openViaRightClick(page);
  await expect(page.getByTestId("docrow-menu")).toHaveCSS("animation-name", "none");
}, true);

console.log(`\nCMP13 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);