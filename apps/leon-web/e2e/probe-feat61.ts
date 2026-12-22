// probe-feat61.ts — FEAT-61 web-view bridge acceptance: the contract is
// tracked and pins both sides, the router works without the shell, and the
// listen path attaches when the shell seeds __TAURI_INTERNALS__.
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

// --- page A: plain browser (no shell) — inert path + contract + router ---
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors: string[] = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto("http://localhost:5173");
await page.waitForSelector('[data-testid="window-chrome"]');

await check("cold start: 0 console errors, bridge inert", async () => {
  expect(clean(errors)).toEqual([]);
  const hook = await page.evaluate(() => window.__leonBridge ?? null);
  expect(hook).not.toBeNull();
  expect(hook!.tauri).toBe(false);
  expect(hook!.attached).toBe(false);
});

await check("the contract hook pins five events + save_markdown", async () => {
  const hook = await page.evaluate(() => window.__leonBridge ?? null);
  expect(hook!.contract.events).toEqual([
    "leon://open", "leon://save", "leon://menu", "leon://docs", "leon://tab",
  ]);
  expect(hook!.contract.command).toBe("save_markdown");
});

await check("the router works without the shell (CustomEvent path)", async () => {
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("leon://menu", { detail: { id: "quick-open" } })));
  await expect(page.getByTestId("quick-open")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("quick-open")).toBeHidden();
  // focus-mode toggles the presentation state — the chrome yields and returns
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("leon://menu", { detail: { id: "focus-mode" } })));
  await expect(page.getByTestId("window-chrome")).toBeHidden();
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("leon://menu", { detail: { id: "focus-mode" } })));
  await expect(page.getByTestId("window-chrome")).toBeVisible();
});

await check("console stays clean (page A)", async () => {
  expect(clean(errors)).toEqual([]);
});

// --- page B: stubbed shell — __TAURI_INTERNALS__ present before load ---
const stubPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const stubErrors: string[] = [];
stubPage.on("console", (m) => { if (m.type() === "error") stubErrors.push(m.text()); });
stubPage.on("pageerror", (e) => stubErrors.push(String(e)));
await stubPage.addInitScript(() => {
  const w = window as unknown as Record<string, unknown>;
  const handlers: Record<string, unknown> = {};   // event → callback id
  const callbacks: Record<number, unknown> = {};  // id → fn
  w.__leonStubHandlers = handlers;
  w.__leonStubCallbacks = callbacks;
  let nextId = 1;
  // The stub mirrors the __TAURI_INTERNALS__ surface @tauri-apps/api v2.13
  // actually touches: invoke (core.js:341) + transformCallback (core.js:72).
  w.__TAURI_INTERNALS__ = {
    transformCallback(cb: unknown) { const id = nextId++; callbacks[id] = cb; return id; },
    invoke(cmd: string, args: Record<string, unknown>) {
      if (cmd === "plugin:event|listen" && typeof args?.event === "string") {
        handlers[args.event] = args.handler;
      }
      return Promise.resolve(cmd === "save_markdown" ? null : 0);
    },
    postMessage(cmd: string, args: Record<string, unknown>) {
      return (this as { invoke: (c: string, a: Record<string, unknown>) => Promise<unknown> })
        .invoke(cmd, args);
    },
  };
});
await stubPage.goto("http://localhost:5173");
await stubPage.waitForSelector('[data-testid="window-chrome"]');

await check("stubbed shell: isTauriShell true, the bridge attaches", async () => {
  const hook = await stubPage.evaluate(() => window.__leonBridge ?? null);
  expect(hook).not.toBeNull();
  expect(hook!.tauri).toBe(true);
  expect(hook!.attached).toBe(true);
  expect(clean(stubErrors)).toEqual([]);
});

await check("stubbed shell: a menu event routes through the bridge", async () => {
  // Fire the captured leon://menu callback the way the shell's emit would —
  // transformCallback returned an id; the stub registry holds the function.
  await stubPage.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    const id = (w.__leonStubHandlers as Record<string, unknown>)?.["leon://menu"];
    const cb = (w.__leonStubCallbacks as Record<number, unknown>)?.[id as number];
    if (typeof cb === "function") (cb as (e: unknown) => void)({ payload: { id: "quick-open" } });
  });
  await expect(stubPage.getByTestId("quick-open")).toBeVisible();
});

console.log(`FEAT61 ${passed}/${passed + failed}`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);