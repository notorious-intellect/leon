// e2e/journey.ts — end-to-end user journey against the dev server.
// Run via `bun run verify` (scripts/verify.ts starts vite + calls this).

import { readFileSync } from "node:fs";

import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { type Block, serializeMarkdown } from "@leon/core";
import type { LeonConfig } from "../src/config.ts";

// Journey hooks declared here too (App.tsx declares the same shape): the
// root tsconfig checks this file via scripts/verify.ts without App.tsx in
// the program, so the augmentation must be visible from this file.
declare global {
  interface Window {
    __leonBlocks?: Block[];
    __leonRenderMs?: number;
    __leonBridge?: { tauri: boolean; attached: boolean; contract: { events: string[]; command: string } };
    __leonConfig?: LeonConfig;
    __leonHighlightMs?: number;
  }
}

const BASE = process.env.LEON_E2E_URL ?? "http://localhost:5173";

// Steps 11/12/28/29 derive their expectations from the committed snapshot
// (scripts/leon-api.ts regenerates it) instead of literal titles: the first
// task's location is the document they open and search for.
function snapshotTaskDocTitle(): string {
  try {
    const snap = JSON.parse(
      readFileSync(new URL("../public/leon-live.json", import.meta.url), "utf8"),
    ) as { tasks?: { location?: { title?: string } }[] };
    return snap.tasks?.find((t) => t.location?.title)?.location?.title ?? "";
  } catch {
    return "";
  }
}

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
    console.log(`→ step: ${name}`); // live progress — stdio inherit shows where a run stalls
    try {
      await fn();
      steps.push({ name, ok: true });
    } catch (e) {
      steps.push({ name, ok: false, detail: String(e).slice(0, 1200) });
    }
  };
  const shot = async (name: string): Promise<void> => {
    if (evidenceDir) await page.screenshot({ path: evidenceDir + name });
  };

  await page.goto(base, { waitUntil: "networkidle" });

  // 1. FEAT-39 — first run: a cold start with no leon.onboarded flag lands on
  // the vault's Getting Started doc (idea's persistent onboarding surface);
  // the demo doc (33 blocks incl. the legacy whiteboard) loads on click.
  await step("first run opens Getting Started, demo doc loads", async () => {
    // CMP-20 — the brand mark is leon's identity in the chrome: it renders in
    // the sidebar header at first paint, beside the wordmark, and never inside
    // the doc canvas.
    const brand = page.locator('.brandrow [data-testid="brand-mark"]');
    await expect(brand).toBeVisible();
    await expect(brand).toHaveAttribute("width", "18");
    await expect(page.locator('#editor [data-testid="brand-mark"]')).toHaveCount(0);
    await expect(page.locator(".doc-meta strong")).toContainText("Getting Started");
    await page.getByTestId("doc-doc-demo-0001").click();
    await expect(page.getByTestId("doc-doc-demo-0001")).toHaveClass(/on/);
    const { blocks } = await snapshot(page);
    expect(blocks.length).toBe(33);
    await shot("01-demo-doc.png");
  });

  // 2. Doc picker switches documents (daily note gets its badge).
  await step("doc picker opens daily note", async () => {
    await page.getByTestId("doc-doc-daily-0002").click();
    await expect(page.locator(".doc-meta .badge.doing")).toHaveText("daily note");
  });

  // SCR-04 — daily note chrome: the blue "Today," heading and the < date >
  // stepper; stepping to a neighbour day creates it on demand and the
  // Today jump button comes back to the present.
  await step("daily note heading and date stepper", async () => {
    await page.getByTestId("daily-note").click();
    await expect(page.getByTestId("daily-head")).toBeVisible();
    await expect(page.getByTestId("daily-today-label")).toHaveText("Today,");
    await expect(page.getByTestId("daily-date")).not.toHaveText("");
    await expect(page.locator(".doc-meta .badge.doing")).toHaveText("daily note");
    const todayDate = (await page.getByTestId("daily-date").textContent()) ?? "";
    await page.getByTestId("daily-prev").click(); // yesterday — created on demand
    await expect(page.getByTestId("daily-today-label")).toHaveCount(0);
    await expect(page.getByTestId("daily-today")).toBeVisible();
    const prevDate = (await page.getByTestId("daily-date").textContent()) ?? "";
    if (prevDate === todayDate) throw new Error("stepper did not change the date");
    await page.getByTestId("daily-today").click();
    await expect(page.getByTestId("daily-today-label")).toHaveText("Today,");
    await page.getByTestId("daily-next").click(); // tomorrow — created on demand
    await expect(page.getByTestId("daily-today-label")).toHaveCount(0);
    await page.getByTestId("daily-today").click();
    await expect(page.getByTestId("daily-today-label")).toHaveText("Today,");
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

  // 3b. Sub/superscript shortcuts commit raw and render as inline marks (CMP-66).
  await step("subscript & superscript render inline", async () => {
    const { blocks } = await snapshot(page);
    const idx = blocks.findIndex((b) => b.type === "text");
    await page.getByTestId("block-" + idx).click();
    await page.getByTestId("edit-area").fill("H$$_2$$O · x$$^2$$");
    await page.locator("header h1").click(); // blur → commit
    const md = await page.evaluate(
      (i) => (window.__leonBlocks?.[i] as { markdown?: string })?.markdown,
      idx,
    );
    expect(md).toBe("H$$_2$$O · x$$^2$$"); // the wire form round-trips raw
    const row = page.getByTestId("block-" + idx);
    await expect(row.locator("sub")).toHaveText("2");
    await expect(row.locator("sup")).toHaveText("2");
    // Edit round-trip: reopen the committed block — the editor renders
    // <sub>/<sup> — and blur without change must serialize back to $$ form.
    await page.getByTestId("block-" + idx).click();
    // Focus lands on the editor when it opens; the blur→commit round-trip
    // below only works if the editor holds focus (autoFocus never fires).
    await expect(page.getByTestId("edit-area")).toBeFocused();
    await expect(row.locator("sub")).toHaveText("2");
    await page.locator("header h1").click(); // blur → commit unchanged
    const md2 = await page.evaluate(
      (i) => (window.__leonBlocks?.[i] as { markdown?: string })?.markdown,
      idx,
    );
    expect(md2).toBe("H$$_2$$O · x$$^2$$"); // serializeEdited keeps the marks
  });

  // 3c. Spell check is settings-driven: toggle + language land on the editor
  // as spellCheck/lang attributes; Escape is the keyboard exit (FEAT-46).
  // SCR-13 — Settings is a full-canvas view; the Language pane holds the
  // spelling controls, so each pass navigates there first.
  await step("spell check follows settings", async () => {
    const { blocks } = await snapshot(page);
    const idx = blocks.findIndex((b) => b.type === "text");
    const area = page.getByTestId("edit-area");
    await page.getByTestId("settings-btn").click();
    await expect(page.getByTestId("set-view")).toBeVisible();
    await page.getByTestId("set-nav-language").click();
    await page.getByTestId("spellcheck-off").click();
    await page.getByTestId("settings-close").click();
    await page.getByTestId("block-" + idx).click();
    await expect(area).toHaveAttribute("spellcheck", "false");
    await page.getByTestId("settings-btn").click();
    await page.getByTestId("set-nav-language").click();
    await page.getByTestId("spell-lang").selectOption("de");
    await page.getByTestId("spellcheck-on").click();
    await page.getByTestId("settings-close").click();
    await page.getByTestId("block-" + idx).click();
    await expect(area).toHaveAttribute("spellcheck", "true");
    await expect(area).toHaveAttribute("lang", "de");
    await area.press("Escape"); // keyboard path: cancel without committing
    await expect(area).toHaveCount(0);
  });

  // 3d. Emoji picker (CMP-63): a ":query" token autocompletes to a dropdown,
  // the browse grid searches by name and inserts at the caret; Escape unwinds
  // grid → dropdown → editor without committing.
  await step("emoji picker inserts at the caret", async () => {
    const { blocks } = await snapshot(page);
    const idx = blocks.findIndex((b) => b.type === "text");
    const area = page.getByTestId("edit-area");
    await page.getByTestId("block-" + idx).click();
    await expect(area).toBeFocused();
    await page.keyboard.type(":sm");
    const sug = page.getByTestId("emoji-suggest");
    await expect(sug).toBeVisible();
    await page.getByTestId("emoji-sug-smile").click();
    await expect(sug).toHaveCount(0); // token swapped for the emoji
    await expect(area).toContainText("😄");
    // Browse grid: same token, expand to the full popover, search by name.
    await page.keyboard.type(":fi");
    await expect(sug).toBeVisible();
    await page.getByTestId("emoji-browse").click();
    const grid = page.getByTestId("emoji-picker");
    await expect(grid).toBeVisible();
    await page.getByTestId("emoji-search").fill("fire");
    await page.getByTestId("emoji-fire").click();
    await expect(grid).toHaveCount(0);
    await expect(area).toContainText("🔥");
    // Grid keyboard path: Escape from the search closes the grid; the still
    // open :fi token brings the dropdown back, and Escape unwinds it too.
    await page.keyboard.type(":fi");
    await expect(sug).toBeVisible();
    await page.getByTestId("emoji-browse").click();
    await expect(grid).toBeVisible();
    await page.getByTestId("emoji-search").press("Escape");
    await expect(grid).toHaveCount(0);
    await expect(sug).toBeVisible(); // the :fi token is still in the text
    await area.press("Escape");
    await expect(sug).toHaveCount(0); // dropdown closed…
    await expect(area).toBeVisible(); // …editor stays open
    // Empty state (no code/alias hits), then Escape unwinds without commit.
    await page.keyboard.type(":xyz");
    await expect(page.getByTestId("emoji-empty")).toBeVisible();
    await area.press("Escape");
    await expect(page.getByTestId("emoji-empty")).toHaveCount(0);
    await expect(area).toBeVisible(); // dropdown closed, editor stays open
    await area.press("Escape");
    await expect(area).toHaveCount(0); // cancelled — block untouched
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
  //    SCR-07 — the format panel opens first; its Markdown row hands off to
  //    the serializer panel (the export-area testid is unchanged).
  await step("export markdown panel matches serializer", async () => {
    await page.getByTestId("export-btn").click();
    await expect(page.getByTestId("export-panel")).toBeVisible();
    await page.getByTestId("export-md").click();
    await expect(page.getByTestId("export-panel")).toHaveCount(0);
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

  // 10. The margin count chip always matches the live block list.
  await step("block count chip matches live blocks", async () => {
    const { blocks } = await snapshot(page);
    await expect(page.getByTestId("ann-count")).toHaveText(blocks.length + (blocks.length === 1 ? " block" : " blocks"));
  });

  // 11. The space renders: the nav grows a leon group from the committed
  // snapshot — the first leon doc opens like any other: chip matches,
  // blocks render, styling applies.
  await step("leon space doc opens", async () => {
    const leonBtn = page.locator('nav [data-testid^="doc-"]').nth(3);
    await expect(leonBtn).toBeVisible();
    await leonBtn.click();
    const { blocks } = await snapshot(page);
    await expect(page.getByTestId("ann-count")).toHaveText(blocks.length + (blocks.length === 1 ? " block" : " blocks"));
    await shot("04-leon-doc.png");
  });

  // 11b. Code blocks highlight with the lazy shiki engine (CMP-05): the first
  // nav doc carrying code gets token spans, a copy button and an honest plain
  // fallback for empty/unknown languages. Document-agnostic — the doc is found
  // by scanning the nav, never hardcoded. Perf target: first highlight < 1.5 s
  // cold; the 5 s cap below is the journey's honesty bound, not the goal.
  await step("code block highlights syntax", async () => {
    const docIds = (
      (await page.evaluate(() =>
        Array.from(document.querySelectorAll('nav [data-testid^="doc-"]')).map((b) =>
          b.getAttribute("data-testid"),
        ),
      )) ?? []
    ).filter((t): t is string => t !== null);
    let withCode = false;
    for (const tid of docIds) {
      await page.locator(`[data-testid="${tid}"]`).first().click();
      await page.waitForTimeout(120);
      if ((await page.locator("figure.code").count()) > 0) { withCode = true; break; }
    }
    if (!withCode) throw new Error("no nav doc contains a code block");
    // Lazy engine: wait for every figure to settle into highlighted|plain.
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll("figure.code")).every(
          (f) => f.classList.contains("highlighted") || f.classList.contains("plain"),
        ),
      undefined,
      { timeout: 10_000 },
    );
    await expect(page.locator("figure.code.highlighted").first()).toBeVisible();
    const spans = await page.locator("figure.code.highlighted pre span").count();
    if (spans === 0) throw new Error("highlighted code block carries no token spans");
    await expect(page.getByTestId("code-copy").first()).toBeVisible();
    const ms = await page.evaluate(() => window.__leonHighlightMs ?? null);
    if (ms === null) throw new Error("first-highlight timing missing");
    if (ms > 5000) throw new Error(`first highlight took ${ms} ms (> 5 s bound)`);
  });

  // 12. Sidebar tasks (idea form): the space's tasks render in the nav and
  // clicking one opens its source document. The expected title comes from the
  // committed snapshot — never a literal.
  const taskDocTitle = snapshotTaskDocTitle();
  const taskDocWord =
    taskDocTitle
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .sort((a, b) => b.length - a.length)[0] ?? taskDocTitle;
  await step("sidebar tasks open their source doc", async () => {
    const task = page.locator('[data-testid^="task-"]').first();
    await expect(task).toBeVisible();
    await task.click();
    await expect(page.locator(".doc-meta strong")).toContainText(taskDocTitle);
  });

  // SCR-18 — full-canvas Tasks view: segments, source-doc groups, logbook.
  await step("tasks view segments, groups and logbook", async () => {
    await page.locator('[data-testid="tasks-open"]').click();
    const view = page.locator('[data-testid="tasks-view"]');
    await expect(view).toBeVisible();
    // Inbox = open, undated tasks; the snapshot carries 6 across 2 docs.
    await expect(page.locator('[data-testid^="tasks-row-"]')).toHaveCount(6);
    await expect(page.locator('[data-testid^="tasks-gtitle-"]')).toHaveCount(2);
    // Nothing is due today — the empty state stands in for it.
    await page.locator('[data-testid="tasks-seg-today"]').click();
    await expect(page.locator('[data-testid="tasks-empty"]')).toBeVisible();
    // All shows every task; the Logbook is the completed slice.
    await page.locator('[data-testid="tasks-seg-all"]').click();
    await expect(page.locator('[data-testid^="tasks-row-"]')).toHaveCount(7);
    await page.locator('[data-testid="tasks-seg-logbook"]').click();
    await expect(page.locator('[data-testid^="tasks-row-"]')).toHaveCount(1);
    // Completing the first inbox task moves it into the Logbook; unchecking
    // it there returns it. Plain clicks — check()/uncheck() re-resolve
    // .first() after the row leaves the segment and retry forever.
    await page.locator('[data-testid="tasks-seg-inbox"]').click();
    await page.locator('[data-testid^="tasks-check-"]').first().click();
    await page.locator('[data-testid="tasks-seg-logbook"]').click();
    await expect(page.locator('[data-testid^="tasks-row-"]')).toHaveCount(2);
    await page.locator('[data-testid^="tasks-check-"]').first().click();
    await page.locator('[data-testid="tasks-seg-inbox"]').click();
    // Search narrows the list; the group ⋯ menu opens the source doc and
    // closes the view — the next step asserts against the open doc.
    await page.locator('[data-testid="tasks-search"]').fill("reminders");
    await expect(page.locator('[data-testid^="tasks-row-"]')).toHaveCount(1);
    await page.locator('[data-testid="tasks-search"]').fill("");
    await page.locator('[data-testid^="tasks-gmore-"]').first().click();
    await page.locator('[data-testid^="tasks-gopen-"]').first().click();
    await expect(view).toHaveCount(0);
  });

  // SCR-11 — full-canvas Reminders list: date groups + inline composer.
  await step("reminders view composes inline and groups by date", async () => {
    await page.locator('[data-testid="reminders-open"]').click();
    const view = page.locator('[data-testid="rem-view"]');
    await expect(view).toBeVisible();
    // The snapshot carries no reminders — the empty state stands in.
    await expect(page.locator('[data-testid="rem-empty"]')).toBeVisible();
    // Inline composer (no modal): a new reminder lands under Today's group
    // with its clock glyph and time badge.
    await page.locator('[data-testid="rem-compose-text"]').fill("Water the plants");
    await page.locator('[data-testid="rem-compose-time"]').fill("09:30");
    await page.locator('[data-testid="rem-compose-add"]').click();
    await expect(page.locator('[data-testid="rem-empty"]')).toHaveCount(0);
    await expect(page.locator('[data-testid^="rem-row-"]')).toHaveCount(1);
    await expect(page.locator('[data-testid^="rem-time-"]').first()).toHaveText("09:30");
    await expect(page.locator('[data-testid^="rem-group-"]').first()).toContainText("Today");
    // × closes the view; the sidebar Reminders section stays (it is the nav row).
    await page.locator('[data-testid="rem-close"]').click();
    await expect(view).toHaveCount(0);
  });

  // BEH-06 — matched-geometry nav transition: the editor springs in from the
  // row that opened it (data-nav="enter" for the flight, then cleared).
  // Click path + keyboard path; the original doc is reopened after.
  await step("navigation transitions expand the opened doc", async () => {
    const editor = page.locator("#editor");
    const openRow = page.locator('[data-testid^="doc-"].on').first();
    const otherRow = page.locator('[data-testid^="doc-"]:not(.on)').first();
    const openId = await openRow.getAttribute("data-testid");
    if (openId === null) return; // nothing open — no transition to assert
    const backRow = page.locator(`[data-testid="${openId}"]`);
    await otherRow.click();
    await expect(editor).toHaveAttribute("data-nav", "enter", { timeout: 1000 });
    await expect(editor).not.toHaveAttribute("data-nav", "enter", { timeout: 2500 });
    // keyboard path: focus the restored row and press Enter — same flight.
    await backRow.focus();
    await page.keyboard.press("Enter");
    await expect(editor).toHaveAttribute("data-nav", "enter", { timeout: 1000 });
    await expect(editor).not.toHaveAttribute("data-nav", "enter", { timeout: 2500 });
  });

  // 13. Tweet embeds render as fxtwitter cards (P20 value inside a journey).
  await step("tweet embed renders fxtwitter card", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    const card = page.locator('[data-testid="tweet-card"]');
    const anchor = page.locator('a.embed[href*="jack/status/20"]');
    // the fxtwitter fetch may land mid-assertion: retry the whole branch
    // until the block settles into the loaded card or its link fallback.
    await expect(async () => {
      if ((await card.count()) > 0) {
        await expect(card.first()).toContainText("@jack");
      } else {
        await expect(anchor).toBeVisible();
      }
    }).toPass({ timeout: 5000 });
  });

  // 13b. Google Maps embed (CMP-64): a maps URL renders the interactive
  // iframe map (its own controls, one pin); a dead src degrades the block
  // to the same link card.
  await step("maps embed renders an interactive iframe", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    const map = page.locator('[data-testid="embed-map"]');
    if ((await map.count()) > 0) {
      await expect(map.first()).toBeVisible();
      await expect(map.first()).toHaveAttribute("src", /maps\.google\.com\/maps\?q=/);
      await map.first().focus(); // keyboard path: the map takes focus
      await expect(map.first()).toBeFocused();
      // error state: a dead src degrades the block to its link card
      await map.first().evaluate((el) => el.setAttribute("src", "https://no.such.host/x"));
      await expect(page.locator('a.embed[href*="maps.google.com"]').first()).toBeVisible();
    } else {
      // offline: the same block degrades to its plain link
      await expect(page.locator('a.embed[href*="maps.google.com"]').first()).toBeVisible();
    }
  });

  // 13c. Audio block (FEAT-55): inline player — Space toggles play/pause
  // and the progress bar advances; a dead src degrades to the link card.
  await step("audio block plays with inline controls", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    const play = page.getByTestId("audio-play");
    if ((await play.count()) > 0) {
      await expect(play.first()).toBeVisible();
      await play.first().focus(); // keyboard path: Space toggles playback
      await play.first().press(" ");
      await expect(play.first()).toHaveAttribute("aria-label", "Pause");
      await page.waitForFunction(() => {
        const el = document.querySelector('[data-testid="audio-progress-fill"]');
        return el instanceof HTMLElement && el.style.width !== "" && el.style.width !== "0%";
      }, null, { timeout: 3000 });
      await play.first().press(" ");
      await expect(play.first()).toHaveAttribute("aria-label", "Play");
      // voice-memo card: an audio block with no url offers the mic recorder;
      // headless has no audio device, so the 3s guard shows the error state
      // (a real mic records a memo — pinned by the headed probe).
      await page.keyboard.press("Escape");
      await page.keyboard.type("\\");
      await expect(page.getByTestId("slash-menu")).toBeVisible();
      await page.getByTestId("slash-audio").click();
      await page.waitForTimeout(200);
      const rec = page.getByTestId("audio-record");
      if ((await rec.count()) > 0) {
        await rec.first().click();
        await expect(page.locator(".audio-hint").first()).toHaveText("Microphone unavailable", { timeout: 5000 });
      }
    } else {
      // offline: the same block degrades to its plain link
      await expect(page.getByTestId("audio-error").first()).toBeVisible();
    }
  });

  // 13d/13e. Drawing (ink) block (FEAT-54): recognized primitives render as
  // ink; the pencil opens the edit modal (keys 1–9 switch pen weight, Escape
  // closes); a fresh Drawing from the slash menu shows the empty canvas; a
  // corrupt payload renders the error badge.
  await step("drawing block renders ink + edit modal", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    await expect(page.locator('[data-testid="drawing"]').first()).toBeVisible();
    await expect(page.locator('[data-testid="drawing-stroke"]').first()).toBeVisible();
    // error state: the corrupt fixture payload renders its badge
    await expect(page.getByTestId("drawing-broken").first()).toBeVisible();
    // keyboard path: pencil → Enter opens the modal; a pen-weight key switches weight
    const pencil = page.getByTestId("drawing-pencil").first();
    await pencil.focus();
    await page.keyboard.press("Enter");
    const modal = page.getByTestId("drawing-modal");
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId("drawing-modal-count")).toHaveText("1 stroke");
    await page.keyboard.press("2");
    await expect(modal.getByTestId("drawing-modal-note")).toHaveText("Pen weight 2");
    await modal.getByTestId("drawing-modal-stroke").click();
    await expect(modal.getByTestId("drawing-modal-count")).toHaveText("2 strokes");
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();
  });
  await step("fresh drawing shows empty canvas + draw button", async () => {
    await page.keyboard.type("\\");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-drawing").click();
    await page.waitForTimeout(200);
    await expect(page.getByTestId("drawing-empty").first()).toBeVisible();
    await page.getByTestId("drawing-edit").first().click();
    await expect(page.getByTestId("drawing-modal")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("drawing-modal")).toBeHidden();
  });

  // 13d. Table formula engine (FEAT-47): "=" cells evaluate live against the
  // table's own cell pool — A2+B2 renders 3, SUM(A2:B3) skips the text cell
  // and renders 6, and an out-of-grid reference degrades to #REF.
  await step("table formula engine evaluates cells live", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    const table = page.locator("table.table").first();
    await expect(table).toBeVisible();
    await expect(table.getByTestId("formula-cell").nth(0)).toHaveText("3");
    await expect(table.getByTestId("formula-cell").nth(1)).toHaveText("6");
    await expect(table.getByTestId("formula-error").first()).toHaveText("#REF");
  });

  // 13e. The same cells are keyboard-editable: focus + Enter opens the cell
  // editor, Enter commits the rewritten markdown (the cell re-evaluates
  // live), Escape cancels without touching the block.
  await step("table cells edit by keyboard", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    const table = page.locator("table.table").first();
    await table.locator('td[data-formula="=A2+B2"]').first().focus();
    await page.keyboard.press("Enter");
    const input = table.getByTestId("table-cell-input");
    await expect(input).toBeVisible();
    await input.fill("=A2*B2");
    await page.keyboard.press("Enter");
    await expect(table.locator('td[data-formula="=A2*B2"]').first()).toHaveText("2");
    // Escape cancels: open the editor on the rewritten cell, change the
    // value, Escape leaves it alone.
    await table.locator('td[data-formula="=A2*B2"]').first().focus();
    await page.keyboard.press("Enter");
    await input.fill("=nope");
    await page.keyboard.press("Escape");
    await expect(input).toBeHidden();
    await expect(table.locator('td[data-formula="=A2*B2"]').first()).toHaveText("2");
  });

  // 13f. Marquee selection (BEH-08): a drag rectangle over the canvas selects
  // every block it touches — the selection tracks the drag live and persists
  // after release; a press on a row never starts a marquee (rows own clicks).
  await step("marquee drag multi-selects blocks", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    // earlier steps may have scrolled the sheet — bring the marquee's rows
    // into view so the drag geometry is viewport-relative and honest.
    await page.locator('[data-testid="block-0"]').scrollIntoViewIfNeeded();
    const editor = page.locator('[data-testid="editor"]');
    const eb = await editor.boundingBox();
    const r0 = await page.locator('[data-testid="block-0"]').boundingBox();
    const r5 = await page.locator('[data-testid="block-5"]').boundingBox();
    if (!eb || !r0 || !r5) throw new Error("marquee: missing geometry");
    // start left of the rows (gutter or column padding — never a row), drag across 0–5
    await page.mouse.move(Math.max(eb.x + 4, r0.x - 24), r0.y + 4);
    await page.mouse.down();
    await page.mouse.move(r5.x + r5.width / 2, r5.y + r5.height / 2, { steps: 6 });
    // live preview: rows select while the drag is still down
    await expect(page.locator("#editor > .col > div.selected").first()).toBeVisible();
    await page.mouse.up();
    await expect(page.locator("#editor > .col > div.selected")).toHaveCount(6);
  });

  // 13g. The selection keyboard path: ⌘A selects every block, Escape clears,
  // and a click (sub-4px drag) on empty canvas clears too.
  await step("selection keyboard path", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    await page.locator('[data-testid="block-0"]').scrollIntoViewIfNeeded();
    const editor = page.locator('[data-testid="editor"]');
    const eb = await editor.boundingBox();
    const r0 = await page.locator('[data-testid="block-0"]').boundingBox();
    if (!eb || !r0) throw new Error("keyboard path: missing geometry");
    const total = await page.locator('#editor > .col > div[data-testid^="block-"]').count();
    await page.keyboard.press("Meta+a");
    await expect(page.locator("#editor > .col > div.selected")).toHaveCount(total);
    await page.keyboard.press("Escape");
    await expect(page.locator("#editor > .col > div.selected")).toHaveCount(0);
    // a tiny drag on empty canvas is a click — it clears the selection too
    await page.keyboard.press("Meta+a");
    await page.mouse.move(eb.x + 6, r0.y + r0.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator("#editor > .col > div.selected")).toHaveCount(0);
  });

  // 13h. CMP-56: the selection range decoration — a spring-in ring spanning
  // the contiguous selected group; it tracks the marquee live and leaves with
  // the selection.
  await step("selection range decoration spans the group", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    await page.locator('[data-testid="block-0"]').scrollIntoViewIfNeeded();
    const eb = await page.locator('[data-testid="editor"]').boundingBox();
    const r0 = await page.locator('[data-testid="block-0"]').boundingBox();
    const r5 = await page.locator('[data-testid="block-5"]').boundingBox();
    if (!eb || !r0 || !r5) throw new Error("range decoration: missing geometry");
    const range = page.locator('[data-testid="sel-range"]');
    // drag blocks 0→5 and hold: the ring must already span the group mid-drag
    await page.mouse.move(Math.max(eb.x + 4, r0.x - 24), r0.y + 4);
    await page.mouse.down();
    await page.mouse.move(r5.x + r5.width / 2, r5.y + r5.height / 2, { steps: 6 });
    await expect(range).toBeVisible();
    const rb = await range.boundingBox();
    if (!rb) throw new Error("range decoration: no box");
    // the ring wraps the selected band: top at block-0, bottom at block-5
    if (Math.abs(rb.y - r0.y) > 6 || rb.y + rb.height < r5.y + r5.height - 6) {
      throw new Error(`range geometry off: ${JSON.stringify({ rb, r0y: r0.y, r5b: r5.y + r5.height })}`);
    }
    await page.mouse.up();
    await expect(range).toHaveCount(1);
    // Escape removes the decoration with the selection
    await page.keyboard.press("Escape");
    await expect(range).toHaveCount(0);
    // ⌘A spans the whole document — taller than the six-row band
    await page.keyboard.press("Meta+a");
    await expect(range).toBeVisible();
    const full = await range.boundingBox();
    if (!full || full.height <= rb.height) throw new Error("Cmd+A range not taller than marquee range");
    await page.keyboard.press("Escape");
    await expect(range).toHaveCount(0);
  });

  // 13i. CMP-50: the floating block toolbar — a block-scoped pill (copy /
  // duplicate / edit / ⋯ menu) anchored to the selection, not the text bar.
  await step("block toolbar pill acts on the selection", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    await page.locator('[data-testid="block-0"]').scrollIntoViewIfNeeded();
    const pill = page.locator('[data-testid="block-toolbar"]');
    await expect(pill).toHaveCount(0); // no selection, no pill
    const rows = page.locator('#editor > .col > div[data-testid^="block-"]');
    const before = await rows.count();
    await page.keyboard.press("Meta+a");
    await expect(pill).toBeVisible();
    await page.locator('[data-testid="bt-dup"]').click();
    await expect(pill).toBeVisible(); // the selection survives the duplicate
    if ((await rows.count()) !== before + 1) throw new Error("duplicate did not grow the doc");
    // the ⋯ menu opens and deletes the anchor block, clearing the selection
    await page.locator('[data-testid="bt-more"]').click();
    const menu = page.locator('[data-testid="block-menu"]');
    await expect(menu).toBeVisible();
    await page.locator('[data-testid="bm-del"]').click();
    await expect(menu).toHaveCount(0);
    await expect(pill).toHaveCount(0);
    if ((await rows.count()) !== before) throw new Error("delete did not restore the count");
    // keyboard path: select, then Escape removes the pill
    await page.keyboard.press("Meta+a");
    await expect(pill).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pill).toHaveCount(0);
  });

  // CMP-03: the block row's right-click opens the very menu the toolbar's ⋯
  // opens — one surface, two entry points — and it acts on the row under the
  // cursor rather than on whatever was selected before it.
  await step("block row right-click opens the same menu as its toolbar", async () => {
    await page.keyboard.press("Escape"); // clear any surface a failed prior step left open
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    const rows = page.locator('#editor > .col > div[data-testid^="block-"]');
    await rows.first().waitFor();
    const row = rows.nth(2);
    await row.scrollIntoViewIfNeeded();
    await row.click({ button: "right" });
    const menu = page.locator('[data-testid="block-menu"]');
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute("role", "menu");
    // The right-click IS the selection — that is what makes the menu act here.
    await expect(row).toHaveClass(/selected/);
    // Copy rides the pill's own seam and closes the surface behind it.
    await menu.locator('[data-testid="bm-copy"]').click();
    await expect(menu).toHaveCount(0);
    // Escape closes it; the right-click opens it again.
    await row.click({ button: "right" });
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  });

  // 13j. CMP-55: the drop placeholder — an animated dashed insertion slot
  // marks the landing edge mid-drag; the drop reorders and the slot leaves.
  await step("drop placeholder marks the insert slot", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    await page.locator('[data-testid="block-0"]').scrollIntoViewIfNeeded();
    const src = page.locator('[data-testid="block-0"]');
    const dst = page.locator('[data-testid="block-4"]');
    const sb = await src.boundingBox();
    const db = await dst.boundingBox();
    if (!sb || !db) throw new Error("drag: missing geometry");
    const b0text = await src.innerText();
    // HTML5 drag: press, cross the threshold, hover the target's lower edge
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await page.mouse.down();
    await page.mouse.move(db.x + db.width / 2, db.y + db.height - 4, { steps: 8 });
    // Chromium coalesces synthetic moves during native drag — jiggle to pump
    // a fresh dragover at the target before asserting the slot
    await page.mouse.move(db.x + db.width / 2 + 2, db.y + db.height - 4);
    await page.mouse.move(db.x + db.width / 2, db.y + db.height - 4);
    const slot = page.locator('#editor > .col > div.drop-top, #editor > .col > div.drop-bottom');
    await expect(slot).toHaveCount(1);
    // the slot is animated (marching dashes), not the old static line
    const anim = await page.$eval(
      '#editor > .col > div.drop-top, #editor > .col > div.drop-bottom',
      (el) => getComputedStyle(el, "::after").animationName,
    );
    if (!anim.includes("dash-march")) throw new Error(`slot animation: ${anim}`);
    await page.mouse.up();
    await expect(slot).toHaveCount(0);
    // bottom-edge drop: block-0 lands in block-4's slot
    const landed = await page.locator('[data-testid="block-4"]').innerText();
    if (landed !== b0text) throw new Error("reorder did not move the block");
    // restore the fixture order — 13j is the first mutating drag step and
    // later steps address rows by index. Drag it back to row 0's top edge.
    const moved = page.locator('[data-testid="block-4"]');
    const mb = await moved.boundingBox();
    const z = page.locator('[data-testid="block-0"]');
    const zb = await z.boundingBox();
    if (!mb || !zb) throw new Error("restore: missing geometry");
    await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2);
    await page.mouse.down();
    await page.mouse.move(zb.x + zb.width / 2, zb.y + 3, { steps: 8 });
    await page.mouse.move(zb.x + zb.width / 2 + 2, zb.y + 3);
    await page.mouse.move(zb.x + zb.width / 2, zb.y + 3);
    await page.mouse.up();
    await expect(slot).toHaveCount(0);
    const restored = await z.innerText();
    if (restored !== b0text) throw new Error("restore did not put the block back");
  });

  // 14. Whiteboard blocks render an SVG canvas (P17 value inside a journey).
  await step("whiteboard block renders svg canvas", async () => {
    await page.locator('[data-testid="doc-doc-demo-0001"]').first().click();
    await expect(page.locator("svg.wb").first()).toBeVisible();
    await expect(page.locator("svg.wb rect").first()).toBeVisible();
  });

  // 14b. Whiteboard canvas lives inside the document editor (not a separate window yet).
  await step("whiteboard svg canvas is inside the document editor", async () => {
    await expect(page.locator("main#editor svg.wb").first()).toBeVisible();
  });

  // 14c. SCR-23 — the whiteboard editor window: dblclick opens, drag/text
  // edits persist through undo-redo, Esc closes, keyboard path reopens.
  await step("whiteboard editor window opens and edits persist", async () => {
    const wb = page.locator("svg.wb").first();
    await wb.dblclick();
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    // select a note/shape element (not the connector line) and drag it — the
    // drag is retried with a fresh click + measurement because a transient
    // re-render can eat the pointerdown and strand the element (the flake
    // that cascaded into the later whiteboard steps)
    const el = page.locator('[data-testid^="wb-el-"]:not(.wb-link)').first();
    let moved = false;
    for (let attempt = 0; attempt < 3 && !moved; attempt++) {
      await el.click();
      await expect(el).toHaveClass(/wb-sel/);
      const before = await el.boundingBox();
      if (!before) throw new Error("whiteboard element has no bounding box");
      await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await page.mouse.down();
      await page.mouse.move(before.x + before.width / 2 + 60, before.y + before.height / 2 + 40, { steps: 8 });
      await page.mouse.up();
      const after = await el.boundingBox();
      if (!after) throw new Error("whiteboard element lost its bounding box");
      moved = Math.abs(after.x - before.x) >= 30;
    }
    if (!moved) throw new Error("drag did not move the element");
    // double-click edits the text; Enter commits
    await el.dblclick();
    const ta = page.locator('[data-testid="wb-text"]');
    await expect(ta).toBeVisible();
    await ta.fill("edited note");
    await ta.press("Enter");
    await expect(ta).toHaveCount(0);
    // undo then redo restores the commit
    await page.locator('[data-testid="wb-undo"]').click();
    await page.locator('[data-testid="wb-redo"]').click();
    // Esc closes; the block preview reflects the committed edit
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect(page.locator("svg.wb").first()).toContainText("edited note");
    // keyboard path: focus the preview, Enter reopens, ⌘W closes
    await wb.focus();
    await page.keyboard.press("Enter");
    await expect(editor).toBeVisible();
    await page.keyboard.press("Meta+w");
    await expect(editor).toHaveCount(0);
  });

  // 14d. CMP-51: the whiteboard editing toolbar — tool selection with
  // shortcut badges, drag-drawn shapes, keep-active, eraser, undo, the
  // More-tools popover and tool shortcuts; the preview reflects the net
  // change once the editor closes.
  await step("whiteboard toolbar draws, erases and persists", async () => {
    const wb = page.locator("svg.wb").first();
    const previewG = wb.locator("g");
    const pBefore = await previewG.count();
    await wb.dblclick();
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    // rectangle tool: selecting it checks it, dragging a box adds a shape
    await page.locator('[data-testid="wb-tool-rect"]').click();
    await expect(page.locator('[data-testid="wb-tool-rect"]')).toHaveAttribute("aria-checked", "true");
    const shapes = page.locator('[data-testid="wb-canvas"] g.wb-shape');
    const sBefore = await shapes.count();
    const canvas = page.locator('[data-testid="wb-canvas"]');
    const box = await canvas.boundingBox();
    if (!box) throw new Error("canvas has no bounding box");
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.55);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.72, { steps: 4 });
    await page.mouse.up();
    await expect(shapes).toHaveCount(sBefore + 1);
    // keep-active: the rect tool stays selected after drawing
    await expect(page.locator('[data-testid="wb-tool-rect"]')).toHaveAttribute("aria-checked", "true");
    // undo removes the drawn shape
    await page.locator('[data-testid="wb-undo"]').click();
    await expect(shapes).toHaveCount(sBefore);
    // eraser: clicking a note deletes it
    await page.locator('[data-testid="wb-tool-eraser"]').click();
    const notes = page.locator('[data-testid="wb-canvas"] g.wb-note');
    const nBefore = await notes.count();
    await notes.first().click();
    await expect(notes).toHaveCount(nBefore - 1);
    // More-tools popover: frame/laser/lasso rows + keep-active preference
    await page.locator('[data-testid="wb-more"]').click();
    const pop = page.locator('[data-testid="wb-more-pop"]');
    await expect(pop).toBeVisible();
    await expect(pop.locator('[data-testid="wb-tool-frame"]')).toBeVisible();
    await expect(page.locator('[data-testid="wb-keep"]')).toBeChecked();
    // tool shortcut: "5" selects the arrow tool even with the popover open
    await page.keyboard.press("5");
    await expect(page.locator('[data-testid="wb-tool-arrow"]')).toHaveAttribute("aria-checked", "true");
    await page.locator('[data-testid="wb-more"]').click();
    await expect(pop).toHaveCount(0);
    // Esc closes; the preview lost exactly the erased note
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect(previewG).toHaveCount(pBefore - 1);
  });

  // 14e. SCR-21: the empty whiteboard block — the tap-to-start placeholder
  // in the document, PNG/SVG export from the canvas actions, and the
  // snapshot that replaces the placeholder once the editor closes.
  await step("empty whiteboard placeholder opens, exports and snapshots", async () => {
    const gBefore = await page.locator('[data-testid="wb-preview"] g').count();
    await page.keyboard.press("/");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-whiteboard").click();
    const empty = page.locator('[data-testid="wb-preview-empty"]');
    await expect(empty).toBeVisible();
    await expect(empty).toContainText("Tap to start whiteboard");
    await empty.dblclick();
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    await expect(page.getByTestId("wb-empty")).toContainText("hand tool");
    // Export the board as SVG and PNG from the canvas actions menu.
    await page.getByTestId("wb-export").click();
    await expect(page.getByTestId("wb-export-pop")).toBeVisible();
    const [dlSvg] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("wb-export-svg").click(),
    ]);
    expect(dlSvg.suggestedFilename()).toBe("whiteboard.svg");
    await page.getByTestId("wb-export").click();
    const [dlPng] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("wb-export-png").click(),
    ]);
    expect(dlPng.suggestedFilename()).toBe("whiteboard.png");
    // First note, then close: the block snapshot replaces the placeholder.
    await page.getByTestId("wb-empty-add").click();
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
    await expect(empty).toHaveCount(0);
    const gAfter = await page.locator('[data-testid="wb-preview"] g').count();
    expect(gAfter).toBe(gBefore + 1);
  });

  // 14f. CMP-40: canvas grid toggles (⌘' and the pill button) and the zoom
  // reset fits all content into view instead of snapping back to identity.
  await step("canvas grid toggles and reset fits content", async () => {
    await page.keyboard.press("Escape"); // clear any whiteboard a failed prior step left open
    await page.keyboard.press("/");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-whiteboard").click();
    await page.locator('[data-testid="wb-preview-empty"]').dblclick();
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    const gridRect = page.locator('[data-testid="wb-canvas"] rect[fill="url(#wb-dots)"]');
    await expect(gridRect).toHaveCount(1);
    await page.keyboard.press("Meta+Quote");
    await expect(gridRect).toHaveCount(0);
    await page.getByTestId("wb-grid").click();
    await expect(gridRect).toHaveCount(1);
    // One 200×90 note: the fit must clamp at 200% (600% would overflow).
    await page.getByTestId("wb-empty-add").click();
    await page.getByTestId("wb-zoom-out").click();
    await page.getByTestId("wb-zoom").click();
    const t = (await page.locator('[data-testid="wb-canvas"] > g[transform]').getAttribute("transform")) ?? "";
    expect(t).toContain("scale(2)");
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
  });

  // 14g. BEH-05: arrange, group and the clipboard act on the selection —
  // ⌘]/⌘[ permute wire order, ⌘G binds members so one click selects the
  // group, and duplicate/cut/paste round-trip the element count.
  await step("arrange, group and clipboard reorder elements", async () => {
    await page.keyboard.press("Escape"); // clear any whiteboard a failed prior step left open
    await page.keyboard.press("/");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-whiteboard").click();
    await page.locator('[data-testid="wb-preview-empty"]').first().dblclick();
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    await page.getByTestId("wb-empty-add").click();
    // The empty state unmounts after the first note — place the second
    // element with the rect tool (key 2) so both stay individually clickable.
    await page.keyboard.press("2");
    const canvas = page.locator('[data-testid="wb-canvas"]');
    const cb = await canvas.boundingBox();
    await canvas.click({ position: { x: (cb?.width ?? 800) * 0.62, y: (cb?.height ?? 600) * 0.62 } });
    await page.keyboard.press("1"); // keep-active is on by default — back to select
    const order = async () =>
      page.$$eval('[data-testid^="wb-el-"]', (els) => els.map((e) => e.getAttribute("data-testid") ?? ""));
    const two = await order();
    expect(two).toHaveLength(2);
    const first = two[0] ?? "";
    // Layer order: the bottom note steps forward (⌘]), then back (⌘[).
    await page.getByTestId(first).click();
    await page.keyboard.press("Meta+BracketRight");
    const swapped = await order();
    expect(swapped[1]).toBe(first);
    await page.keyboard.press("Meta+BracketLeft");
    expect(await order()).toEqual(two);
    // Clipboard: duplicate the note, cut it, paste it back.
    await page.keyboard.press("Meta+d");
    expect(await order()).toHaveLength(3);
    await page.keyboard.press("Meta+x");
    expect(await order()).toHaveLength(2);
    await page.keyboard.press("Meta+v");
    expect(await order()).toHaveLength(3);
    // The pasted copy lands on the original — drag the selection clear so
    // the member clicks below stay unambiguous.
    const pasteId = (await order()).at(-1) ?? "";
    const pb = await page.getByTestId(pasteId).boundingBox();
    if (pb !== null) {
      await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
      await page.mouse.down();
      await page.mouse.move(pb.x + pb.width / 2 + 260, pb.y + pb.height / 2 + 120);
      await page.mouse.up();
    }
    // Group: select all and ⌘G; one click on a member selects the group,
    // ⇧⌘G releases it and a click selects a single element again.
    await page.keyboard.press("Meta+a");
    await page.keyboard.press("Meta+g");
    // Deselect through the rect's own pointerdown: while a selection exists
    // the inspector (.wb-props) is pinned over the canvas's left edge and
    // elements jitter under the rect's center — a real click can hit either
    // obstruction. The dispatch runs the same SVG onCanvasDown handler
    // (select tool → setSel([])) a clear-background click would.
    const dot = page.locator('[data-testid="wb-canvas"] rect[fill="url(#wb-dots)"]');
    const deselect = () =>
      dot.evaluate((el) => {
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      });
    await deselect();
    await page.getByTestId(first).click();
    expect(await page.locator(".wb-sel").count()).toBe(3);
    await page.keyboard.press("Meta+Shift+g");
    // The release keeps the selection; clear it so the next click selects one.
    await deselect();
    await page.getByTestId(first).click();
    expect(await page.locator(".wb-sel").count()).toBe(1);
    // The more menu exposes the same arrange/group surface as buttons.
    await page.getByTestId("wb-more").click();
    await expect(page.getByTestId("wb-front")).toBeVisible();
    await page.getByTestId("wb-back").click();
    await expect(page.getByTestId("wb-more-pop")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
  });

  // 14h. CMP-53: the properties panels — the left panel styles the selection
  // (swatches, width, opacity, layers, actions) and the ⌥/ inspector reports
  // the scene and closes with its ✕.
  await step("properties panels style the selection and inspect the scene", async () => {
    await page.keyboard.press("Escape"); // clear any whiteboard a failed prior step left open
    await page.keyboard.press("/");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-whiteboard").click();
    await page.getByTestId("wb-preview-empty").first().dblclick();
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    await page.getByTestId("wb-empty-add").click();
    const note = page.locator('[data-testid^="wb-el-"]').first();
    await note.click();
    // The panel appears with a selection and hides without one.
    await expect(page.getByTestId("wb-props")).toBeVisible();
    await page.locator('[data-testid="wb-canvas"] rect[fill="url(#wb-dots)"]').click();
    await expect(page.getByTestId("wb-props")).toHaveCount(0);
    await note.click();
    // Swatches, width and opacity land on the element's markup.
    await page.getByTestId("wb-stroke-e03131").click();
    await page.getByTestId("wb-w-bold").click();
    await page.getByTestId("wb-opacity").fill("50");
    const markup = ((await note.evaluate((el) => el.outerHTML)) ?? "").replace(/\s+/g, "");
    // The CSSOM serialises colours as rgb() and spaces after colons —
    // compare on the whitespace-stripped serialisation.
    expect(markup).toContain("stroke:rgb(224,49,49)");
    expect(markup).toContain("stroke-width:2.5");
    expect(await note.getAttribute("opacity")).toBe("0.5");
    // Layers row permutes wire order; duplicate adds one.
    await page.getByTestId("wb-pp-front").click();
    await page.getByTestId("wb-pp-dup").click();
    expect(await page.locator('[data-testid^="wb-el-"]').count()).toBe(2);
    // The inspector opens with ⌥/, reports the scene and closes with its ✕.
    await page.keyboard.press("Alt+/");
    await expect(page.getByTestId("wb-inspector")).toBeVisible();
    await expect(page.getByTestId("wb-scene-count")).toHaveText("2");
    await page.getByTestId("wb-insp-close").click();
    await expect(page.getByTestId("wb-inspector")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
  });

  // 14i. CMP-54: the canvas menu — the hamburger popover's find panel
  // (⌘F, match rows, Escape closes it), background swatches recolour the
  // canvas, reset clears the board and ⌘Z restores it, and the help row
  // opens the help note.
  await step("canvas menu finds, recolours, resets and helps", async () => {
    await page.keyboard.press("Escape"); // clear any whiteboard a failed prior step left open
    await page.keyboard.press("/");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-whiteboard").click();
    await page.getByTestId("wb-preview-empty").first().dblclick();
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    await page.getByTestId("wb-empty-add").click();
    const note = page.locator('[data-testid^="wb-el-"]').first();
    await note.dblclick();
    const ta = page.locator('[data-testid="wb-text"]');
    await ta.fill("ship the canvas menu");
    await ta.press("Enter");
    // The hamburger popover: find / help / reset rows + background strip.
    await page.getByTestId("wb-menu-btn").click();
    await expect(page.getByTestId("wb-menu-pop")).toBeVisible();
    await expect(page.getByTestId("wb-menu-find")).toBeVisible();
    await expect(page.getByTestId("wb-menu-reset")).toBeVisible();
    // A background swatch recolours the canvas.
    await page.getByTestId("wb-bg-405877").click();
    await expect
      .poll(async () =>
        page.getByTestId("wb-canvas").evaluate((el) => (el as SVGElement).style.background),
      )
      .toContain("rgb(64, 88, 119)");
    // Find on canvas: the panel docks right, marks the stage finding (the
    // toolbar re-centres over the narrowed viewport) and lists matches.
    await page.getByTestId("wb-menu-find").click();
    await expect(page.getByTestId("wb-find")).toBeVisible();
    await expect(page.getByTestId("wb-stage")).toHaveClass(/finding/);
    await page.getByTestId("wb-find-input").fill("canvas menu");
    await expect(page.locator('[data-testid^="wb-findrow-"]')).toHaveCount(1);
    await page.locator('[data-testid^="wb-findrow-"]').first().click();
    await expect(page.locator(".wb-sel")).toHaveCount(1);
    // Escape in the field closes the panel and unmarks the stage.
    await page.getByTestId("wb-find-input").press("Escape");
    await expect(page.getByTestId("wb-find")).toHaveCount(0);
    await expect(page.getByTestId("wb-stage")).not.toHaveClass(/finding/);
    // ⌘F re-opens it; the close button dismisses it.
    await page.keyboard.press("Meta+f");
    await expect(page.getByTestId("wb-find")).toBeVisible();
    await page.getByTestId("wb-find-close").click();
    await expect(page.getByTestId("wb-find")).toHaveCount(0);
    // Reset clears the board; undo restores it.
    await page.getByTestId("wb-menu-btn").click();
    await page.getByTestId("wb-menu-reset").click();
    await expect(page.getByTestId("wb-count")).toContainText("0 elements");
    await page.keyboard.press("Meta+z");
    await expect(page.getByTestId("wb-count")).toContainText("1 element");
    // The help row opens the help note; its button closes it again.
    await page.getByTestId("wb-menu-btn").click();
    await page.getByTestId("wb-menu-help").click();
    await expect(page.getByTestId("wb-help")).toBeVisible();
    await page.getByTestId("wb-help-btn").click();
    await expect(page.getByTestId("wb-help")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
  });

  // 14j. CMP-67: the right-click context menu — the Paste row pastes the
  // clipboard copy, snap-to-objects aligns a dragged element to another's
  // edge within 8 px, Select all marks the board, zen mode hides the chrome
  // behind an exit chip, Copy as PNG/SVG fill the clipboard, and the grid
  // and properties rows toggle their surfaces.
  await step("context menu copies, pastes, snaps and zens", async () => {
    await page.keyboard.press("Escape"); // clear any whiteboard a failed prior step left open
    await page.keyboard.press("/");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-whiteboard").click();
    await page.getByTestId("wb-preview-empty").first().dblclick();
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    await page.getByTestId("wb-empty-add").click();
    const note = page.locator('[data-testid^="wb-el-"]').first();
    await note.dblclick();
    const ta = page.locator('[data-testid="wb-text"]');
    await ta.fill("ctx menu");
    await ta.press("Enter");
    // Copy the note, then paste it back through the menu's Paste row.
    await page.keyboard.press("Meta+c");
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await expect(page.getByTestId("wb-ctx")).toBeVisible();
    await expect(page.locator('[data-testid="wb-ctx"] .wb-menu-row')).toHaveCount(8);
    await page.getByTestId("wb-ctx-paste").click();
    await expect(page.getByTestId("wb-count")).toContainText("2 elements");
    await expect(page.getByTestId("wb-ctx")).toHaveCount(0);
    // Snap to objects: drag the pasted note within 8 px of the first note's
    // left edge — on release it snaps exactly onto it.
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await page.getByTestId("wb-ctx-snap").click();
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await expect(page.getByTestId("wb-ctx-snap")).toHaveAttribute("aria-pressed", "true");
    const notes = page.locator('[data-testid^="wb-el-"]');
    const rx = async (n: number) => Number((await notes.nth(n).locator("rect").first().getAttribute("x")) ?? "NaN");
    const aBox = (await notes.nth(0).boundingBox())!;
    const bBox = (await notes.nth(1).boundingBox())!;
    await page.mouse.move(bBox.x + bBox.width / 2, bBox.y + bBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(aBox.x + bBox.width / 2 + 4, bBox.y + bBox.height / 2, { steps: 1 });
    await page.mouse.up();
    expect(Math.abs((await rx(1)) - (await rx(0)))).toBeLessThan(0.5);
    // The Paste row pastes again; Select all marks the whole board.
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await page.getByTestId("wb-ctx-paste").click();
    await expect(page.getByTestId("wb-count")).toContainText("3 elements");
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await page.getByTestId("wb-ctx-selectall").click();
    await expect(page.locator(".wb-sel")).toHaveCount(3);
    // Zen mode hides the chrome; the exit chip restores it.
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await page.getByTestId("wb-ctx-zen").click();
    await expect(page.getByTestId("wb-toolbar")).toBeHidden();
    await expect(page.getByTestId("wb-zen-exit")).toBeVisible();
    await page.getByTestId("wb-zen-exit").click();
    await expect(page.getByTestId("wb-toolbar")).toBeVisible();
    // Clipboard rows: PNG lands as an image, SVG as markup.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await page.getByTestId("wb-ctx-png").click();
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            try {
              const items = await navigator.clipboard.read();
              return items[0]?.types.includes("image/png") ?? false;
            } catch {
              return false;
            }
          }),
        { timeout: 20000 },
      )
      .toBe(true);
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await page.getByTestId("wb-ctx-svg").click();
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            try {
              const items = await navigator.clipboard.read();
              const it = items[0];
              if (it === undefined) return false;
              if (it.types.includes("image/svg+xml")) return (await (await it.getType("image/svg+xml")).text()).startsWith("<svg");
              if (it.types.includes("text/plain")) return (await (await it.getType("text/plain")).text()).startsWith("<svg");
              return false;
            } catch {
              return false;
            }
          }),
        { timeout: 20000 },
      )
      .toBe(true);
    // The grid and properties rows toggle their surfaces.
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await page.getByTestId("wb-ctx-grid").click();
    await page.getByTestId("wb-canvas").click({ button: "right" });
    await expect(page.getByTestId("wb-ctx-grid")).toHaveAttribute("aria-pressed", "false");
    await page.getByTestId("wb-ctx-props").click();
    await expect(page.getByTestId("wb-inspector")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
  });

  // 14k. FEAT-38: generation — mermaid text becomes editable shapes through
  // the More-tools Generate section (non-flowchart input reports an error),
  // and ⌘↑↓ grows a connected flowchart from the selection while the canvas
  // hint advertises the shortcut.
  await step("generate mermaid shapes and grow a flowchart", async () => {
    await page.keyboard.press("Escape"); // clear any whiteboard a failed prior step left open
    await page.keyboard.press("/");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-whiteboard").click();
    await page.getByTestId("wb-preview-empty").first().dblclick();
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    // The Generate section header and the expandable mermaid row.
    await page.getByTestId("wb-more").click();
    await page.getByTestId("wb-gen").click();
    await expect(page.getByTestId("wb-gen-pop")).toBeVisible();
    await expect(page.getByTestId("wb-gen")).toHaveAttribute("aria-expanded", "true");
    // Empty state: Generate stays disabled until the source has content.
    await expect(page.getByTestId("wb-gen-run")).toBeDisabled();
    await page.getByTestId("wb-gen-field").fill("graph TD;\nA[Start] --> B[Ship it]");
    await expect(page.getByTestId("wb-gen-run")).toBeEnabled();
    await page.getByTestId("wb-gen-run").click();
    await expect(page.getByTestId("wb-count")).toContainText("3 elements");
    await expect(editor.locator(".wb-note")).toHaveCount(2);
    await expect(editor.locator(".wb-link")).toHaveCount(1);
    await expect(editor).toContainText("Start");
    // Error state: non-flowchart input reports instead of committing.
    await page.getByTestId("wb-more").click();
    await page.getByTestId("wb-gen").click();
    await page.getByTestId("wb-gen-field").fill("not a flowchart ~~~");
    await page.getByTestId("wb-gen-run").click();
    await expect(page.getByTestId("wb-error")).toBeVisible();
    await expect(page.getByTestId("wb-count")).toContainText("3 elements");
    await page.getByTestId("wb-more").click();
    // Flowchart growth: select a note — the hint advertises ⌘↑↓ — then grow.
    await editor.locator(".wb-note").first().click();
    await expect(page.getByTestId("wb-flow-hint")).toBeVisible();
    await page.keyboard.press("Meta+ArrowDown");
    await expect(page.getByTestId("wb-count")).toContainText("5 elements");
    await expect(editor.locator(".wb-note")).toHaveCount(3);
    await expect(editor.locator(".wb-link")).toHaveCount(2);
    // ⌘↑ grows upstream from the new node; undo removes the last growth.
    await page.keyboard.press("Meta+ArrowUp");
    await expect(page.getByTestId("wb-count")).toContainText("7 elements");
    await page.getByTestId("wb-undo").click();
    await expect(page.getByTestId("wb-count")).toContainText("5 elements");
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
  });

  // 14l. FEAT-37: the legacy whiteboard migrates — the fixture's legacy
  // board wears an Update Needed label; opening it shows the migration
  // dialog (Cancel and Escape dismiss; Create new version generates a
  // current-framework copy directly below the original with every item
  // copied, the original keeps its label, and the migration repeats).
  await step("legacy whiteboard migrates end-to-end", async () => {
    // a previous step may have leaked an open editor — Escape clears it
    await page.keyboard.press("Escape");
    await page.getByTestId("wb-legacy").dblclick();
    const mig = page.locator('[data-testid="wb-migrate"]');
    await expect(mig).toBeVisible();
    await expect(page.getByTestId("wb-migrate-create")).toBeVisible();
    await expect(page.getByTestId("wb-migrate-cancel")).toBeVisible();
    await page.getByTestId("wb-migrate-cancel").click();
    await expect(mig).toHaveCount(0);
    await page.getByTestId("wb-legacy").dblclick();
    await expect(mig).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(mig).toHaveCount(0);
    const rowsBefore = await page.locator('#editor > .col > div[data-testid^="block-"]').count();
    await page.getByTestId("wb-legacy").dblclick();
    await expect(mig).toBeVisible();
    await page.getByTestId("wb-migrate-create").click();
    await expect(mig).toHaveCount(0);
    const rowsAfter = await page.locator('#editor > .col > div[data-testid^="block-"]').count();
    expect(rowsAfter).toBe(rowsBefore + 1);
    await expect(page.getByTestId("wb-legacy-badge")).toHaveCount(1);
    const ver = await page.evaluate(() => {
      const leg = document.querySelector('[data-testid="wb-legacy"]');
      let row: Element | null = leg;
      while (row && !(row.getAttribute("data-testid") ?? "").startsWith("block-")) row = row.parentElement;
      const sib = row?.nextElementSibling;
      return {
        tid: sib?.getAttribute("data-testid") ?? null,
        hasPreview: !!sib?.querySelector('[data-testid="wb-preview"]'),
        hasLegacy: !!sib?.querySelector('[data-testid="wb-legacy"]'),
      };
    });
    expect(ver.tid).toMatch(/^block-\d+$/);
    expect(ver.hasPreview).toBe(true);
    expect(ver.hasLegacy).toBe(false);
    // the migration opened the editor on the new version with the copied items
    const editor = page.locator('[data-testid="wb-editor"]');
    await expect(editor).toBeVisible();
    await expect(page.getByTestId("wb-count")).toContainText("2 elements");
    await page.keyboard.press("Escape");
    await expect(editor).toHaveCount(0);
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

  // 15b. Page blocks: insert from the Insert tab, convert page->card and back
  // (feature X-pagecard-toggle; also pins the .editing row class from X-edit-tint).
  await step("page block inserts and converts page to card", async () => {
    await page.getByTestId("panel-tab-insert").click();
    await page.getByTestId("insert-page").click();
    const rows = page.locator('[data-testid^="block-"]');
    await rows.last().click();
    await expect(rows.last()).toHaveClass(/editing/);
    await expect(page.getByTestId("edit-bar")).toContainText("Page type");
    await page.getByTestId("ebar-card").click();
    await expect(page.locator(".page.card").last()).toBeVisible();
    await page.getByTestId("ebar-page").click();
    await expect(page.getByTestId("ebar-page")).toHaveClass(/on/);
  });

  // 15c. Non-text blocks raise the move bar; moving reorders and the
  // focused state follows the block (feature X-edit-bar).
  await step("move bar reorders a non-text block", async () => {
    await page.getByTestId("block-19").click();
    await expect(page.getByTestId("ebar-move-down")).toBeVisible();
    const before = await page.getByTestId("block-19").textContent();
    await page.getByTestId("ebar-move-down").click();
    await expect(page.getByTestId("block-20")).toContainText(before!.slice(0, 8));
    await expect(page.getByTestId("block-20")).toHaveClass(/editing/);
  });

  // 15d. Outline section: the first heading row jumps the editor to its block
  // and carries the focused state (feature X-outline — idea's sidebar TOC).
  // The row is located generically: earlier drag-reorder steps shift which
  // block index holds the first heading.
  await step("outline jumps to a heading block", async () => {
    const row = page.locator(".outline-row").first();
    await expect(row).toBeVisible();
    const tid = (await row.getAttribute("data-testid")) ?? "";
    const idx = tid.replace("outline-", "");
    await row.click();
    await expect(page.getByTestId("block-" + idx)).toHaveClass(/editing/);
    await expect(row).toHaveClass(/on/);
  });

  // 15e. Attachments section (feature X-sidebar-switcher — idea's Attachments
  // view): the doc's media and links are indexed under MEDIA/LINKS groups, and
  // a row jumps to its block. Document-agnostic: docs with attachments show
  // rows, docs without show the empty state.
  await step("attachments section lists doc media and links", async () => {
    await expect(page.getByTestId("sec-attachments")).toBeVisible();
    const rows = page.locator(".att-row");
    if ((await rows.count()) > 0) {
      await expect(page.locator(".att-group").first()).toBeVisible();
      const tid = (await rows.first().getAttribute("data-testid")) ?? "";
      const idx = tid.replace("att-row-", "");
      await rows.first().click();
      await expect(page.getByTestId("block-" + idx)).toHaveClass(/editing/);
    } else {
      await expect(page.getByTestId("attachments-empty")).toBeVisible();
    }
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
    if (!style.includes("/theme/backdrop")) throw new Error("theme backdrop image missing: " + style);
    if (!style.includes("--leon-sep-image")) throw new Error("washi separator var missing: " + style);
    if (!style.includes("SF Pro Rounded")) throw new Error("rounded font stack missing: " + style);
    // idea's styling pairs pin the text colour; the dark default renders the
    // dark half, light the light half — either is a faithful idea render.
    if (!style.includes("rgb(42, 42, 42)") && !style.includes("rgb(232, 232, 232)")) {
      throw new Error("page text colour missing: " + style);
    }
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

  // 18b. The Format tab styles the focused block, then restores the fixture state (feature X-format-tab).
  await step("format tab styles the focused block", async () => {
    await page.getByTestId("block-0").click();
    await page.getByTestId("panel-tab-format").click();
    await expect(page.getByTestId("format-tab")).toBeVisible();
    const strong = page.getByTestId("fmt-strong");
    await strong.click();
    await expect(strong).toHaveClass("on"); // the block is now "**LEON demo**"
    await strong.click();
    await expect(strong).not.toHaveClass("on");
    await page.getByTestId("textstyle-h2").click();
    await expect(page.getByTestId("textstyle-h2")).toHaveClass("on");
    await page.getByTestId("textstyle-h1").click(); // restore the fixture's heading
    await expect(page.getByTestId("textstyle-h1")).toHaveClass("on");
  });

  // 18c. "\" opens the palette anywhere; the fresh block lands after the focused one (feature X-insert-tab).
  await step("backslash inserts after the focused block", async () => {
    const { blocks } = await snapshot(page);
    await page.getByTestId("block-1").click();
    await page.keyboard.press("Backslash");
    await expect(page.getByTestId("slash-menu")).toBeVisible();
    await page.getByTestId("slash-math").click();
    await expect(page.getByTestId("slash-menu")).toHaveCount(0);
    const after = await snapshot(page);
    if (after.blocks.length !== blocks.length + 1) throw new Error("backslash insert did not grow the document");
    if (after.blocks[2]?.type !== "math") throw new Error("math did not land at editing + 1: " + String(after.blocks[2]?.type));
    await expect(page.getByTestId("block-2")).toContainText("x^2");
  });

  // 19. The style library (idea "All Styles") applies a curated theme.
  await step("style library applies a curated theme", async () => {
    await page.getByTestId("panel-tab-style").click(); // 18b leaves the panel on Format; set own state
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

  // 20b. SCR-17 — tab bar chrome: flanking sidebar/Home/bell/info controls,
  // the ✕ rides hover on inactive pills (the active pill keeps its ✕), and
  // the View ▸ Tab Bar toggle hides the pills while the chrome remains.
  await step("tab bar chrome, hover close and bar toggle", async () => {
    await page.getByTestId("doc-doc-plain-0003").click(); // second tab → pills
    await expect(page.getByTestId("tab-bar")).toBeVisible();
    await expect(page.getByTestId("tabbar-side")).toBeVisible();
    await expect(page.getByTestId("tabbar-home")).toBeVisible();
    await expect(page.getByTestId("tabbar-bell")).toBeVisible();
    await expect(page.getByTestId("tabbar-info")).toBeVisible();
    await expect(page.getByTestId("tabbar-side-dot")).toBeVisible(); // open tasks
    // ✕ hidden until hover on an inactive pill; the active pill keeps its ✕
    const inactiveClose = page.getByTestId("tab-close-doc-demo-0001");
    await expect(inactiveClose).toHaveCSS("opacity", "0");
    await inactiveClose.hover();
    await expect(inactiveClose).toHaveCSS("opacity", "1");
    await expect(page.getByTestId("tab-close-doc-plain-0003")).toHaveCSS("opacity", "1");
    // sidebar toggle hides and restores the sidebar
    await page.getByTestId("tabbar-side").click();
    await expect(page.locator(".sidebar")).toBeHidden();
    await page.getByTestId("tabbar-side").click();
    await expect(page.locator(".sidebar")).toBeVisible();
    // notification centre: the bell opens the popover; the mute row inside
    // it flips the bell's pressed state (the slash carries it); Escape closes
    await page.getByTestId("tabbar-bell").click();
    await expect(page.getByTestId("notif-pop")).toBeVisible();
    await page.getByTestId("notif-mute").click();
    await expect(page.getByTestId("tabbar-bell")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("notif-mute").click();
    await expect(page.getByTestId("tabbar-bell")).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("notif-pop")).toHaveCount(0);
    // info toggle hides and restores the info panel
    await page.getByTestId("tabbar-info").click();
    await expect(page.getByTestId("info-panel")).toBeHidden();
    await page.getByTestId("tabbar-info").click();
    await expect(page.getByTestId("info-panel")).toBeVisible();
    // Home opens the first vault document
    await page.getByTestId("tabbar-home").click();
    await expect(page.locator(".doc-meta strong")).toContainText("demo");
    // View ▸ Tab Bar: the settings toggle hides the pills, chrome remains
    await page.getByTestId("settings-btn").click();
    await page.getByTestId("set-nav-appearance").click();
    await page.getByTestId("set-tabbar").click();
    await page.getByTestId("settings-close").click();
    await expect(page.getByTestId("tab-strip")).toHaveCount(0);
    await expect(page.getByTestId("tab-bar")).toBeVisible();
    await page.getByTestId("settings-btn").click();
    await page.getByTestId("set-nav-appearance").click();
    await page.getByTestId("set-tabbar").click();
    await page.getByTestId("settings-close").click();
    await expect(page.getByTestId("tab-strip")).toBeVisible();
    // leave the demo doc open and active for the next steps
    await page.getByTestId("tab-close-doc-plain-0003").click();
    await expect(page.getByTestId("tab-doc-plain-0003")).toHaveCount(0);
    await page.getByTestId("tab-doc-demo-0001").click();
    await expect(page.locator(".doc-meta strong")).toContainText("demo");
  });

  // 20b. FEAT-60 — window interface: the title bar is the window chrome —
  // it follows the active document and walks the window's own history.
  await step("window chrome follows the document and navigates", async () => {
    await page.keyboard.press("Escape"); // clear any surface a failed prior step left open
    await page.getByTestId("doc-doc-plain-0003").click();
    await expect(page.getByTestId("window-title")).toContainText("Plain");
    const winTitle = (await page.getByTestId("window-title").textContent())?.trim();
    expect(await page.title()).toBe(winTitle);
    // window-level back / forward buttons walk the history
    const back = page.getByTestId("window-back");
    const fwd = page.getByTestId("window-forward");
    await expect(back).toBeEnabled();
    await back.click();
    await expect(page.getByTestId("window-title")).toContainText("demo");
    await expect(fwd).toBeEnabled();
    await fwd.click();
    await expect(page.getByTestId("window-title")).toContainText("Plain");
    // keyboard path: ⌥⌘← walks back
    await page.keyboard.press("ControlOrMeta+Alt+ArrowLeft");
    await expect(page.getByTestId("window-title")).toContainText("demo");
  });

  // 20b2. FEAT-61 — the webview bridge contract is tracked in one module and
  // rides a window hook; the router works without the native shell.
  await step("webview bridge contract is tracked", async () => {
    const bridge = await page.evaluate(() => window.__leonBridge ?? null);
    expect(bridge).not.toBeNull();
    expect(bridge!.tauri).toBe(false); // the journey runs in a plain browser
    expect(bridge!.contract.events).toEqual([
      "leon://open", "leon://save", "leon://menu", "leon://docs", "leon://tab",
    ]);
    expect(bridge!.contract.command).toBe("save_markdown");
    // The shell-free half of the contract: the router rides a CustomEvent.
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("leon://menu", { detail: { id: "quick-open" } })));
    await expect(page.getByTestId("quick-open")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("quick-open")).toBeHidden();
  });

  // 20b3. FEAT-62 — bundled typefaces: the woff2 ships with the app (no CDN),
  // all three families load locally and the document renders in the display face.
  await step("bundled typefaces render the document locally", async () => {
    const faceInfo = await page.evaluate(async () => {
      await Promise.all([
        document.fonts.load('700 32px "Fraunces"'),
        document.fonts.load('500 14px "IBM Plex Mono"'),
        document.fonts.load('400 16px "Source Serif 4"'),
      ]);
      const loaded = {
        fraunces: document.fonts.check('700 32px "Fraunces"'),
        plex: document.fonts.check('500 14px "IBM Plex Mono"'),
        serif: document.fonts.check('400 16px "Source Serif 4"'),
      };
      // CSSOM sweep of the @font-face rules — deterministic, unlike the
      // performance buffer (80 steps of requests evict early entries).
      let faces = 0;
      let allLocal = true;
      const fams = new Set<string>();
      for (const sheet of Array.from(document.styleSheets)) {
        let rules: CSSRuleList;
        try { rules = sheet.cssRules; } catch { continue; }
        for (const rule of Array.from(rules)) {
          if (rule instanceof CSSFontFaceRule) {
            faces++;
            fams.add(rule.style.getPropertyValue("font-family").replace(/"/g, ""));
            const src = rule.style.getPropertyValue("src");
            if (!src.includes("/fonts/") || !src.includes(".woff2")) allLocal = false;
          }
        }
      }
      return { loaded, faces, allLocal, fams: Array.from(fams) };
    });
    expect(faceInfo.loaded.fraunces).toBe(true);
    expect(faceInfo.loaded.plex).toBe(true);
    expect(faceInfo.loaded.serif).toBe(true);
    expect(faceInfo.faces).toBeGreaterThanOrEqual(30);
    expect(faceInfo.allLocal).toBe(true);
    expect(faceInfo.fams).toContain("Fraunces");
    expect(faceInfo.fams).toContain("IBM Plex Mono");
    expect(faceInfo.fams).toContain("Source Serif 4");
    const fam = await page.locator(".doc-meta strong").evaluate((el) => getComputedStyle(el).fontFamily);
    expect(fam).toContain("Fraunces");
  });

  // 20b4. FEAT-63 — config service: the environment model, feature flags and
  // the SyncV2 config ride the window hook; dev keeps the QA tool (the gated
  // button's run is pinned by probe-feat63, the flags by tests/config.test.ts).
  await step("config service gates surfaces by environment", async () => {
    const cfg = await page.evaluate(() => window.__leonConfig ?? null);
    expect(cfg).not.toBeNull();
    expect(cfg?.environment).toBe("development");
    expect(cfg?.flags.stressTools).toBe(true);
    expect(cfg?.flags.spellcheck).toBe(true);
    expect(cfg?.syncV2.snapshotUrl).toBe("/leon-live.json");
    expect(cfg?.syncV2.apiUrl).toBe(null);
    await expect(page.getByTestId("stress-btn")).toBeVisible();
  });

  // 20c. FEAT-40 — state restoration: the tab model (order + active doc)
  // survives a reload — the restore re-runs when the snapshot arrives.
  await step("tab state survives reload", async () => {
    // The daily view's on-demand date notes live only in the session's DOCS
    // array — yesterday/tomorrow docs do not survive the reload, so close
    // their tabs first and assert the durable strip verbatim. Today's note
    // is re-created on every boot (ensureDailyDoc) and stays.
    const iso = new Date().toISOString().slice(0, 10);
    const dailyTabs = page.locator('.tabstrip button[data-testid^="tab-daily-"]');
    const nDaily = await dailyTabs.count();
    for (let i = nDaily - 1; i >= 0; i--) {
      const t = await dailyTabs.nth(i).getAttribute("data-testid");
      if (t && t !== "tab-daily-" + iso) {
        const close = page.getByTestId("tab-close-" + t.slice("tab-".length));
        if (await close.count()) await close.click();
      }
    }
    const readStrip = () =>
      page.locator(".tabstrip .tab").evaluateAll((els) =>
        els.map((el) => el.querySelector("button")?.getAttribute("data-testid") ?? ""),
      );
    const activeOf = () =>
      page
        .locator('.tabstrip .tab.on button[data-testid^="tab-"]:not([data-testid^="tab-close-"])')
        .getAttribute("data-testid");
    const before = await readStrip();
    const activeBefore = await activeOf();
    await page.reload();
    await page.waitForSelector('[data-testid="tab-strip"]');
    const after = await readStrip();
    if (after.join("|") !== before.join("|")) {
      throw new Error("tab order not restored: " + after.join("|") + " vs " + before.join("|"));
    }
    const activeAfter = await activeOf();
    if (activeAfter !== activeBefore) throw new Error("active tab not restored: " + String(activeAfter));
    await expect(page.locator(".doc-meta strong")).toContainText("demo");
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

  // SCR-12 — find-bar match stepping: the recursive scan finds subpage
  // (nested) content — "features" occurs only in the Handbook's nested
  // blocks — the count reads "k of m", the arrows and Enter move the
  // selection, and the matched row tints.
  await step("find bar steps matches and searches subpages", async () => {
    await page.keyboard.press("Control+k");
    await page.getByTestId("quick-input").fill("Handbook");
    await page.locator(".quick-list button").first().click();
    await page.keyboard.press("Control+f");
    const bar = page.getByTestId("find-bar");
    await expect(bar).toBeVisible();
    await page.getByTestId("find-input").fill("features");
    await expect(page.getByTestId("find-count")).toContainText("1 of");
    await expect(page.locator(".find-hit").first()).toBeVisible();
    await page.getByTestId("find-next").click();
    await expect(page.getByTestId("find-count")).toContainText("2 of");
    await page.getByTestId("find-prev").click();
    await expect(page.getByTestId("find-count")).toContainText("1 of");
    await page.getByTestId("find-input").press("Enter");
    await expect(page.getByTestId("find-count")).toContainText("2 of");
    await page.locator('[data-testid="find-bar"] button').last().click();
    await expect(bar).toHaveCount(0);
  });

  // 22. Quick open (⌘K) jumps between documents.
  await step("quick open jumps between documents", async () => {
    await page.keyboard.press("Control+k");
    await expect(page.getByTestId("quick-open")).toBeVisible();
    await page.getByTestId("quick-input").fill(taskDocWord);
    await page.locator(".quick-list button").first().click();
    await expect(page.locator(".doc-meta strong")).toContainText(taskDocWord);
  });

  // SCR-10 — the quick-open palette: ⌘⇧O opens it; an empty query lists
  // recents under DOCUMENTS with date/folder/space group heads and row
  // subtitles; a query ranks fuzzy matches and adds the PAGES section with
  // snippet previews; the keyboard path opens a doc.
  await step("quick open groups recents and fuzzy pages", async () => {
    await page.keyboard.press("Meta+Shift+o"); // ⌘⇧O — idea's palette shortcut
    const palette = page.getByTestId("quick-open");
    await expect(palette).toBeVisible();
    // Empty query: DOCUMENTS section with group heads + row subtitles.
    await expect(page.getByTestId("quick-sec-docs")).toBeVisible();
    await expect(page.locator(".quick-date").first()).toBeVisible();
    await expect(page.locator(".quick-sub").first()).toBeVisible();
    // A query adds the PAGES (content) section with snippet previews.
    await page.getByTestId("quick-input").fill("craft");
    await expect(page.getByTestId("quick-sec-pages")).toBeVisible();
    await expect(page.locator(".quick-snip").first()).toBeVisible();
    // Full keyboard path: ArrowDown moves the selection, Enter opens.
    await page.getByTestId("quick-input").press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(palette).toHaveCount(0);
    // No matches shows the empty state; Escape dismisses.
    await page.keyboard.press("Meta+Shift+o");
    await expect(palette).toBeVisible();
    await page.getByTestId("quick-input").fill("zzzq");
    await expect(page.getByTestId("quick-empty")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);
  });

  // SCR-13 — the Settings view: two-column nav (Space/General groups), nine
  // working panes, keyboard path via ⌘, and Escape; Stats computes from the
  // snapshot, and preference switches are keyboard-activatable.
  await step("settings view navigates nine panes with keyboard", async () => {
    await page.keyboard.press("Meta+,"); // ⌘, opens the view (keyboard path)
    const view = page.locator('[data-testid="set-view"]');
    await expect(view).toBeVisible();
    // Nav is grouped: Space Settings and General Settings headings.
    await expect(page.locator(".set-ghead", { hasText: "Space Settings" })).toBeVisible();
    await expect(page.locator(".set-ghead", { hasText: "General Settings" })).toBeVisible();
    const panes = ["templates", "published", "stats", "folders", "tags", "space", "appearance", "language", "advanced"];
    for (const p of panes) {
      await page.getByTestId("set-nav-" + p).click();
      await expect(page.getByTestId("set-pane-" + p)).toBeVisible();
    }
    // Stats computes honestly from the snapshot: 12 docs, blocks > 0.
    await page.getByTestId("set-nav-stats").click();
    await expect(page.getByTestId("set-stat-docs")).toHaveText("12");
    const blocks = Number(await page.getByTestId("set-stat-blocks").innerText());
    if (!(blocks > 0)) throw new Error("stats blocks empty: " + blocks);
    // A preference switch flips its aria-checked state via the keyboard.
    await page.getByTestId("set-nav-appearance").click();
    const sw = page.getByTestId("set-sound");
    const was = await sw.getAttribute("aria-checked");
    await sw.focus();
    await page.keyboard.press("Enter");
    await expect(sw).not.toHaveAttribute("aria-checked", was ?? "");
    // Escape closes; ⌘, toggles back; × closes for good.
    await page.keyboard.press("Escape");
    await expect(view).toHaveCount(0);
    await page.keyboard.press("Meta+,");
    await expect(view).toBeVisible();
    await page.getByTestId("settings-close").click();
    await expect(view).toHaveCount(0);
  });

  // 23. Settings appearance override recolors the editor (dark text half).
  // SCR-13 — the Settings view owns #editor while open, so the colour
  // assertion reads the editor canvas after closing; the override persists.
  await step("settings dark override recolors the editor", async () => {
    await page.getByTestId("doc-doc-demo-0001").click(); // styled doc carries the colour pair
    await page.getByTestId("settings-btn").click();
    await expect(page.getByTestId("set-view")).toBeVisible();
    await page.getByTestId("set-nav-appearance").click();
    await page.getByTestId("appearance-dark").click();
    await page.getByTestId("settings-close").click();
    const style = (await page.locator("#editor").getAttribute("style")) ?? "";
    if (!style.includes("rgb(232, 232, 232)")) throw new Error("dark text colour missing: " + style);
    await page.getByTestId("settings-btn").click();
    await page.getByTestId("set-nav-appearance").click();
    await page.getByTestId("appearance-system").click();
    await page.getByTestId("settings-close").click();
    // System falls back to the OS scheme; the journey browser runs light, so the
    // styled document must return to idea's light text half.
    const systemStyle = (await page.locator("#editor").getAttribute("style")) ?? "";
    if (!systemStyle.includes("rgb(42, 42, 42)")) throw new Error("system reset lost light text: " + systemStyle);
  });

  // 23b. The measure setting re-sets the sheet's column (Settings ▸ Measure).
  await step("measure setting re-sets the sheet column", async () => {
    await page.getByTestId("doc-doc-demo-0001").click();
    const colMax = async (): Promise<string> =>
      page.locator("#editor > .col").evaluate((el) => getComputedStyle(el).maxWidth);
    const before = await colMax(); // read with the doc canvas mounted
    await page.getByTestId("settings-btn").click();
    await expect(page.getByTestId("set-view")).toBeVisible();
    await page.getByTestId("set-nav-appearance").click();
    await page.getByTestId("measure-input").focus();
    for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight");
    await expect(page.locator(".meas-val")).toHaveText("86 ch");
    await page.getByTestId("settings-close").click();
    const after = await colMax(); // the canvas remounts with the new measure
    if (before === after) throw new Error(`measure had no effect: ${before} -> ${after}`);
  });

  // 23c. FEAT-59 — the Connections pane is the tenth Settings pane: an
  // add/edit form (name + kind + secret), a masked key list, an empty state
  // on a fresh store, an error state on a bad add, revoke, and a keyboard
  // path (the form submits on Enter). The secret never shows in full at rest.
  await step("connections pane manages API keys", async () => {
    await page.getByTestId("settings-btn").click();
    await expect(page.getByTestId("set-view")).toBeVisible();
    await page.getByTestId("set-nav-connections").click();
    await expect(page.getByTestId("set-pane-connections")).toBeVisible();
    // empty state on a fresh store
    await expect(page.getByTestId("conn-empty")).toBeVisible();
    // add a key; the secret masks to its last four characters
    await page.getByTestId("conn-name").fill("Prod MCP");
    await page.getByTestId("conn-kind").selectOption("mcp");
    await page.getByTestId("conn-key").fill("key-prod-aaaa");
    await page.getByTestId("conn-add").click();
    await expect(page.getByTestId("conn-empty")).toHaveCount(0);
    await expect(page.locator(".conn-row")).toHaveCount(1);
    await expect(page.locator(".conn-rowkey")).toContainText("aaaa");
    // error state on a nameless add
    await page.getByTestId("conn-add").click();
    await expect(page.getByTestId("conn-error")).toBeVisible();
    // a second key clears the error
    await page.getByTestId("conn-name").fill("Staging REST");
    await page.getByTestId("conn-kind").selectOption("rest");
    await page.getByTestId("conn-key").fill("key-stg-bbbb");
    await page.getByTestId("conn-add").click();
    await expect(page.getByTestId("conn-error")).toHaveCount(0);
    await expect(page.locator(".conn-row")).toHaveCount(2);
    // edit in place: the first key's secret changes, the mask follows
    await page.locator(".conn-row").first().getByTestId(/^conn-edit-/).click();
    await page.getByTestId("conn-key").fill("key-prod-cccc");
    await page.getByTestId("conn-add").click();
    await expect(page.locator(".conn-row").first().locator(".conn-rowkey")).toContainText("cccc");
    // revoke both, back to the empty state
    await page.locator(".conn-row").first().getByTestId(/^conn-revoke-/).click();
    await page.locator(".conn-row").first().getByTestId(/^conn-revoke-/).click();
    await expect(page.getByTestId("conn-empty")).toBeVisible();
    // keyboard path: the add form submits on Enter
    await page.getByTestId("conn-name").focus();
    await page.keyboard.type("KB key");
    await page.getByTestId("conn-key").focus();
    await page.keyboard.type("key-kb-dddd");
    await page.getByTestId("conn-add").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("conn-empty")).toHaveCount(0);
    await expect(page.locator(".conn-row")).toHaveCount(1);
    // close Settings the way the neighbouring steps do
    await page.getByTestId("settings-close").click();
    await expect(page.getByTestId("set-view")).toHaveCount(0);
  });

  // 24. SCR-19 — the templates gallery is a full-canvas grid: cards carry a
  // title, a derived preview and a category tag; the filter narrows them and
  // a no-match query shows the empty state; a focused card + Enter creates
  // the document (the keyboard path) and closes the gallery.
  await step("templates create a new document", async () => {
    await page.getByTestId("templates-btn").click();
    await expect(page.getByTestId("tpl-view")).toBeVisible();
    await expect(page.getByTestId("tpl-card-Gratitude-Journal")).toBeVisible();
    await expect(page.getByTestId("tpl-card-Weekly-Review")).toBeVisible();
    await expect(page.getByTestId("tpl-card-Meeting-Notes")).toBeVisible();
    await expect(page.getByTestId("tpl-tag-Weekly-Review")).toHaveText("Planning");
    await expect(page.getByTestId("tpl-preview-Weekly-Review")).toHaveText("Wins · Open loops · Next week");
    // the filter narrows the grid; a no-match query shows the empty state
    await page.getByTestId("tpl-filter").fill("meeting");
    await expect(page.getByTestId("tpl-card-Meeting-Notes")).toBeVisible();
    await expect(page.getByTestId("tpl-card-Weekly-Review")).toHaveCount(0);
    await page.getByTestId("tpl-filter").fill("zzz");
    await expect(page.getByTestId("tpl-empty")).toBeVisible();
    // CMP-20 — the empty state carries the mark
    await expect(page.getByTestId("tpl-empty").locator('[data-testid="brand-mark"]')).toBeVisible();
    await page.getByTestId("tpl-clear").click();
    await expect(page.getByTestId("tpl-card-Weekly-Review")).toBeVisible();
    // keyboard path: focus a card and press Enter to create the document
    await page.getByTestId("tpl-card-Weekly-Review").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("tpl-view")).toHaveCount(0);
    await expect(page.locator(".doc-meta strong")).toHaveText("Weekly Review");
    if ((await page.locator('[data-testid^="block-"]').count()) < 3) throw new Error("template body empty");
  });

  // 24b. SCR-02 — the calendar view: today's card is highlighted and carries
  // the Events chip; the filter group hides/shows layers; Show Previous Days
  // extends the list; a composed task lands as a chip; a focused badge +
  // Enter opens the day note (the keyboard path) and closes the view.
  await step("calendar filters, composes tasks and opens day notes", async () => {
    const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const now = new Date();
    const todayIso = isoOf(now);
    const tomIso = isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    await page.getByTestId("calendar-btn").click();
    await expect(page.getByTestId("cal-view")).toBeVisible();
    const todayCard = page.getByTestId("cal-card-" + todayIso);
    await expect(todayCard).toHaveClass(/today/);
    await expect(todayCard.locator(".cal-badge-today")).toHaveText("Today");
    await expect(todayCard).toContainText("Team sync");
    // the Events filter hides synced events; turning it back on restores them
    await page.getByTestId("cal-filter-events").click();
    await expect(todayCard).not.toContainText("Team sync");
    await page.getByTestId("cal-filter-events").click();
    await expect(todayCard).toContainText("Team sync");
    // Show Previous Days extends the card list by a fortnight
    const before = await page.getByTestId("cal-cards").locator(".cal-card").count();
    await page.getByTestId("cal-previous").click();
    await expect(page.getByTestId("cal-cards").locator(".cal-card")).toHaveCount(before + 14);
    await page.getByTestId("cal-previous").click();
    // compose a task on tomorrow's card: it lands as a chip
    await page.getByTestId("cal-add-" + tomIso).click();
    await page.getByTestId("cal-addinput-" + tomIso).fill("Calendar probe task");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("cal-card-" + tomIso)).toContainText("Calendar probe task");
    // keyboard path: focus a badge and press Enter — opens the day note, closes
    await page.getByTestId("cal-badge-" + tomIso).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("cal-view")).toHaveCount(0);
    await expect(page.getByTestId("daily-head")).toBeVisible();
    // Hand off to the publish step: its assistant summarizes the OPEN
    // document, so leave a content-bearing doc open rather than the freshly
    // created (empty) day note.
    await page.getByTestId("doc-doc-demo-0001").click();
    await expect(page.locator(".doc-meta")).toBeVisible();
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

  // 26. The mini calendar and the date badge open the daily note.
  await step("calendar day opens the daily note", async () => {
    await page.locator(".cal-day.today").click();
    await expect(page.locator(".doc-meta .badge.doing")).toHaveText("daily note");
    await page.getByTestId("date-badge").click();
    await expect(page.locator(".doc-meta .badge.doing")).toHaveText("daily note");
    await expect(page.getByTestId("ann-count")).toBeVisible();
  });

  // 27. Collections: create, switch view modes, open a member.
  await step("collection view lists and opens documents", async () => {
    await page.getByTestId("collection-new").click();
    await page.getByTestId("col-local-col-1").click();
    await expect(page.getByTestId("collection-view")).toBeVisible();
    // CMP-06 — idea's view-tab "+": the add-view menu, driven by keyboard, and
    // it lands on the very same mode seam the view-tab buttons use.
    await page.getByTestId("colview-add").click();
    await expect(page.getByTestId("colview-add-menu")).toBeVisible();
    await page.getByTestId("colview-add-gallery").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("colview-add-menu")).toHaveCount(0);
    await expect(page.getByTestId("colmode-gallery")).toHaveClass("on");
    // idea drive: single click selects a card, double click opens it.
    await page.locator('[data-testid^="colcard-"]').first().dblclick();
    await expect(page.getByTestId("collection-view")).toHaveCount(0);
  });

  // 27a. CMP-06 — the collection row's own surface: glyph, doc-count badge,
  // expand caret, and the item context menu behind both entry points.
  await step("collection row menu opens, expands, copies, renames and removes", async () => {
    await page.keyboard.press("Escape"); // clear any surface a failed prior step left open
    const rows = page.locator(".sidebar .colrow");
    await expect(rows.first()).toBeVisible();
    const wrap = rows.first();
    await wrap.scrollIntoViewIfNeeded();
    const id = ((await wrap.locator("button").first().getAttribute("data-testid")) ?? "").slice(4);
    // The badge and the member list are the same derivation — assert they agree.
    const count = ((await wrap.getByTestId("col-count-" + id).innerText()) || "").trim();
    await wrap.getByTestId("col-" + id).click({ button: "right" });
    const menu = page.getByTestId("colrow-menu");
    await expect(menu).toBeVisible();
    await menu.getByTestId("colmenu-expand").click();
    const kids = page.getByTestId("col-kids-" + id);
    await expect(kids).toBeVisible();
    await expect(kids.locator('[data-testid^="col-kid-"]')).toHaveCount(Number(count));
    // Copy name rides the clipboard, and the menu closes behind it.
    await wrap.getByTestId("col-" + id).click({ button: "right" });
    await expect(menu).toBeVisible();
    await menu.getByTestId("colmenu-copy").click();
    await expect(menu).toHaveCount(0);
    // The hover ⋯ opens the SAME surface, and Escape closes it.
    await wrap.hover();
    await wrap.getByTestId("colmore-" + id).click();
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    // Rename and Remove act on the collection the section's "+" just seeded.
    await page.getByTestId("collection-new").click();
    const fresh = rows.last();
    await fresh.scrollIntoViewIfNeeded();
    const fid = ((await fresh.locator("button").first().getAttribute("data-testid")) ?? "").slice(4);
    await fresh.getByTestId("col-" + fid).click({ button: "right" });
    await expect(menu).toBeVisible();
    await menu.getByTestId("colmenu-rename").click();
    const input = page.getByTestId("col-rename-" + fid);
    await expect(input).toBeVisible();
    await input.fill("Journey Collection");
    await input.press("Enter");
    await expect(fresh.getByTestId("col-" + fid)).toContainText("Journey Collection");
    await fresh.getByTestId("col-" + fid).click({ button: "right" });
    await expect(menu).toBeVisible();
    await menu.getByTestId("colmenu-remove").click();
    await expect(page.getByTestId("col-" + fid)).toHaveCount(0);
  });

  // 27b. Collection search filters members by title (feature X-collection-search).
  // Document-agnostic: quick-open steps may have left any doc as the member.
  await step("collection search filters members", async () => {
    await page.getByTestId("col-local-col-1").click();
    await expect(page.getByTestId("collection-view")).toBeVisible();
    const rows = page.locator('[data-testid^="colrow-"]');
    await expect(rows.first()).toBeVisible();
    const search = page.getByTestId("col-search");
    const firstTitle = ((await rows.first().textContent()) ?? "").trim();
    await search.fill(firstTitle.slice(0, 3));
    await expect(rows.first()).toBeVisible(); // a member still matches its own prefix
    await search.fill("zzz-no-match");
    await expect(rows).toHaveCount(0);
    await expect(page.getByTestId("col-nomatch")).toBeVisible();
    await search.fill("");
    await expect(rows.first()).toBeVisible(); // clearing restores the list
    // leave the view the way step 27 does: a member open, collection view gone
    await rows.first().click();
    await expect(page.getByTestId("collection-view")).toHaveCount(0);
  });

  // SCR-03 — collection sort and group controls: the sort select reorders
  // rows deterministically (and composes with the filter); kanban columns
  // follow the group control — group=none is a single "All" column,
  // group=folder buckets members by their real folder.
  await step("collection sort and group controls", async () => {
    await page.getByTestId("col-local-col-1").click();
    await expect(page.getByTestId("collection-view")).toBeVisible();
    await expect(page.getByTestId("col-sort")).toBeVisible();
    await expect(page.getByTestId("col-group")).toBeVisible();
    const rows = page.locator('[data-testid^="colrow-"]');
    await expect(rows.first()).toBeVisible();
    const titles = async () => (await rows.allTextContents()).map((t) => t.trim());
    await page.getByTestId("col-sort").selectOption("title-asc");
    let t = await titles();
    const asc = t.every((x, i) => i === 0 || t[i - 1]!.localeCompare(x) <= 0);
    await page.getByTestId("col-sort").selectOption("title-desc");
    t = await titles();
    const desc = t.every((x, i) => i === 0 || t[i - 1]!.localeCompare(x) >= 0);
    if (!asc || !desc) throw new Error("sort controls did not reorder rows");
    await page.getByTestId("col-sort").selectOption("manual");
    await page.getByTestId("colmode-kanban").click();
    await expect(page.locator(".kanban-col")).toHaveCount(1);
    await expect(page.getByTestId("kanbanhead-All")).toBeVisible();
    const cardsNone = await page.locator('[data-testid^="kanban-"]').count();
    await page.getByTestId("col-group").selectOption("folder");
    await expect(page.locator(".kanban-col").first()).toBeVisible();
    const cardsFolder = await page.locator('[data-testid^="kanban-"]').count();
    if (cardsNone !== cardsFolder) throw new Error("grouping dropped members");
    await page.getByTestId("colmode-table").click();
    await rows.first().click();
    await expect(page.getByTestId("collection-view")).toHaveCount(0);
  });

  // SCR-22 — drive cards: masonry grid (CSS columns with staggered preview
  // heights), hover elevation + hover actions (Open · Move…), and
  // drag-to-insert — a card dropped onto a document row inserts a page
  // block titled after the card and opens the target.
  await step("drive cards masonry, hover actions and drag-to-insert", async () => {
    await page.getByTestId("col-local-col-1").click();
    await expect(page.getByTestId("collection-view")).toBeVisible();
    await page.getByTestId("colmode-gallery").click();
    const grid = page.locator('.collection-view .template-grid');
    const wrap = grid.locator(".card-wrap").first();
    await expect(wrap).toBeVisible();
    const cols = await grid.evaluate((el) => getComputedStyle(el).columnCount);
    if (cols === "auto" || Number(cols) < 2) throw new Error("gallery is not a masonry grid (" + cols + ")");
    const card = wrap.locator(".style-card");
    const cardId = (await card.getAttribute("data-testid"))!;
    const docId = cardId.slice("colcard-".length);
    const title = ((await wrap.locator(".card-title").textContent()) ?? "").trim();
    const clamp = await card.evaluate((el) => getComputedStyle(el).getPropertyValue("--clamp").trim());
    if (!["2", "3", "4", "5"].includes(clamp)) throw new Error("card preview clamp missing (" + clamp + ")");
    // Hover: actions are hidden until the card is hovered, then Open works.
    await expect(wrap.locator(".card-hovers")).toHaveCSS("opacity", "0");
    await wrap.hover();
    await expect(wrap.locator(".card-hovers")).toHaveCSS("opacity", "1");
    await wrap.getByTestId("card-open-" + docId).click();
    await expect(page.getByTestId("collection-view")).toHaveCount(0);
    // Move… popover lists collections and toggles closed without moving.
    await page.getByTestId("col-local-col-1").click();
    await page.getByTestId("colmode-gallery").click();
    const wrap2 = grid.locator(".card-wrap").first();
    await wrap2.getByTestId("card-move-" + docId).click();
    const pop = wrap2.getByTestId("card-movepop-" + docId);
    await expect(pop).toBeVisible();
    if ((await pop.locator("button").count()) < 1) throw new Error("move-to popover is empty");
    await wrap2.getByTestId("card-move-" + docId).click();
    await expect(pop).toHaveCount(0);
    // A second collection lets the move commit take the member out of col-1.
    await page.getByTestId("collection-new").click();
    await expect(page.getByTestId("col-local-col-2")).toBeVisible();
    await page.getByTestId("col-local-col-1").click();
    await page.getByTestId("colmode-gallery").click();
    const wrap3 = grid.locator(".card-wrap").first();
    await wrap3.getByTestId("card-move-" + docId).click();
    await wrap3.getByTestId("card-movepop-" + docId).locator("button").last().click();
    await expect(pop).toHaveCount(0);
    await expect(grid.locator(".card-wrap")).toHaveCount(0);
    // Drag-to-insert: dropping the col-2 card onto a document row inserts
    // a page block titled after the source and opens the target.
    await page.getByTestId("col-local-col-2").click();
    await page.getByTestId("colmode-gallery").click();
    await expect(grid.locator(".card-wrap").first()).toBeVisible();
    await page.dragAndDrop('[data-testid="' + cardId + '"]', '[data-testid="doc-doc-daily-0002"]');
    await expect(page.getByTestId("doc-doc-daily-0002")).toHaveClass(/on/);
    const lastRow = page.locator('[data-testid^="block-"]').last();
    await expect(lastRow.locator(".page")).toContainText(title);
  });

  // 27c. Info ▸ Actions ▸ Move to… reassigns the open document (feature S-info-panel).
  await step("info move-to reassigns a collection", async () => {
    await page.getByTestId("collection-new").click(); // col-2 forms around the open doc
    await page.getByTestId("panel-tab-info").click();
    await page.getByTestId("seg-actions").click();
    await page.getByTestId("act-move").click();
    await expect(page.getByTestId("move-to-local-col-2")).toBeVisible();
    await page.getByTestId("move-to-local-col-2").click();
    await expect(page.getByTestId("move-pop")).toHaveCount(0); // picking closes the popover
    await page.getByTestId("col-local-col-1").click(); // the doc left col-1…
    await expect(page.getByTestId("collection-view")).toBeVisible();
    await page.getByTestId("colmode-table").click(); // step 27 left the view in gallery mode
    await expect(page.locator('[data-testid^="colrow-"]')).toHaveCount(0);
    await page.getByTestId("col-local-col-2").click(); // …and lives in col-2
    const members = page.locator('[data-testid^="colrow-"]');
    await expect(members.first()).toBeVisible();
    await members.first().click();
    await expect(page.getByTestId("collection-view")).toHaveCount(0);
  });

  // 28. Sidebar search narrows the document lists.
  await step("sidebar search filters documents", async () => {
    await page.getByTestId("search-input").fill(taskDocWord);
    const rows = await page.locator('[data-testid^="doc-"]').count();
    if (rows !== 1) throw new Error("search left " + rows + " doc rows");
    await page.getByTestId("search-input").fill("");
    if ((await page.locator('[data-testid^="doc-"]').count()) < 5) throw new Error("search did not restore");
  });

  // 29. Wikilinks navigate; mermaid fences render as SVG diagrams.
  await step("wikilink navigates and diagram renders svg", async () => {
    const impArea = page.getByTestId("import-area");
    if (!(await impArea.isVisible())) await page.getByTestId("import-toggle").click();
    await page.getByTestId("import-area").fill(
      "# Links\n\nSee [[" + taskDocTitle + "]] below.\n\n```mermaid\ngraph TD\n  A[Start] --> B[Done]\n```\n",
    );
    await page.getByTestId("reimport-btn").click();
    await expect(page.getByTestId("mermaid-svg")).toBeVisible();
    await page.locator(".wikilink").first().click();
    await expect(page.locator(".doc-meta strong")).toContainText(taskDocWord);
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

  // CMP-20 — the brand mark is leon's identity in the workspace menu too: the
  // menu header carries the mark beside the vault name. The rows are .ws-menu
  // > button direct children, so the header must not displace them.
  await step("workspace menu carries the brand identity", async () => {
    await page.getByTestId("workspace-menu-btn").click();
    await expect(page.getByTestId("workspace-menu")).toBeVisible();
    const brand = page.locator(".ws-brand");
    await expect(brand.locator('[data-testid="brand-mark"]')).toBeVisible();
    await expect(brand.locator(".ws-brandname")).toHaveText("Notorious Intellect");
    // the rows still work beneath the header
    await expect(page.getByTestId("ws-daily")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("workspace-menu")).toHaveCount(0);
  });

  // CMP-13 — the document row menu: the hover ⋯ and a right-click open the same
  // surface, and every row acts on the row it came from. The steps above trash,
  // star and re-navigate, so no doc id is stable here — take the first visible
  // row and drive it from there.
  await step("row menu opens from hover and right-click and acts on its row", async () => {
    await page.keyboard.press("Escape"); // clear any surface a failed prior step left open
    const row = page
      .locator(".docrow:visible")
      .filter({ has: page.locator('[data-testid^="doc-"]') })
      .first();
    await row.scrollIntoViewIfNeeded();
    const title = ((await row.locator(".trunc").innerText()) || "").trim();
    if (title === "") throw new Error("the first document row has no title");
    const docId = (await row.locator('[data-testid^="doc-"]').first().getAttribute("data-testid")) ?? "";
    if (docId === "") throw new Error("the first document row has no testid");
    const rowAt = () => page.locator(".docrow").filter({ has: page.getByTestId(docId) }).first();

    // The ⋯ is hidden at rest and revealed by hovering the row — opacity only,
    // so nothing reflows when it appears.
    await expect(row.locator(".docrow-more")).toHaveCSS("opacity", "0");
    await row.hover();
    await expect(row.locator(".docrow-more")).toHaveCSS("opacity", "1");
    await row.locator(".docrow-more").click();
    const menu = page.getByTestId("docrow-menu");
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute("role", "menu");
    await expect(page.getByTestId("docrow-menu-head").locator(".trunc")).toHaveText(title);

    // Star flips the row glyph and the menu's own label together.
    const hadStar = await rowAt().locator(".docrow-star").count();
    await page.getByTestId("docrow-star").click();
    await expect(menu).toHaveCount(0); // a pick closes the menu
    await expect(rowAt().locator(".docrow-star")).toHaveCount(hadStar === 0 ? 1 : 0);

    // A right-click reopens it, now labelled for the opposite action.
    await page.getByTestId(docId).click({ button: "right" });
    await expect(menu).toBeVisible();
    await expect(page.getByTestId("docrow-star")).toHaveText(hadStar === 0 ? "Unstar" : "Star");

    // Copy As expands in place — an accordion, never a nested popover.
    await page.getByTestId("docrow-copyas").click();
    await expect(page.getByTestId("docrow-copyas-md")).toBeVisible();
    await page.getByTestId("docrow-copyas-md").click();
    await expect(menu).toHaveCount(0);

    // Duplicate adds a "(copy)" row beside the original…
    await page.getByTestId(docId).click({ button: "right" });
    await page.getByTestId("docrow-dup").click();
    const copy = page.locator(".docrow").filter({ hasText: title + " (copy)" });
    await expect(copy).toHaveCount(1);

    // …and Delete takes that copy away again, so the step leaves no residue for
    // the share step below (which is last and cold-starts the app).
    await copy.locator('[data-testid^="doc-"]').first().click({ button: "right" });
    await page.getByTestId("docrow-del").click();
    await expect(copy).toHaveCount(0);

    await page.getByTestId(docId).click({ button: "right" });
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  });

  // FEAT-56 — trash & recovery: a deleted document lands in the bin with its
  // retention countdown, and the keyboard puts it back. Driven from the first
  // visible row, as the step above does — no doc id is stable this late.
  await step("trash recovers a deleted document", async () => {
    await page.keyboard.press("Escape"); // clear any surface a failed prior step left open
    const row = page
      .locator(".docrow:visible")
      .filter({ has: page.locator('[data-testid^="doc-"]') })
      .first();
    await row.scrollIntoViewIfNeeded();
    const docId = (await row.locator('[data-testid^="doc-"]').first().getAttribute("data-testid")) ?? "";
    if (docId === "") throw new Error("the first document row has no testid");
    // The sidebar row's testid is "doc-" + the document id; the bin's rows key
    // off the bare id, so strip the prefix before building bin testids.
    const id = docId.startsWith("doc-") ? docId.slice(4) : docId;
    await row.click({ button: "right" });
    await expect(page.getByTestId("docrow-menu")).toBeVisible();
    await page.getByTestId("docrow-del").click();
    await expect(page.getByTestId(docId)).toHaveCount(0); // out of the sidebar
    // The bin holds it, counting down — and the keyboard restores it.
    await page.getByTestId("trash-btn").click();
    await expect(page.getByTestId("trash-view")).toBeVisible();
    await expect(page.getByTestId("trash-row-" + id)).toBeVisible();
    await expect(page.getByTestId("trash-when-" + id)).toHaveText("30 days left");
    await page.getByTestId("trash-restore-" + id).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("trash-row-" + id)).toHaveCount(0);
    // The bin outlives a reload, so the steps above that deleted a document
    // left one behind too. Put the rest back: the vault is whole again for the
    // criteria that run after the journey, and the empty state is asserted.
    let drained = 0;
    while (drained < 12) {
      const restorer = page.getByTestId(/^trash-restore-/).first();
      if ((await restorer.count()) === 0) break;
      await restorer.click();
      drained += 1;
    }
    await expect(page.getByTestId("trash-empty")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("trash-view")).toHaveCount(0);
    await expect(page.getByTestId(docId)).toHaveCount(1); // back in the vault
  });

  // FEAT-64 — the share sheet: the web share target receives a posted payload
  // on a cold start (?share=), lists it in the inbox, and inserts it into the
  // open doc. This is the LAST step: its navigation resets the app, and the
  // render-budget re-arm below re-measures on the restored page.
  await step("share sheet receives and inserts posted content", async () => {
    const shareUrl = new URL(base);
    shareUrl.searchParams.set("share", "https://craft.do/guide");
    await page.goto(shareUrl.toString());
    await page.waitForSelector('[data-testid="editor"]');
    await expect(page.getByTestId("share-sheet")).toBeVisible();
    // CMP-20 — the share surface carries the mark beside its title
    await expect(page.locator('.share-id [data-testid="brand-mark"]')).toBeVisible();
    await expect(page.locator(".share-row").first()).toContainText("https://craft.do/guide");
    const before = await page.locator('[data-testid="editor"] [data-testid^="block-"]').count();
    await page.locator(".share-insert").first().click();
    await expect
      .poll(async () => await page.locator('[data-testid="editor"] [data-testid^="block-"]').count(), { timeout: 10000 })
      .toBeGreaterThan(before);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("share-scrim")).toHaveCount(0);
  });

  // FEAT-41 — the delta sync surface. By this point the journey has already
  // mutated documents (edits, duplicates, deletes, the trash drain), so the
  // queue is genuinely non-empty: the step proves it accumulates from real
  // work and that one keyboard push clears it.
  await step("delta sync queues an edit and a keyboard push clears it", async () => {
    await page.keyboard.press("Escape"); // clear any surface a failed prior step left open
    await expect(page.getByTestId("sync-bar")).toBeVisible();
    await page.getByTestId("doc-doc-demo-0001").click();
    await expect(page.getByTestId("editor")).toBeVisible();
    const { blocks } = await snapshot(page);
    const idx = blocks.findIndex((b) => b.type === "text");
    await page.getByTestId("block-" + idx).click();
    await page.getByTestId("edit-area").fill("Sync journey edit ✓");
    await page.locator("header h1").click(); // blur → commit
    await expect(page.getByTestId("sync-label")).toHaveText("Queued");
    await expect(page.getByTestId("sync-count")).toBeVisible();
    // The badge is a real button: Tab-focus it and Enter pushes the queue.
    await page.getByTestId("sync-badge").focus();
    await expect(page.getByTestId("sync-badge")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("sync-label")).toHaveText("Synced");
    await expect(page.getByTestId("sync-empty")).toHaveText("Up to date");
    await expect(page.getByTestId("sync-count")).toHaveCount(0);
  });

  // FEAT-42 — block conflict resolution. The surface reconciles a document
  // against the VAULT snapshot, so the step needs a document that has a
  // remote counterpart; the leon-local seeds (doc-demo-0001 & co.) do not, and
  // reconciling one is correctly a no-op. Derive a vault doc at runtime rather
  // than hardcoding an id an earlier step's trash drain may have moved.
  await step("a two-sided block edit raises a conflict a decision settles", async () => {
    await page.keyboard.press("Escape"); // clear any surface a failed prior step left open
    await page.getByTestId("search-input").fill(""); // an earlier step may have filtered rows
    const target = await page.evaluate(() => {
      const docs = (window as unknown as { __leonDocs?: { id: string; blocks: { id: string; type: string }[] }[] }).__leonDocs;
      for (const d of docs ?? []) {
        if (!/^[0-9A-Fa-f]{8}-/.test(d.id)) continue; // skip the leon-local seeds
        const i = d.blocks.findIndex((b) => b.type === "text");
        if (i >= 0) return { docId: d.id, blockId: d.blocks[i]!.id, index: i };
      }
      return null;
    });
    if (target === null) throw new Error("no vault document with a text block");
    await page.getByTestId("doc-" + target.docId).click();
    await expect(page.getByTestId("editor")).toBeVisible();
    // Move the remote copy: rewrite the snapshot the resync fetches.
    await page.route("**/leon-live.json", async (route) => {
      const res = await route.fetch();
      const body = (await res.json()) as { docs?: { block?: { content?: { id?: string; markdown?: string }[] } }[] };
      for (const doc of body.docs ?? []) {
        for (const b of doc.block?.content ?? []) {
          if (b.id === target.blockId) b.markdown = "journey remote copy";
        }
      }
      await route.fulfill({ response: res, body: JSON.stringify(body) });
    });
    await page.getByTestId("block-" + target.index).click();
    await page.getByTestId("edit-area").fill("journey local copy");
    await page.locator("header h1").click(); // blur → commit
    await page.getByTestId("sync-badge").click(); // the badge is the reconcile trigger
    await expect(page.getByTestId("conflict-panel")).toBeVisible();
    await expect(page.getByTestId("conflict-row-" + target.blockId)).toBeVisible();
    await expect(page.getByTestId("conflict-mine-" + target.blockId)).toBeVisible();
    await expect(page.getByTestId("conflict-theirs-" + target.blockId)).toBeVisible();
    await page.getByTestId("conflict-mine-" + target.blockId).click();
    await expect(page.getByTestId("conflict-row-" + target.blockId)).toHaveCount(0);
    await expect(page.getByTestId("block-" + target.index)).toContainText("journey local");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("conflict-panel")).toHaveCount(0);
    await page.unroute("**/leon-live.json");
  });

  // FEAT-44 — document permissions. The panel belongs to a document, so the
  // step derives one at runtime (a text block gives the read-only check
  // something to click) rather than hardcoding an id an earlier step moved.
  await step("who may edit a document is a permission you grant and revoke", async () => {
    await page.keyboard.press("Escape"); // clear any surface a failed prior step left open
    await page.getByTestId("search-input").fill(""); // an earlier step may have filtered rows
    const target = await page.evaluate(() => {
      const docs = (window as unknown as { __leonDocs?: { id: string; blocks: { type: string }[] }[] }).__leonDocs;
      for (const d of docs ?? []) {
        const i = d.blocks.findIndex((b) => b.type === "text");
        if (i >= 0) return { docId: d.id, index: i };
      }
      return null;
    });
    if (target === null) throw new Error("no document with a text block");
    const row = page.locator(".docrow").filter({ has: page.getByTestId("doc-" + target.docId) }).first();
    await row.scrollIntoViewIfNeeded();
    // The ⋯ is a sibling of the row button inside the .docrow wrapper and is
    // hidden at rest by opacity only, so hover the wrapper first.
    await row.hover();
    await row.locator(".docrow-more").click();
    await page.getByTestId("docrow-perm").click();
    await expect(page.getByTestId("perm-panel")).toBeVisible();
    // A document nobody has been granted belongs to its owner, and nobody else
    // is in.
    await expect(page.getByTestId("perm-role-me")).toHaveValue("owner");
    await expect(page.getByTestId("perm-empty")).toBeVisible();
    await page.getByTestId("perm-add-name").fill("Journey");
    await page.getByTestId("perm-add").click();
    await expect(page.getByTestId("perm-row-Journey")).toBeVisible();
    // Drop your own grant: the document turns read-only and the edit
    // affordance stops opening at all.
    await page.getByTestId("perm-role-me").selectOption("viewer");
    await expect(page.getByTestId("perm-readonly")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("perm-panel")).toHaveCount(0);
    await page.getByTestId("block-" + target.index).click();
    await expect(page.getByTestId("edit-area")).toHaveCount(0);
    // A request, answered, hands the write back.
    await row.hover();
    await row.locator(".docrow-more").click();
    await page.getByTestId("docrow-perm").click();
    await expect(page.getByTestId("perm-panel")).toBeVisible();
    await page.getByTestId("perm-request").click();
    await expect(page.getByTestId("perm-waiting")).toBeVisible();
    await page.locator('[data-testid^="perm-grant-"]').first().click();
    await expect(page.getByTestId("perm-readonly")).toHaveCount(0);
    await expect(page.getByTestId("perm-role-me")).toHaveValue("editor");
    await page.getByTestId("perm-remove-Journey").click();
    await expect(page.getByTestId("perm-empty")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("perm-panel")).toHaveCount(0);
  });

  // 93. FEAT-45 — a dropped file is queued, uploaded and written as a file
  // block whose name, mime and size come off the file itself.
  await step("a dropped file is queued, uploaded and written as a file block", async () => {
    await page.keyboard.press("Escape");
    await page.getByTestId("search-input").fill("");
    // Derive the document at runtime: earlier steps reorder and re-import.
    const docId = await page.evaluate(() => {
      const w = window as unknown as { __leonDocs?: { id: string }[] };
      return w.__leonDocs?.[0]?.id ?? "";
    });
    await page.getByTestId("doc-" + docId).click();
    await expect(page.getByTestId("editor")).toBeVisible();
    // The empty state is the tray's absence.
    await expect(page.getByTestId("upload-tray")).toHaveCount(0);
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(["a".repeat(2048)], "journey-note.txt", { type: "text/plain" }));
      const main = document.querySelector('[data-testid="editor"]');
      if (main === null) throw new Error("no editor open");
      main.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
      main.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    const tray = page.getByTestId("upload-tray");
    await expect(tray).toContainText("journey-note.txt", { timeout: 20000 });
    await expect(tray).toContainText("2.0 KB", { timeout: 20000 });
    await expect(page.getByTestId("editor").locator(".file").first())
      .toContainText("journey-note.txt", { timeout: 20000 });
    await expect(page.getByTestId("editor").locator(".file").first())
      .toContainText("text/plain", { timeout: 20000 });
    await page.getByTestId("upload-clear").click();
    await expect(tray).toHaveCount(0);
  });

  await step("a comment places a collaborator's caret on the block it was written on", async () => {
    await page.keyboard.press("Escape");
    await page.getByTestId("search-input").fill("");
    const docId = await page.evaluate(() => {
      const w = window as unknown as { __leonDocs?: { id: string }[] };
      return Array.isArray(w.__leonDocs) && w.__leonDocs.length > 0 ? (w.__leonDocs[0]?.id ?? "") : "";
    });
    await page.getByTestId("doc-" + docId).click();
    await expect(page.getByTestId("editor")).toBeVisible();
    // The avatar stack is the shared space: it names everyone who can open the
    // document, and nobody is in it until they contribute.
    await page.getByTestId("avatars").click();
    await expect(page.getByTestId("pres-roster")).toBeVisible();
    await expect(page.getByTestId("pres-roster").locator(".pres-row").first()).toBeVisible();
    await expect(page.getByTestId("pres-roster").locator(".pres-state").first()).toHaveText("idle");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pres-roster")).toHaveCount(0);
    // A comment written on a block pins its author's caret to that block, and
    // the roster reports them as editing rather than idle.
    await page.getByTestId("block-0").click();
    await page.getByTestId("comment-input").fill("journey presence");
    await page.getByTestId("comment-add").click();
    await expect(page.getByTestId("pres-caret-tim")).toHaveCount(1);
    await expect(page.getByTestId("block-0").locator(".pres-caret")).toHaveCount(1);
    await page.getByTestId("avatars").click();
    await expect(page.getByTestId("pres-row-tim").locator(".pres-state")).toHaveText("editing");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("pres-roster")).toHaveCount(0);
  });

  // The restoration reload (step 20c) lands on a fresh page context and wipes
  // window.__leonRenderMs, so the final budget snapshot would read null.
  // Re-run the stress render on the restored page — the in-browser budget
  // must hold after restoration too — then read it.
  if ((await snapshot(page)).renderMs === null) {
    await page.getByTestId("stress-btn").click();
    await expect(page.getByTestId("render-ms")).toBeVisible();
  }
  const renderMs = (await snapshot(page)).renderMs;
  return { steps, renderMs, passed: steps.every((s) => s.ok) };
}