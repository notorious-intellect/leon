// probe-cmp52.ts — CMP-52 notification centre acceptance: the bell opens the
// centre, the two tabs carry their empty states + actions, mute rides inside,
// outside click / Escape close it, the plus opens the next doc, reduced motion
// swaps the entry out.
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
await page.goto("http://localhost:5173");
await page.waitForSelector('[data-testid="tab-bar"]');
// open the demo doc so the editor seam exists for the outside-click check
await page.getByTestId("doc-doc-demo-0001").click();
await expect(page.getByTestId("editor")).toBeVisible();

await check("the bell opens the notification centre", async () => {
  await page.getByTestId("tabbar-bell").click();
  await expect(page.getByTestId("notif-pop")).toBeVisible();
  await expect(page.getByTestId("notif-pop").locator("strong")).toHaveText("Notifications");
});

await check("Activity is the default tab with its empty state", async () => {
  await expect(page.getByTestId("notif-tab-activity")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("notif-activity-empty")).toHaveText(
    "No notifications yet — You'll be notified here when someone mentions you, writes a comment on your document or replies to your comments",
  );
});

await check("the Activity tab carries placeholder rows", async () => {
  await expect(page.locator(".notif-skel")).toHaveCount(3);
});

await check("Enable Push Notifications flips to enabled", async () => {
  await page.getByTestId("notif-push").click();
  await expect(page.getByTestId("notif-push")).toHaveText("Push Notifications Enabled");
});

await check("the Reminders tab switches and carries its empty state", async () => {
  await page.getByTestId("notif-tab-reminders").click();
  await expect(page.getByTestId("notif-tab-reminders")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("notif-reminders-empty")).toHaveText("Create a reminder to never forget tasks or ideas");
  await expect(page.getByTestId("notif-activity-empty")).toHaveCount(0);
});

await check("Create Reminder closes the popover and opens the Reminders view", async () => {
  await page.getByTestId("notif-create").click();
  await expect(page.getByTestId("notif-pop")).toHaveCount(0);
  await expect(page.getByTestId("rem-view")).toBeVisible();
  await page.getByTestId("rem-close").click();
  await expect(page.getByTestId("rem-view")).toHaveCount(0);
});

await check("Learn More About Reminders opens Settings", async () => {
  await page.getByTestId("tabbar-bell").click();
  await page.getByTestId("notif-tab-reminders").click();
  await page.getByTestId("notif-learn").click();
  await expect(page.getByTestId("notif-pop")).toHaveCount(0);
  await expect(page.getByTestId("settings-close")).toBeVisible();
  await page.getByTestId("settings-close").click();
  await expect(page.getByTestId("settings-close")).toHaveCount(0);
});

await check("the mute row flips the bell's pressed state", async () => {
  await page.getByTestId("tabbar-bell").click();
  await page.getByTestId("notif-mute").click();
  await expect(page.getByTestId("tabbar-bell")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("notif-mute").click();
  await expect(page.getByTestId("tabbar-bell")).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("notif-pop")).toHaveCount(0);
});

await check("an outside click closes the popover", async () => {
  await page.getByTestId("tabbar-bell").click();
  await expect(page.getByTestId("notif-pop")).toBeVisible();
  await page.getByTestId("editor").click();
  await expect(page.getByTestId("notif-pop")).toHaveCount(0);
});

await check("Escape closes the popover", async () => {
  await page.getByTestId("tabbar-bell").click();
  await expect(page.getByTestId("notif-pop")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("notif-pop")).toHaveCount(0);
});

await check("keyboard: Enter opens, the tabs switch, Enter on an action closes", async () => {
  await page.getByTestId("tabbar-bell").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("notif-pop")).toBeVisible();
  await page.getByTestId("notif-tab-reminders").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("notif-tab-reminders")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("notif-create").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("notif-pop")).toHaveCount(0);
  await expect(page.getByTestId("rem-view")).toBeVisible();
  await page.getByTestId("rem-close").click();
});

await check("reduced motion swaps the popover entry out", async () => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByTestId("tabbar-bell").click();
  await expect(page.getByTestId("notif-pop")).toHaveCSS("animation-name", "none");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "no-preference" });
});

await check("the plus button opens the next unopened document", async () => {
  await page.getByTestId("tabbar-plus").click();
  await expect(page.getByTestId("tab-strip")).toBeVisible();
  // 3 tabs: the first-run Getting Started tab, the demo doc, the plus pick
  await expect(page.locator(".tabstrip .tab")).toHaveCount(3);
});

await check("no console errors", async () => {
  const real = errors.filter((e) => !e.includes("ERR_") && !e.includes("Failed to load resource"));
  expect(real, real.join("\n")).toEqual([]);
});

console.log(`CMP52 ${passed}/${passed + failed}`);
await browser.close();
process.exit(failed === 0 ? 0 : 1);
