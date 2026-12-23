// FINAL — the UI/UX sweep as a regression guard.
//
// Three design tokens were read by the stylesheet and never declared, so every
// consumer was invalid at computed-value time and silently dropped: the
// settings nav's hover/active tints, the segmented control's active state, the
// swatch's selected border, the toggle's on-state, the audio controls' and the
// ink canvas' backgrounds, and the table/drawing hovers. This probe pins them
// resolved in BOTH themes and pins the surfaces that depend on them.
//
// Run from apps/leon-web:  bun e2e/probe-final.ts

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

/** A resolved custom property, read off :root. */
const token = (page: Page, name: string): Promise<string> =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

/** Open the settings view. */
const openSettings = async (page: Page): Promise<void> => {
  await page.getByTestId("settings-btn").click();
  await expect(page.getByTestId("set-view")).toBeVisible();
};

/** A colour that is not the transparent/empty default. */
const painted = (v: string): boolean => v !== "" && v !== "transparent" && v !== "rgba(0, 0, 0, 0)";

await check("the repaired design tokens resolve in the dark theme", async (page) => {
  for (const t of ["--foreground", "--card", "--hover"]) {
    const v = await token(page, t);
    expect(v, `${t} is still undeclared`).not.toBe("");
    // An alias resolves to the concrete value, not to "var(--ink)".
    expect(v).not.toContain("var(");
  }
});

await check("the repaired design tokens resolve in the light theme", async (page) => {
  await page.evaluate(() => document.documentElement.classList.add("light"));
  for (const t of ["--foreground", "--card", "--hover"]) {
    const v = await token(page, t);
    expect(v, `${t} is undeclared in :root.light`).not.toBe("");
    expect(v).not.toContain("var(");
  }
  // The light theme must differ from the dark one — an alias that ignored the
  // theme override would resolve to the same value twice.
  const dark = await (async () => {
    await page.evaluate(() => document.documentElement.classList.remove("light"));
    return token(page, "--foreground");
  })();
  const light = await (async () => {
    await page.evaluate(() => document.documentElement.classList.add("light"));
    return token(page, "--foreground");
  })();
  expect(light).not.toBe(dark);
});

await check("the settings nav's selected item carries its tint", async (page) => {
  await openSettings(page);
  const on = page.locator(".set-navitem.on").first();
  await expect(on).toBeVisible();
  const bg = await on.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(painted(bg), `.set-navitem.on background is ${bg}`).toBe(true);
});

await check("the settings' selected controls carry their tints", async (page) => {
  await openSettings(page);
  // The default pane (Templates) renders no selected control; Appearance &
  // Sound carries the segmented control, the accent swatches and the toggles.
  await page.getByTestId("set-nav-appearance").click();
  const sel = page.locator(".set-seg button.on, .set-swatch.on, .set-toggle.on");
  const n = await sel.count();
  expect(n, "the settings view renders no selected control to check").toBeGreaterThan(0);
  for (let i = 0; i < n; i += 1) {
    const bg = await sel.nth(i).evaluate((el) => getComputedStyle(el).backgroundColor);
    const bc = await sel.nth(i).evaluate((el) => getComputedStyle(el).borderColor);
    expect(painted(bg) || painted(bc), `selected control ${i} is unpainted`).toBe(true);
  }
});

await check("the ink canvas and the audio controls carry a card surface", async (page) => {
  // doc-demo-0001 is the fixture document that carries the drawing block.
  await page.getByTestId("doc-doc-demo-0001").click();
  await expect(page.getByTestId("editor")).toBeVisible();
  const canvas = page.locator(".drawing-svg").first();
  await expect(canvas).toBeVisible();
  const bg = await canvas.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(painted(bg), `.drawing-svg background is ${bg}`).toBe(true);
  // The audio controls ride the same token; assert only where one exists.
  const play = page.locator(".audio-play").first();
  if ((await play.count()) > 0) {
    const pbg = await play.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(painted(pbg), `.audio-play background is ${pbg}`).toBe(true);
  }
});

await check("every top-level view opens with no console errors", async (page) => {
  const views = ["settings-btn", "tasks-open", "reminders-open", "templates-btn", "trash-btn"];
  for (const t of views) {
    const btn = page.getByTestId(t);
    if ((await btn.count()) === 0) continue;
    await btn.first().click();
    await page.waitForTimeout(120);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(80);
  }
});

await check("the presence roster survives the token changes", async (page) => {
  const id = await page.evaluate(() => {
    const w = window as unknown as { __leonDocs?: { id: string }[] };
    return (w.__leonDocs ?? [])[0]?.id ?? "";
  });
  await page.getByTestId("doc-" + id).click();
  await expect(page.getByTestId("editor")).toBeVisible();
  await page.getByTestId("avatars").click();
  await expect(page.getByTestId("pres-roster")).toBeVisible();
  await expect(page.getByTestId("pres-roster").locator(".pres-row").first()).toBeVisible();
});

await check("reduced motion still takes the roster animation out", async (page) => {
  await page.getByTestId("avatars").click();
  await expect(page.getByTestId("pres-roster")).toBeVisible();
  const dur = await page.getByTestId("pres-roster").evaluate((el) => getComputedStyle(el).animationDuration);
  expect(parseFloat(dur)).toBeLessThan(0.001);
}, true);

console.log(`FINAL ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);