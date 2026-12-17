// e2e/journey.ts — end-to-end user journey against the dev server.
// Run via `bun run verify` (scripts/verify.ts starts vite + calls this).

import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { type Block, serializeMarkdown } from "@leon/core";

// Journey hooks declared here too (App.tsx declares the same shape): the
// root tsconfig checks this file via scripts/verify.ts without App.tsx in
// the program, so the augmentation must be visible from this file.
declare global {
  interface Window {
    __leonBlocks?: Block[];
    __leonRenderMs?: number;
  }
}

const BASE = process.env.LEON_E2E_URL ?? "http://localhost:5173";

interface Snap {
  blocks: Block[];
  renderMs: number | null;
}

async function snapshot(page: Page): Promise<Snap> {
  const blocks: Block[] = await page.evaluate(() => window.__leonBlocks ?? []);
  const renderMs: number | null = await page.evaluate(() => window.__leonRenderMs ?? null);
  return { blocks, renderMs };
}

export interface JourneyResult {
  steps: { name: string; ok: boolean; detail?: string }[];
  renderMs: number | null;
  passed: boolean;
}

// evidenceDir (when provided, e.g. ".evidence/") receives journey
// screenshots — success-criteria §2 #3: "screenshots + trace in .evidence/".
export async function runJourney(page: Page, base: string = BASE, evidenceDir?: string): Promise<JourneyResult> {
  const steps: JourneyResult["steps"] = [];
  const step = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      steps.push({ name, ok: true });
    } catch (e) {
      steps.push({ name, ok: false, detail: String(e).slice(0, 300) });
    }
  };
  const shot = async (name: string): Promise<void> => {
    if (evidenceDir) await page.screenshot({ path: evidenceDir + name });
  };

  await page.goto(base, { waitUntil: "networkidle" });

  // 1. App loads; the demo doc (27 blocks) is open by default.
  await step("demo doc loaded (28 blocks)", async () => {
    await expect(page.getByTestId("doc-doc-demo-0001")).toHaveClass(/on/);
    const { blocks } = await snapshot(page);
    expect(blocks.length).toBe(28);
    await shot("01-demo-doc.png");
  });

  // 2. Doc picker switches documents (daily note gets its badge).
  await step("doc picker opens daily note", async () => {
    await page.getByTestId("doc-doc-daily-0002").click();
    await expect(page.locator(".doc-meta .badge")).toHaveText("daily note");
  });

  // 3. Click-to-edit a text block commits on blur.
  await step("text block edit commits on blur", async () => {
    await page.getByTestId("doc-doc-demo-0001").click();
    const { blocks } = await snapshot(page);
    const idx = blocks.findIndex((b) => b.type === "text");
    await page.getByTestId("block-" + idx).click();
    await page.getByTestId("edit-area").fill("Journey edit ✓");
    await page.locator("header h1").click(); // blur → commit
    const md = await page.evaluate(
      (i) => (window.__leonBlocks?.[i] as { markdown?: string })?.markdown,
      idx,
    );
    expect(md).toBe("Journey edit ✓");
  });

  // 4. "/" slash menu inserts a LEON-exclusive block (math).
  await step("slash menu inserts math block", async () => {
    const { blocks } = await snapshot(page);
    await page.keyboard.press("/");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-math").click();
    const after = await snapshot(page);
    expect(after.blocks.length).toBe(blocks.length + 1);
    expect(after.blocks.at(-1)?.type).toBe("math");
    await expect(page.locator(".math").last()).toContainText("x^2");
  });

  // 5. Export markdown panel shows exactly serializeMarkdown(live blocks).
  await step("export markdown panel matches serializer", async () => {
    await page.getByTestId("export-md").click();
    const area = page.getByTestId("export-area");
    await expect(area).toBeVisible();
    const val = await area.inputValue();
    const { blocks } = await snapshot(page);
    expect(val).toBe(serializeMarkdown(blocks));
    await shot("02-export-panel.png");
  });

  // 6. Re-import round-trip: send the export back through the parser.
  await step("re-import round-trip preserves block count", async () => {
    await page.getByRole("button", { name: /Send to re-import/ }).click();
    const before = (await snapshot(page)).blocks.length;
    await page.getByTestId("reimport-btn").click();
    const after = await snapshot(page);
    expect(after.blocks.length).toBe(before);
  });

  // 7. In-browser budget: render 1 000 blocks < 250 ms.
  await step("1 000-block render under 250 ms", async () => {
    await page.getByTestId("stress-btn").click();
    await expect(page.getByTestId("render-ms")).toBeVisible();
    const { blocks, renderMs } = await snapshot(page);
    expect(blocks.length).toBe(1000);
    expect(renderMs).not.toBeNull();
    expect(renderMs as number).toBeLessThan(250);
    await shot("03-stress-render.png");
  });

  // 8. Unknown block renders its raw payload.
  await step("unknown block renders raw payload", async () => {
    await page.keyboard.press("/");
    await page.getByTestId("slash-unknown").click();
    await expect(page.locator(".unknown").last()).toContainText("whiteboard");
  });

  // 9. Nested containers render their children.
  await step("accordion renders children", async () => {
    await page.keyboard.press("/");
    await page.getByTestId("slash-accordion").click();
    const acc = page.locator(".accordion").last();
    await expect(acc).toHaveAttribute("open", "");
    await expect(acc.locator(".children p")).toContainText("Hidden child");
  });

  // 10. The block-count chip always matches the live block list.
  await step("block count chip matches live blocks", async () => {
    const { blocks } = await snapshot(page);
    await expect(page.getByTestId("block-count")).toHaveText(blocks.length + " blocks");
  });

  // 11. The live idea space renders: the nav grows a leon group (dev proxy
  // or committed snapshot — either way the first leon doc opens like any
  // other: chip matches, blocks render, styling applies).
  await step("leon space doc opens", async () => {
    const leonBtn = page.locator('nav [data-testid^="doc-"]').nth(3);
    await expect(leonBtn).toBeVisible();
    await leonBtn.click();
    const { blocks } = await snapshot(page);
    await expect(page.getByTestId("block-count")).toHaveText(blocks.length + " blocks");
    await shot("04-leon-doc.png");
  });

  // 12. Sidebar tasks (idea form): the space's tasks render in the nav and
  // clicking one opens its source document.
  await step("sidebar tasks open their source doc", async () => {
    const task = page.locator('[data-testid^="task-"]').first();
    await expect(task).toBeVisible();
    await task.click();
    await expect(page.locator(".doc-meta strong")).toContainText("Leon Handbook");
  });

  const renderMs = (await snapshot(page)).renderMs;
  return { steps, renderMs, passed: steps.every((s) => s.ok) };
}