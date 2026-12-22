// probe-feat60.ts — FEAT-60 window interface base acceptance: the title bar
// is the window chrome (lights + live document title + window-level back /
// forward nav); document.title follows the active doc; the keyboard path
// (⌥⌘←/→) walks history; presentation mode hides the chrome; console clean.
import { chromium } from "playwright";
import { expect } from "playwright/test";

let passed = 0;
let failed = 0;
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log("PASS " + name);
  } catch (e) {
    failed++;
    console.log("FAIL " + name + "\n   " + String(e).split("\n").slice(0, 5).join("\n   "));
  }
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setViewportSize({ width: 1280, height: 900 });
const errors: string[] = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto("http://localhost:5173");
await page.waitForSelector('[data-testid="window-chrome"]');

const winTitle = () => page.getByTestId("window-title").textContent().then((t) => (t ?? "").trim());

// 1 — the window chrome renders: three traffic lights, the live document
// title ("— LEON" suffix), and nav buttons (forward starts empty).
await check("window chrome renders: lights, live title, nav", async () => {
  await expect(page.getByTestId("window-lights").locator("i")).toHaveCount(3);
  const win = await winTitle();
  const meta = ((await page.locator(".doc-meta strong").textContent()) ?? "").trim();
  expect(win).toContain(meta);
  expect(win.endsWith("— LEON")).toBe(true);
  await expect(page.getByTestId("window-forward")).toBeDisabled();
});

// 2 — the native window title follows the window title; capture the GS doc.
await check("document.title follows the window title", async () => {
  const win = await winTitle();
  expect(await page.title()).toBe(win);
});
const winTitleGS = await winTitle();

// 3 — switching documents updates both the title bar and document.title.
await check("the title follows a document switch", async () => {
  await page.getByTestId("doc-doc-plain-0003").click();
  const meta = ((await page.locator(".doc-meta strong").textContent()) ?? "").trim();
  expect(meta.length).toBeGreaterThan(0);
  await expect(page.getByTestId("window-title")).toHaveText(`${meta} — LEON`);
  const win = await winTitle();
  expect(await page.title()).toBe(win);
});
const winTitlePlain = await winTitle();

// 4 — back / forward buttons walk the window's own history (round trip).
await check("back / forward walk the window history", async () => {
  const back = page.getByTestId("window-back");
  const fwd = page.getByTestId("window-forward");
  await expect(back).toBeEnabled();
  await back.click();
  await expect(page.getByTestId("window-title")).toHaveText(winTitleGS);
  await expect(fwd).toBeEnabled();
  await fwd.click();
  await expect(page.getByTestId("window-title")).toHaveText(winTitlePlain);
});

// 5 — keyboard path: ⌥⌘← walks back, ⌥⌘→ walks forward (round trip).
await check("keyboard: alt+meta arrows walk history", async () => {
  await page.keyboard.press("ControlOrMeta+Alt+ArrowLeft");
  await expect(page.getByTestId("window-title")).toHaveText(winTitleGS);
  await page.keyboard.press("ControlOrMeta+Alt+ArrowRight");
  await expect(page.getByTestId("window-title")).toHaveText(winTitlePlain);
});

// 6 — presentation mode owns the screen: the window chrome yields.
// (Driven through the web menu route — the native menu bar's focus-mode
// case — so the check is independent of the info panel's pane state.)
await check("presentation mode hides the window chrome", async () => {
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent("leon://menu", { detail: { id: "focus-mode" } })));
  await expect(page.getByTestId("window-chrome")).toBeHidden();
  await page.getByTestId("present-exit").click();
  await expect(page.getByTestId("window-chrome")).toBeVisible();
});

// 7 — the console stays clean (house filter: resource-load noise excluded).
await check("console stays clean", async () => {
  const real = errors.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));
  expect(real).toEqual([]);
});

console.log(`FEAT60 ${passed}/${passed + failed}`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);