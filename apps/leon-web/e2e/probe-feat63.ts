// probe-feat63.ts — FEAT-63 the config service: the environment model, the
// feature flags and the SyncV2 (idea-space sync) config. Runs against the
// dev server — development defaults keep the QA tools on.
import { chromium } from "playwright";
import { expect } from "playwright/test";

const URL = "http://localhost:5173";

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setViewportSize({ width: 1280, height: 900 });

const consoleErrors: string[] = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => consoleErrors.push(String(e)));
const requests: string[] = [];
page.on("request", (r) => requests.push(r.url()));
const clean = (errs: string[]) =>
  errs.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));

await page.goto(URL);
// The config hook is written by a mount effect — wait for it, then dismiss
// anything onboarding opened (house pattern: Escape closes surfaces).
await page.waitForFunction(
  () => !!(window as unknown as { __leonConfig?: unknown }).__leonConfig,
);
await page.keyboard.press("Escape");

let pass = 0;
let fail = 0;
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    pass += 1;
    console.log("PASS " + name);
  } catch (e) {
    fail += 1;
    console.log("FAIL " + name + " — " + String(e).split("\n")[0]);
  }
}

await check("cold start: 0 console errors", async () => {
  expect(clean(consoleErrors)).toEqual([]);
});

await check("the config hook carries the dev environment, flags and SyncV2 config", async () => {
  const cfg = await page.evaluate(
    () =>
      (window as unknown as {
        __leonConfig?: {
          environment: string;
          flags: { stressTools: boolean; spellcheck: boolean; syncV2: boolean };
          syncV2: { apiUrl: string | null; snapshotUrl: string };
        };
      }).__leonConfig,
  );
  expect(cfg).toBeDefined();
  expect(cfg?.environment).toBe("development");
  expect(cfg?.flags.stressTools).toBe(true);
  expect(cfg?.flags.spellcheck).toBe(true);
  expect(cfg?.flags.syncV2).toBe(true);
  expect(cfg?.syncV2.apiUrl).toBe(null);
  expect(cfg?.syncV2.snapshotUrl).toBe("/leon-live.json");
});

await check("the sync layer fetched the snapshot through the config URL", async () => {
  // Request collector, not the performance buffer — Vite's dev modules evict
  // early entries past its 250-slot cap (FEAT-62 lesson).
  expect(requests.some((u) => u.includes("/leon-live.json"))).toBe(true);
});

await check("dev keeps the QA tools: the stress button renders and runs", async () => {
  await expect(page.getByTestId("stress-btn")).toBeVisible();
  await page.getByTestId("stress-btn").click();
  await expect(page.getByTestId("render-ms")).toBeVisible();
});

await check("keyboard path: Cmd+comma opens settings and the flag-gated toggle shows", async () => {
  await page.keyboard.press("Meta+,");
  await expect(page.getByTestId("set-view")).toBeVisible();
  // The Spelling group lives in the "Language & Spelling" pane (SettingsView
  // L294-303); spellcheck-on renders because config.flags.spellcheck is true.
  await page.getByTestId("set-nav-language").click();
  await expect(page.getByTestId("spellcheck-on")).toBeVisible();
  await page.getByTestId("settings-close").click();
  await expect(page.getByTestId("settings-close")).toHaveCount(0);
});

await check("console stays clean", async () => {
  expect(clean(consoleErrors)).toEqual([]);
});

await browser.close();
console.log(`FEAT63 ${pass}/${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);