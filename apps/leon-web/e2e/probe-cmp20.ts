/**
 * CMP-20 probe — the brand mark across the shell's four hosts.
 *
 * Five checks: the sidebar header at first paint, the workspace-menu identity
 * header (and that the header did not displace the menu rows), the templates
 * empty state, the share-sheet head, and the mark staying decorative — no tab
 * stop lands on it. Console errors are collected and filtered (house clean()
 * pattern), one browser per check so a leak can't mask another check's console
 * error.
 */
import { chromium } from "playwright";
import { expect } from "playwright/test";
import type { Page } from "playwright";

const URL = "http://localhost:5173";

const clean = (errs: string[]) =>
  errs.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));

let pass = 0;
let fail = 0;

async function check(name: string, fn: (page: Page) => Promise<void>) {
  const browser = await chromium.launch();
  const page = await browser.newPage();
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

// 1. The sidebar header renders the mark at the documented size, the doc canvas
//    never carries one, and the glyph actually paints at that edge length.
await check("sidebar header renders the brand mark", async (page) => {
  const mark = page.locator('.brandrow [data-testid="brand-mark"]');
  await expect(mark).toBeVisible();
  await expect(mark).toHaveAttribute("width", "18");
  await expect(mark).toHaveAttribute("height", "18");
  await expect(page.locator('#editor [data-testid="brand-mark"]')).toHaveCount(0);
  const box = await mark.boundingBox();
  if (box === null || Math.round(box.width) !== 18) {
    throw new Error(`mark painted at ${box === null ? "no box" : `${box.width}px`}`);
  }
});

// 2. Decorative everywhere: aria-hidden, focusable=false, and no tab stop.
await check("the mark is decorative and never a tab stop", async (page) => {
  const mark = page.locator('[data-testid="brand-mark"]');
  await expect(mark).toHaveAttribute("aria-hidden", "true");
  await expect(mark).toHaveAttribute("focusable", "false");
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    const id = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? "");
    if (id === "brand-mark") throw new Error("a tab stop landed on the mark");
  }
});

// 3. The workspace-menu identity header — and the rows beneath still work.
await check("workspace menu shows the identity header", async (page) => {
  await page.getByTestId("workspace-menu-btn").click();
  await expect(page.getByTestId("workspace-menu")).toBeVisible();
  const brand = page.locator(".ws-brand");
  await expect(brand.locator('[data-testid="brand-mark"]')).toBeVisible();
  await expect(brand.locator(".ws-brandname")).toHaveText("Notorious Intellect");
  await expect(page.getByTestId("ws-daily")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("workspace-menu")).toHaveCount(0);
});

// 4. The templates empty state carries the mark.
await check("templates empty state carries the mark", async (page) => {
  await page.getByTestId("templates-btn").click();
  await expect(page.getByTestId("tpl-view")).toBeVisible();
  await page.getByTestId("tpl-filter").fill("zzz");
  await expect(page.getByTestId("tpl-empty")).toBeVisible();
  await expect(page.getByTestId("tpl-empty").locator('[data-testid="brand-mark"]')).toBeVisible();
  await page.getByTestId("tpl-clear").click();
  await expect(page.getByTestId("tpl-empty")).toHaveCount(0);
});

// 5. The share sheet head carries the mark beside its title.
await check("share sheet head carries the mark", async (page) => {
  await page.getByTestId("share-btn").click();
  await expect(page.getByTestId("share-sheet")).toBeVisible();
  await expect(page.locator('.share-id [data-testid="brand-mark"]')).toBeVisible();
  await expect(page.locator(".share-id h2")).toHaveText("Share");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("share-scrim")).toHaveCount(0);
});

console.log(`\nCMP20 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);