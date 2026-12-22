/**
 * CMP-06 probe — the collection row in the sidebar.
 *
 * Ten checks: the row carrying a glyph, its name and a live doc-count badge;
 * a right-click opening the collection menu on the row it came from; the ⋯ and
 * the right-click being ONE surface; both close paths (Escape and a pointerdown
 * outside it); the expand caret revealing the collection's members and opening
 * their docs; Open collection selecting the row and showing its view; Copy name
 * writing the clipboard; Rename and Remove acting on a local collection; the
 * ⋯ revealing on opacity alone with no layout shift; and reduced motion
 * dropping the menu entrance.
 *
 * Console errors are collected and filtered (house clean() pattern); one
 * browser per check so a leak cannot mask another check's console error.
 */
import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Locator, Page } from "playwright";

declare global {
  interface Window { __clip: string[] }
}

const URL = "http://localhost:5173";
/** The demo doc — open first so the collection "+" always has a doc to seed. */
const DOC = "doc-demo-0001";

const clean = (errs: string[]) =>
  errs.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));

let pass = 0;
let fail = 0;

/** The clipboard stub: writes land in window.__clip so a headless page can read
 *  them back without a permission grant. Installed before every navigation. */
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
  await stubClipboard(page);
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

/** Every collection row in the sidebar, in render order. */
const colRows = (page: Page) => page.locator(".sidebar .colrow");

/** The row's id, read off its own button's testid — never hardcoded. */
const colIdOf = async (row: Locator) => {
  const t = await row.locator("button").first().getAttribute("data-testid");
  return (t ?? "").slice("col-".length);
};

const firstColId = async (page: Page) => colIdOf(colRows(page).first());

/** The name as rendered — the row's name span carries no text-transform, so
 *  this is the live model's name rather than the menu head's uppercased one. */
const nameOf = async (row: Locator) => ((await row.locator(".trunc").innerText()) || "").trim();

/** Hover a row, then click one of its revealed controls. The caret and the ⋯
 *  sit at opacity 0 with pointer-events none until the row is hovered, so a
 *  bare click would land on the row button underneath instead. */
const revealThenClick = async (wrap: Locator, testid: string) => {
  await wrap.hover();
  await wrap.getByTestId(testid).click();
};

// ── 1 ────────────────────────────────────────────────────────────────────────
await check("the row carries a glyph, its name and a live doc count", async (page) => {
  await page.getByTestId("doc-" + DOC).click();
  await page.getByTestId("collection-new").click();
  // Both snapshot collections are empty, so the badge gets a non-trivial value
  // from the row the "+" just seeded — otherwise the member count is vacuous.
  const row = colRows(page).last();
  await row.scrollIntoViewIfNeeded();
  const id = await colIdOf(row);
  await expect(row.locator(".col-glyph")).toHaveText("▤");
  const name = await nameOf(row);
  if (name.length === 0) throw new Error("the collection row has no name");
  const badge = row.getByTestId("col-count-" + id);
  await expect(badge).toBeVisible();
  const n = ((await badge.innerText()) || "").trim();
  if (!/^\d+$/.test(n)) throw new Error(`the doc-count badge is not a number: ${n}`);
  if (Number(n) < 1) throw new Error(`the seeded collection has no docs to count: ${n}`);
  // Expanding must reveal exactly that many members: the badge and the member
  // list are derived from the same effectiveDocIds call.
  await revealThenClick(row, "col-caret-" + id);
  const kids = page.getByTestId("col-kids-" + id);
  await expect(kids).toBeVisible();
  await expect(kids.locator('[data-testid^="col-kid-"]')).toHaveCount(Number(n));
});

