// probe-feat62.ts — FEAT-62 bundled font set acceptance: the typefaces ship
// with the app (local woff2, no CDN), documents render in them, the system
// fallbacks stay in the stacks, and a keyboard-driven doc switch keeps the
// bundled faces.
import { expect } from "playwright/test";
import { chromium } from "playwright";

const browser = await chromium.launch();
let passed = 0;
let failed = 0;
async function check(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log("PASS " + name); }
  catch (e) { failed++; console.log("FAIL " + name + " — " + String(e).split("\n")[0]); }
}
const clean = (errs: string[]) =>
  errs.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));

const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors: string[] = [];
const requests: string[] = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
page.on("request", (r) => requests.push(r.url()));
await page.goto("http://localhost:5173");
await page.waitForSelector('[data-testid="window-chrome"]');

await check("cold start: 0 console errors, no CDN font requests", async () => {
  expect(clean(errors)).toEqual([]);
  expect(requests.filter((u) => /fonts\.(googleapis|gstatic)\.com/.test(u))).toEqual([]);
});

await check("the bundled families load from local woff2", async () => {
  // The request collector (not the performance buffer — Vite's dev modules
  // evict early entries past its 250-slot cap) proves the woff2 is local.
  expect(requests.some((u) => u.includes("/fonts/") && u.endsWith(".woff2"))).toBe(true);
  const fonts = await page.evaluate(async () => {
    await Promise.all([
      document.fonts.load('700 32px "Fraunces"'),
      document.fonts.load('500 14px "IBM Plex Mono"'),
      document.fonts.load('400 16px "Source Serif 4"'),
    ]);
    return {
      fraunces: document.fonts.check('700 32px "Fraunces"'),
      plex: document.fonts.check('500 14px "IBM Plex Mono"'),
      serif: document.fonts.check('400 16px "Source Serif 4"'),
    };
  });
  expect(fonts.fraunces).toBe(true);
  expect(fonts.plex).toBe(true);
  expect(fonts.serif).toBe(true);
});

await check("the open document renders in the bundled display face", async () => {
  const fam = await page.locator(".doc-meta strong").evaluate((el) => getComputedStyle(el).fontFamily);
  expect(fam).toContain("Fraunces");
});

await check("system fallbacks stay in the token stacks", async () => {
  const tokens = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return {
      disp: cs.getPropertyValue("--disp"),
      app: cs.getPropertyValue("--app"),
      body: cs.getPropertyValue("--body"),
    };
  });
  expect(tokens.disp).toContain("Georgia");
  expect(tokens.app).toContain("ui-monospace");
  expect(tokens.body).toContain("Georgia");
});

await check("keyboard path: quick-open switches documents, fonts hold", async () => {
  const before = await page.locator(".doc-meta strong").innerText();
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("leon://menu", { detail: { id: "quick-open" } })));
  await expect(page.getByTestId("quick-open")).toBeVisible();
  await page.getByTestId("quick-input").fill("plain");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("quick-open")).toBeHidden();
  const after = await page.locator(".doc-meta strong").innerText();
  expect(after).not.toBe(before);
  const fam = await page.locator(".doc-meta strong").evaluate((el) => getComputedStyle(el).fontFamily);
  expect(fam).toContain("Fraunces");
});

await check("console stays clean", async () => {
  expect(clean(errors)).toEqual([]);
});

console.log(`FEAT62 ${passed}/${passed + failed}`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);