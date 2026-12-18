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
    await expect(page.locator(".doc-meta .badge.doing")).toHaveText("daily note");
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

  // 13. Tweet embeds render as fxtwitter cards (P20 value inside a journey).
  await step("tweet embed renders fxtwitter card", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    const card = page.locator('[data-testid="tweet-card"]');
    if ((await card.count()) > 0) {
      await expect(card.first()).toContainText("@jack");
    } else {
      // offline: the same block degrades to its plain link
      await expect(page.locator('a.embed[href*="jack/status/20"]').first()).toBeVisible();
    }
  });

  // 14. Whiteboard blocks render an SVG canvas (P17 value inside a journey).
  await step("whiteboard block renders svg canvas", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    await expect(page.locator("svg.wb").first()).toBeVisible();
    await expect(page.locator("svg.wb rect").first()).toBeVisible();
  });

  // 15. Drag-reorder editing feature (P18 value inside a journey).
  await step("drag reorder moves block rows", async () => {
    const b0 = page.locator('[data-testid="block-0"]');
    const b1 = page.locator('[data-testid="block-1"]');
    const before = (await b0.textContent()) ?? "";
    await b0.dragTo(b1);
    const after = (await b0.textContent()) ?? "";
    expect(after).not.toBe(before);
  });

  // 16. Info inspector collapse/restore (P16 value inside a journey).
  await step("info panel collapses and restores", async () => {
    await page.locator('[data-testid="info-collapse"]').click();
    await expect(page.locator(".info")).toBeHidden();
    await page.locator('[data-testid="info-toggle"]').click();
    await expect(page.locator(".info")).toBeVisible();
  });

  // 17. Document styles: real idea theme graphics (backdrop, washi, fonts).
  await step("document styles render backdrop, washi, fonts", async () => {
    const style = (await page.locator("#editor").getAttribute("style")) ?? "";
    if (!style.includes("the theme CDN")) throw new Error("theme backdrop image missing: " + style);
    if (!style.includes("--leon-sep-image")) throw new Error("washi separator var missing: " + style);
    if (!style.includes("SF Pro Rounded")) throw new Error("rounded font stack missing: " + style);
    if (!style.includes("rgb(42, 42, 42)")) throw new Error("page text colour missing: " + style);
  });

  // 18. Style tab edits the document styling live (backdrop, font, cover, wide).
  await step("style tab edits styling live", async () => {
    await page.getByTestId("doc-doc-demo-0001").click();
    await page.getByTestId("panel-tab-style").click();
    await expect(page.getByTestId("style-tab")).toBeVisible();
    const before = (await page.locator("#editor").getAttribute("style")) ?? "";
    await page.getByTestId("backdrop-paper-backdrop.jpg").click();
    await page.getByTestId("font-system-mono").click();
    await page.getByTestId("cover-blurry-bloom-cover.jpeg").click();
    await page.getByTestId("wide-page").check();
    const after = (await page.locator("#editor").getAttribute("style")) ?? "";
    if (after === before) throw new Error("style tab left editor styling untouched");
    if (!after.includes("paper-backdrop.jpg")) throw new Error("backdrop override missing: " + after);
    if (!after.includes("ui-monospace")) throw new Error("font override missing: " + after);
    if ((await page.locator("#editor.wide").count()) !== 1) throw new Error("wide-page class missing");
    await expect(page.getByTestId("doc-cover")).toBeVisible();
    await page.getByTestId("wide-page").uncheck();
  });

  // 19. The style library (idea "All Styles") applies a curated theme.
  await step("style library applies a curated theme", async () => {
    await page.getByTestId("styles-all").click();
    await expect(page.getByTestId("style-library")).toBeVisible();
    await page.getByTestId("style-Collage").click();
    const style = (await page.locator("#editor").getAttribute("style")) ?? "";
    if (!style.includes("collage-backdrop.jpg")) throw new Error("library backdrop missing: " + style);
    await expect(page.getByTestId("style-cover")).toContainText("Collage");
  });

  // 20. idea-style document tabs: open, switch, close.
  await step("document tabs open, switch and close", async () => {
    await page.getByTestId("doc-doc-plain-0003").click();
    await expect(page.getByTestId("tab-strip")).toBeVisible();
    await page.getByTestId("tab-doc-demo-0001").click();
    await expect(page.locator(".doc-meta strong")).toContainText("demo");
    await page.getByTestId("tab-close-doc-plain-0003").click();
    await expect(page.getByTestId("tab-doc-plain-0003")).toHaveCount(0);
  });

  // 21. Find & replace (⌘F) rewrites every matching block.
  await step("find & replace rewrites the document", async () => {
    await page.keyboard.press("Control+f");
    await expect(page.getByTestId("find-bar")).toBeVisible();
    await page.getByTestId("find-input").fill("intro");
    const count = (await page.getByTestId("find-count").textContent()) ?? "";
    if (!/\d/.test(count)) throw new Error("find count missing: " + count);
    await page.getByTestId("replace-input").fill("INTRO");
    await page.getByTestId("replace-all").click();
    const text = (await page.locator("#editor").textContent()) ?? "";
    if (!text.includes("INTRO")) throw new Error("replace-all did not rewrite blocks");
    await page.locator('[data-testid="find-bar"] button').last().click();
  });

  // 22. Quick open (⌘K) jumps between documents.
  await step("quick open jumps between documents", async () => {
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("quick-open")).toBeVisible();
    await page.getByTestId("quick-input").fill("Handbook");
    await page.locator(".quick-list button").first().click();
    await expect(page.locator(".doc-meta strong")).toContainText("Handbook");
  });

  // 23. Settings appearance override recolors the editor (dark text half).
  await step("settings dark override recolors the editor", async () => {
    await page.getByTestId("doc-doc-demo-0001").click(); // styled doc carries the colour pair
    await page.getByTestId("settings-btn").click();
    await expect(page.getByTestId("settings-modal")).toBeVisible();
    await page.getByTestId("appearance-dark").click();
    const style = (await page.locator("#editor").getAttribute("style")) ?? "";
    if (!style.includes("rgb(232, 232, 232)")) throw new Error("dark text colour missing: " + style);
    await page.getByTestId("settings-close").click();
    await page.getByTestId("settings-btn").click();
    await page.getByTestId("appearance-system").click();
    await page.getByTestId("settings-close").click();
  });

  // 24. Templates create a new document from a starter body.
  await step("templates create a new document", async () => {
    await page.getByTestId("templates-btn").click();
    await expect(page.getByTestId("templates-modal")).toBeVisible();
    await page.getByTestId("template-Weekly-Review").click();
    await expect(page.locator(".doc-meta strong")).toHaveText("Weekly Review");
    if ((await page.locator('[data-testid^="block-"]').count()) < 3) throw new Error("template body empty");
  });

  // 25. Share popover + assistant panel (idea toolbar chrome).
  await step("publish popover and assistant panel", async () => {
    await page.getByTestId("info-share").click();
    await expect(page.getByTestId("publish-popover")).toBeVisible();
    await expect(page.getByTestId("publish-url")).toContainText("leon.pub/");
    await page.getByTestId("publish-done").click();
    await expect(page.getByTestId("avatars")).toBeVisible();
    await page.getByTestId("assistant-btn").click();
    await expect(page.getByTestId("assistant-panel")).toBeVisible();
    await page.getByTestId("ai-summarize").click();
    const out = (await page.getByTestId("assistant-out").textContent()) ?? "";
    if (out === "" || out === "Pick an action.") throw new Error("assistant produced no summary");
    await page.locator('[data-testid="assistant-panel"] button').last().click();
  });

  // 26. Widgets + mini calendar open the daily note.
  await step("calendar day and widgets open the daily note", async () => {
    await expect(page.getByTestId("widgets-row")).toBeVisible();
    await page.getByTestId("widget-today").click();
    await expect(page.locator(".doc-meta .badge.doing")).toHaveText("daily note");
    await page.locator(".cal-day.today").click();
    await expect(page.locator(".doc-meta .badge.doing")).toHaveText("daily note");
    await page.getByTestId("date-badge").click();
    await expect(page.locator(".doc-meta .badge.doing")).toHaveText("daily note");
    await expect(page.getByTestId("cal-sync")).toBeVisible();
  });

  // 27. Collections: create, switch view modes, open a member.
  await step("collection view lists and opens documents", async () => {
    await page.getByTestId("collection-new").click();
    await page.getByTestId("col-local-col-1").click();
    await expect(page.getByTestId("collection-view")).toBeVisible();
    await page.getByTestId("colmode-gallery").click();
    await expect(page.getByTestId("colmode-gallery")).toHaveClass("on");
    await page.locator('[data-testid^="colcard-"]').first().click();
    await expect(page.getByTestId("collection-view")).toHaveCount(0);
  });

  // 28. Sidebar search narrows the document lists.
  await step("sidebar search filters documents", async () => {
    await page.getByTestId("search-input").fill("Handbook");
    const rows = await page.locator('[data-testid^="doc-"]').count();
    if (rows !== 1) throw new Error("search left " + rows + " doc rows");
    await page.getByTestId("search-input").fill("");
    if ((await page.locator('[data-testid^="doc-"]').count()) < 5) throw new Error("search did not restore");
  });

  // 29. Wikilinks navigate; mermaid fences render as SVG diagrams.
  await step("wikilink navigates and diagram renders svg", async () => {
    await page.getByTestId("import-area").fill(
      "# Links\n\nSee [[Leon Handbook 📖]] below.\n\n```mermaid\ngraph TD\n  A[Start] --> B[Done]\n```\n",
    );
    await page.getByTestId("reimport-btn").click();
    await expect(page.getByTestId("mermaid-svg")).toBeVisible();
    await page.locator(".wikilink").first().click();
    await expect(page.locator(".doc-meta strong")).toContainText("Handbook");
    await page.getByTestId("panel-tab-info").click();
    await expect(page.getByTestId("info-tab")).toContainText("Backlinks · 1"); // the re-imported doc links here
  });

  // 30. Star, comment, version history and trash (Info ▸ Actions).
  await step("star, comments, history and trash manage documents", async () => {
    await page.getByTestId("doc-doc-demo-0001").click();
    await page.getByTestId("panel-tab-info").click();
    await page.getByTestId("comment-input").fill("Ship the feature sweep");
    await page.getByTestId("comment-add").click();
    await expect(page.getByTestId("info-tab")).toContainText("Ship the feature sweep");
    await page.getByTestId("seg-actions").click();
    await page.getByTestId("act-star").click();
    await expect(page.getByTestId("starred-doc-demo-0001")).toBeVisible();
    await page.getByTestId("block-0").click();
    await page.keyboard.type(" ✎");
    await page.getByTestId("block-1").click(); // blur commits the edit
    await page.getByTestId("act-backups").click();
    await expect(page.getByTestId("history-list")).toBeVisible();
    await page.getByTestId("history-0").click();
    await page.getByTestId("act-delete").click();
    await expect(page.getByTestId("doc-doc-demo-0001")).toHaveCount(0);
  });

  // 31. Deep links (#docId) and the toolbar back button navigate.
  await step("deep link and back button navigate", async () => {
    await page.getByTestId("doc-doc-plain-0003").click();
    const beforeTitle = (await page.locator(".doc-meta strong").textContent()) ?? "";
    await page.evaluate(() => { window.location.hash = "#doc-demo-0001"; });
    await expect(page.locator(".doc-meta strong")).toContainText("demo");
    const back = page.getByTestId("toolbar-back");
    await expect(back).toBeEnabled();
    await back.click();
    await expect(page.locator(".doc-meta strong")).toHaveText(beforeTitle);
  });

  const renderMs = (await snapshot(page)).renderMs;
  return { steps, renderMs, passed: steps.every((s) => s.ok) };
}