// ── 2 ────────────────────────────────────────────────────────────────────────
await check("right-click opens the menu on the row it came from", async (page) => {
  const rows = colRows(page);
  const target = rows.nth(Math.min(1, (await rows.count()) - 1));
  await target.scrollIntoViewIfNeeded();
  const id = await colIdOf(target);
  await target.getByTestId("col-" + id).click({ button: "right" });
  const menu = page.getByTestId("colrow-menu");
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute("role", "menu");
  const name = await nameOf(target);
  const head = ((await menu.locator(".colrow-menu-head").innerText()) || "").trim();
  if (head.toLowerCase() !== name.toLowerCase()) {
    throw new Error(`the menu head "${head}" is not the row "${name}" it came from`);
  }
  // It rides the document row menu's reveal — one motion language across the
  // chrome surfaces — and escapes the sidebar's scroll container.
  await expect(menu).toHaveCSS("animation-name", "wb-ctx-in");
  await expect(menu).toHaveCSS("position", "fixed");
});

// ── 3 ────────────────────────────────────────────────────────────────────────
await check("the ⋯ and a right-click open the same surface", async (page) => {
  const wrap = colRows(page).first();
  await wrap.scrollIntoViewIfNeeded();
  const id = await colIdOf(wrap);
  await revealThenClick(wrap, "colmore-" + id);
  const menu = page.getByTestId("colrow-menu");
  await expect(menu).toBeVisible();
  const items = await menu.locator('[data-testid^="colmenu-"]').allInnerTexts();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await wrap.getByTestId("col-" + id).click({ button: "right" });
  await expect(menu).toBeVisible();
  const fromCtx = await menu.locator('[data-testid^="colmenu-"]').allInnerTexts();
  if (items.length < 3) throw new Error(`the menu is too small to compare: ${items.length}`);
  if (JSON.stringify(items) !== JSON.stringify(fromCtx)) {
    throw new Error(`the two entry points open different menus: ${items} vs ${fromCtx}`);
  }
});

// ── 4 ────────────────────────────────────────────────────────────────────────
await check("Escape and an outside pointerdown both close the menu", async (page) => {
  const wrap = colRows(page).first();
  await wrap.scrollIntoViewIfNeeded();
  const id = await colIdOf(wrap);
  const menu = page.getByTestId("colrow-menu");
  await wrap.getByTestId("col-" + id).click({ button: "right" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await wrap.getByTestId("col-" + id).click({ button: "right" });
  await expect(menu).toBeVisible();
  // A pointerdown anywhere outside the menu — and not its own trigger — closes it.
  await page.getByTestId("editor").click({ position: { x: 6, y: 6 } });
  await expect(menu).toHaveCount(0);
});

// ── 5 ────────────────────────────────────────────────────────────────────────
await check("expand reveals the collection's members and opens their docs", async (page) => {
  await page.getByTestId("doc-" + DOC).click();
  // The snapshot's collections are empty, so drive the real "+" — it seeds the
  // new collection with the open doc, which is the member this check needs.
  await page.getByTestId("collection-new").click();
  const wrap = colRows(page).last();
  await wrap.scrollIntoViewIfNeeded();
  const id = await colIdOf(wrap);
  const caret = wrap.getByTestId("col-caret-" + id);
  await revealThenClick(wrap, "col-caret-" + id);
  await expect(caret).toHaveAttribute("aria-expanded", "true");
  const kids = page.getByTestId("col-kids-" + id);
  await expect(kids).toBeVisible();
  const kid = kids.locator('[data-testid^="col-kid-"]').first();
  if ((await kid.count()) === 0) throw new Error("this collection has no members to open");
  const kidId = ((await kid.getAttribute("data-testid")) ?? "").slice("col-kid-".length);
  await kid.click();
  await expect(page.getByTestId("editor")).toBeVisible();
  await expect(page.getByTestId("doc-" + kidId)).toHaveClass(/on/);
  // And the caret collapses it again.
  await revealThenClick(wrap, "col-caret-" + id);
  await expect(kids).toHaveCount(0);
});

// ── 6 ────────────────────────────────────────────────────────────────────────
await check("Open collection selects the row and shows its view", async (page) => {
  const wrap = colRows(page).first();
  await wrap.scrollIntoViewIfNeeded();
  const id = await colIdOf(wrap);
  const row = wrap.getByTestId("col-" + id);
  await row.click({ button: "right" });
  const menu = page.getByTestId("colrow-menu");
  await expect(menu).toBeVisible();
  await menu.getByTestId("colmenu-open").click();
  await expect(menu).toHaveCount(0);
  await expect(row).toHaveClass(/on/);
  await expect(page.getByTestId("colmode-table")).toBeVisible();
});

// ── 7 ────────────────────────────────────────────────────────────────────────
await check("Copy name writes the clipboard and closes the menu", async (page) => {
  const wrap = colRows(page).first();
  await wrap.scrollIntoViewIfNeeded();
  const id = await colIdOf(wrap);
  const name = await nameOf(wrap);
  await wrap.getByTestId("col-" + id).click({ button: "right" });
  const menu = page.getByTestId("colrow-menu");
  await expect(menu).toBeVisible();
  await menu.getByTestId("colmenu-copy").click();
  await expect(menu).toHaveCount(0);
  await expect.poll(() => firstClip(page), { timeout: 20000 }).toBe(name);
});

// ── 8 ────────────────────────────────────────────────────────────────────────
await check("Rename renames a local collection and Remove takes it away", async (page) => {
  await page.getByTestId("doc-" + DOC).click();
  await page.getByTestId("collection-new").click();
  const rows = colRows(page);
  const wrap = rows.last();
  await wrap.scrollIntoViewIfNeeded();
  const id = await colIdOf(wrap);
  const row = wrap.getByTestId("col-" + id);
  await row.click({ button: "right" });
  const menu = page.getByTestId("colrow-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByTestId("colmenu-rename")).toBeVisible();
  await menu.getByTestId("colmenu-rename").click();
  const input = page.getByTestId("col-rename-" + id);
  await expect(input).toBeVisible();
  await input.fill("Probe Collection");
  await input.press("Enter");
  await expect(row).toContainText("Probe Collection");
  await expect(page.getByTestId("col-rename-" + id)).toHaveCount(0);
  // Remove it again — the row leaves the sidebar entirely.
  await row.click({ button: "right" });
  await expect(menu).toBeVisible();
  await menu.getByTestId("colmenu-remove").click();
  await expect(page.getByTestId("col-" + id)).toHaveCount(0);
});

// ── 9 ────────────────────────────────────────────────────────────────────────
await check("the ⋯ reveals on opacity alone — no layout shift", async (page) => {
  const wrap = colRows(page).first();
  await wrap.scrollIntoViewIfNeeded();
  const id = await colIdOf(wrap);
  const row = wrap.locator("button").first();
  const more = wrap.getByTestId("colmore-" + id);
  const caret = wrap.getByTestId("col-caret-" + id);
  const before = await row.boundingBox();
  await expect(more).toHaveCSS("opacity", "0");
  await expect(caret).toHaveCSS("opacity", "0");
  await wrap.hover();
  await expect(more).toHaveCSS("opacity", "1");
  await expect(caret).toHaveCSS("opacity", "1");
  const after = await row.boundingBox();
  if (before === null || after === null) throw new Error("the collection row has no box");
  if (Math.abs(before.x - after.x) > 0.5 || Math.abs(before.width - after.width) > 0.5) {
    throw new Error(
      `the row shifted when its controls revealed: ` +
        `${before.x}/${before.width} -> ${after.x}/${after.width}`,
    );
  }
});

// ── 10 ───────────────────────────────────────────────────────────────────────
await check("reduced motion kills the menu entrance", async (page) => {
  const wrap = colRows(page).first();
  await wrap.scrollIntoViewIfNeeded();
  const id = await colIdOf(wrap);
  await wrap.getByTestId("col-" + id).click({ button: "right" });
  const menu = page.getByTestId("colrow-menu");
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS("animation-name", "none");
  // Chromium reports a killed animation's duration as 1e-05s, not 0s, so the
  // contract is asserted numerically: the entrance is effectively gone.
  const dur = await menu.evaluate((el) => parseFloat(getComputedStyle(el).animationDuration));
  if (!(dur < 0.001)) throw new Error(`the menu entrance still runs for ${dur}s`);
  // The hover reveal is instant too — no transition left running on the ⋯.
  await expect(wrap.getByTestId("colmore-" + id)).toHaveCSS("transition-property", "none");
}, true);

console.log(`\nCMP06 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);