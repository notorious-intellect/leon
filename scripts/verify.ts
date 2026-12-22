// verify.ts — THE machine-checkable trigger (success-criteria: "Every
// criterion below is machine-checkable. scripts/verify.ts is the trigger").
// Runs, in order: typecheck, bun test, bench (refreshes benches/report.json),
// the leon-core LOC budget, then the playwright e2e journey + the feature
// block (success-criteria §5) against a live vite server
// (screenshots + trace into .evidence/). Emits the §3 verdict JSON to
// .evidence/verdict.json, the feature criteria to .evidence/features.json, merges
// browser numbers into the bench report, and exits non-zero on any FAIL.
// §4 BLOCKED items are recorded with reasons, never silently dropped.

import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { type Browser, type Page, chromium } from "playwright";
import { type JourneyResult, runJourney } from "../apps/leon-web/e2e/journey.ts";

const PORT = 5199;
const BASE = `http://localhost:${PORT}`;
const ROOT = new URL("../", import.meta.url).pathname;
const EVIDENCE = ROOT + ".evidence/";
const LIGHT_SIDEBAR = "rgb(244, 242, 240)";

interface Check {
  name: string;
  verdict: "PASS" | "FAIL";
  evidence: string[];
}

/** One feature criterion (success-criteria §5). */
interface FeatureCriterion {
  id: string;
  pass: boolean;
  detail: string;
}

async function waitForServer(url: string, timeoutMs = 30_000): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`dev server not up at ${url} after ${timeoutMs}ms`);
}

function sh(cmd: string, args: string[]): { ok: boolean; out: string } {
  try {
    const out = execFileSync(cmd, args, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, out };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    return { ok: false, out: `${err.stdout ?? ""}\n${err.stderr ?? ""}${err.message ?? ""}`.slice(0, 900) };
  }
}

const lastLines = (s: string, n = 3): string => s.trim().split("\n").slice(-n).join(" · ");

/**
 * The feature criteria against the live app (success-criteria §5). P2 rides journey step 12
 * and P4 the bun-test sweep; everything else is measured here.
 */
async function runFeatureCriteria(page: Page, base: string): Promise<FeatureCriterion[]> {
  const m: FeatureCriterion[] = [];
  const snap = JSON.parse(readFileSync(ROOT + "apps/leon-web/public/leon-live.json", "utf8")) as {
    docs: unknown[];
    folders: { id: string; name: string }[];
    folderDocs: Record<string, string[]>;
    tasks: unknown[];
  };
  await page.goto(base);
  await page.waitForSelector('nav [data-testid^="doc-"]');
  // The space group + tasks load from the committed snapshot (offline-
  // deterministic); wait for them before counting — same settle rule as the journey.
  await page.waitForSelector('details.folder > summary', { timeout: 20_000 });
  await page.waitForSelector('[data-testid^="task-"]', { timeout: 20_000 });

  // P1 — nav completeness: every vault + snapshot doc and task row, once each;
  // one collapsible group per real folder.
  const nav = await page.evaluate(() => ({
    docs: Array.from(document.querySelectorAll('nav [data-testid^="doc-"]')).length,
    tasks: Array.from(document.querySelectorAll('[data-testid^="task-"]')).length,
    folders: Array.from(document.querySelectorAll("details.folder > summary")).length,
  }));
  // The fixture vault always carries a synthesised today-daily-note row
  // (ensureDailyDoc), on top of the three fixture docs and the live docs.
  const expectedDocs = 4 + snap.docs.length;
  // Folder-less docs live in their own collapsible group in the app (daily
  // notes etc.), so the folder count is real folders + that group.
  const grouped = new Set(Object.values(snap.folderDocs ?? {}).flat());
  const ungrouped = (snap.docs as { id?: string }[]).filter((d) => !grouped.has(String(d.id))).length;
  const expectedFolders = snap.folders.length + (ungrouped > 0 ? 1 : 0);
  m.push({
    id: "P1",
    pass:
      nav.docs === expectedDocs &&
      nav.tasks === snap.tasks.length &&
      nav.folders === expectedFolders,
    detail: `docs ${nav.docs}/${expectedDocs}, tasks ${nav.tasks}/${snap.tasks.length}, folders ${nav.folders}/${expectedFolders}`,
  });

  // P3 — type coverage: open EVERY doc; no unknown-fallback nodes anywhere.
  const testids = await page.evaluate(() =>
    Array.from(document.querySelectorAll('nav [data-testid^="doc-"]')).map((b) =>
      b.getAttribute("data-testid"),
    ),
  );
  let unknown = 0;
  let rendered = 0;
  for (const tid of testids ?? []) {
    await page.click(`[data-testid="${tid}"]`);
    await page.waitForTimeout(120);
    const r = await page.evaluate(() => ({
      unknown: document.querySelectorAll("#editor .unknown").length,
      blocks: document.querySelectorAll("#editor > .col > div").length,
    }));
    unknown += r.unknown;
    rendered += r.blocks;
  }
  m.push({
    id: "P3",
    pass: unknown === 0 && rendered > 0,
    detail: `${rendered} blocks rendered across ${testids?.length ?? 0} docs, ${unknown} unknown-fallback`,
  });

  // P22 — code highlighting (CMP-05): census EVERY nav doc's figure.code —
  // each must be highlighted with token spans or an honest plain fallback
  // (empty code / unknown language). The lazy shiki engine settles per doc.
  let codeTotal = 0;
  let codeHl = 0;
  let codePlain = 0;
  let codeSpanless = 0;
  let codeDocs = 0;
  for (const tid of testids ?? []) {
    await page.click(`[data-testid="${tid}"]`);
    await page.waitForTimeout(120);
    if ((await page.locator("figure.code").count()) === 0) continue;
    codeDocs += 1;
    await page
      .waitForFunction(
        () =>
          Array.from(document.querySelectorAll("figure.code")).every(
            (f) => f.classList.contains("highlighted") || f.classList.contains("plain"),
          ),
        undefined,
        { timeout: 10_000 },
      )
      .catch(() => { /* unsettled figures fail the counts below honestly */ });
    const c = await page.evaluate(() => {
      const figs = Array.from(document.querySelectorAll("figure.code"));
      const hl = figs.filter((f) => f.classList.contains("highlighted"));
      const plain = figs.filter((f) => f.classList.contains("plain"));
      const spanless = hl.filter((f) => f.querySelectorAll("pre span").length === 0).length;
      return { total: figs.length, hl: hl.length, plain: plain.length, spanless };
    });
    codeTotal += c.total;
    codeHl += c.hl;
    codePlain += c.plain;
    codeSpanless += c.spanless;
  }
  m.push({
    id: "P22",
    pass: codeTotal > 0 && codeHl > 0 && codeHl + codePlain === codeTotal && codeSpanless === 0,
    detail: `${codeTotal} code blocks across ${codeDocs} docs — ${codeHl} highlighted, ${codePlain} plain fallback, ${codeSpanless} span-less`,
  });

  // P5 + P8 — styled docs honour the reference styling; the styled canvas is
  // full-bleed while the reading column stays inside it.
  await page.locator("nav button", { hasText: "GLBR" }).first().click();
  await page.waitForTimeout(150);
  // BEH-06: opening a doc springs #editor in (350 ms; data-nav="enter"
  // marks the flight) — let it land so P5/P7/P8 measure the settled
  // column instead of a flight frame.
  await page
    .waitForFunction(
      () => {
        const e = document.querySelector("#editor");
        return e !== null && !e.hasAttribute("data-nav");
      },
      undefined,
      { timeout: 2000 },
    )
    .catch(() => { /* a stuck flight fails P7's centre honestly */ });
  const styled = await page.evaluate(() => {
    const e = document.querySelector("#editor") as HTMLElement;
    const col = document.querySelector("#editor > .col") as HTMLElement;
    const cs = getComputedStyle(e);
    return {
      font: cs.fontFamily,
      bg: cs.backgroundImage,
      editorW: e.getBoundingClientRect().width,
      colW: col.getBoundingClientRect().width,
      styled: e.className.includes("styled"),
    };
  });
  m.push({
    id: "P5",
    pass: styled.styled && /mono/i.test(styled.font) && styled.bg !== "none",
    detail: `${styled.font.split(",")[0]?.trim()} · bg ${styled.bg.slice(0, 28)}…`,
  });
  m.push({
    id: "P8",
    pass: styled.styled && styled.editorW > styled.colW + 40,
    detail: `canvas ${Math.round(styled.editorW)}px vs column ${Math.round(styled.colW)}px`,
  });

  // P6 + P7 — sidebar form and centred reading column.
  const geo = await page.evaluate(() => {
    const s = document.querySelector(".sidebar") as HTMLElement;
    const main = document.querySelector(".main") as HTMLElement;
    const col = document.querySelector("#editor > .col") as HTMLElement;
    const sep = document.querySelector(".nav-sep") as HTMLElement;
    const sb = s.getBoundingClientRect();
    const mb = main.getBoundingClientRect();
    const cb = col.getBoundingClientRect();
    return {
      sidebarW: sb.width,
      sticky: getComputedStyle(s).position === "sticky",
      sepTransform: getComputedStyle(sep).textTransform,
      colW: cb.width,
      dCenter: Math.abs(cb.left + cb.width / 2 - (mb.left + mb.width / 2)),
    };
  });
  m.push({
    id: "P6",
    pass: geo.sidebarW >= 232 && geo.sidebarW <= 288 && geo.sticky && geo.sepTransform === "none",
    detail: `sidebar ${Math.round(geo.sidebarW)}px, sticky ${geo.sticky}, seps ${geo.sepTransform}`,
  });
  m.push({
    id: "P7",
    pass: geo.colW >= 600 && geo.colW <= 860 && geo.dCenter <= 2,
    detail: `column ${Math.round(geo.colW)}px, Δcentre ${geo.dCenter.toFixed(1)}px`,
  });

  // P9 — row affordances: the active row carries a distinct highlight.
  const afford = await page.evaluate(() => {
    const on = document.querySelector("nav button.on") as HTMLElement | null;
    const idle = document.querySelector("nav button:not(.on)") as HTMLElement | null;
    return {
      onBg: on ? getComputedStyle(on).backgroundColor : null,
      idleBg: idle ? getComputedStyle(idle).backgroundColor : null,
    };
  });
  m.push({
    id: "P9",
    pass: !!afford.onBg && afford.onBg !== "rgba(0, 0, 0, 0)" && afford.onBg !== afford.idleBg,
    detail: `active ${afford.onBg} vs idle ${afford.idleBg}`,
  });

  // P10 — dark mode flips the chrome palette.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(120);
  const darkBg = await page.evaluate(() =>
    getComputedStyle(document.querySelector(".sidebar") as HTMLElement).backgroundColor,
  );
  await page.emulateMedia({ colorScheme: "light" });
  m.push({ id: "P10", pass: darkBg !== LIGHT_SIDEBAR, detail: `sidebar bg in dark: ${darkBg}` });

  // P11 — daily note: Navigation ▸ Daily Note opens today's note, carrying
  // the blue "Today," heading, a formatted date and the daily badge (SCR-04).
  await page.locator('[data-testid="daily-note"]').click();
  await page.waitForTimeout(120);
  const daily = await page.evaluate(() => ({
    todayLabel: (document.querySelector(".daily-today") as HTMLElement | null)?.textContent ?? null,
    date: (document.querySelector(".daily-date") as HTMLElement | null)?.textContent ?? "",
    badge: !!document.querySelector(".doc-meta .badge"),
  }));
  m.push({
    id: "P11",
    pass: daily.todayLabel === "Today," && daily.date !== "" && daily.badge,
    detail: `daily note shows "${daily.todayLabel ?? ""} ${daily.date}" badge ${daily.badge}`,
  });

  // P12 — reminders section agrees with the snapshot's reminder count.
  const snapJ = JSON.parse(readFileSync(ROOT + "apps/leon-web/public/leon-live.json", "utf8")) as {
    reminders?: unknown[]; docs: { tags?: string[] }[];
  };
  const reminderRows = await page.locator('[data-testid^="reminder-"]').count();
  m.push({
    id: "P12",
    pass: reminderRows === (snapJ.reminders?.length ?? 0),
    detail: `${reminderRows} reminder rows vs ${snapJ.reminders?.length ?? 0} in snapshot`,
  });

  // P13 — tags: the group lists every distinct tag; clicking narrows the lists.
  const vaultTagFiles = ["document_doc-demo-0001.json", "document_doc-daily-0002.json", "document_doc-plain-0003.json"];
  const tagSet = new Set<string>();
  for (const f of vaultTagFiles) {
    const j = JSON.parse(readFileSync(ROOT + "packages/leon-core/tests/fixtures/vault/" + f, "utf8")) as { tags?: string[] };
    for (const t of j.tags ?? []) tagSet.add(t);
  }
  for (const d of snapJ.docs) for (const t of d.tags ?? []) tagSet.add(t);
  const tagRows = await page.locator('[data-testid^="tag-"]').count();
  const demoDocs = 1 + snapJ.docs.filter((d) => d.tags?.includes("demo")).length;
  await page.locator('[data-testid="tag-demo"]').click();
  await page.waitForTimeout(120);
  const filteredRows = await page.locator('nav [data-testid^="doc-"]').count();
  await page.locator('[data-testid="tag-demo"]').click();
  await page.waitForTimeout(120);
  const restoredRows = await page.locator('nav [data-testid^="doc-"]').count();
  m.push({
    id: "P13",
    pass: tagRows === tagSet.size && filteredRows === demoDocs && restoredRows > filteredRows,
    detail: `${tagRows}/${tagSet.size} tag rows; #demo filters to ${filteredRows}/${demoDocs}, restores ${restoredRows}`,
  });

  // P15 — desktop-ready boot: the production bundle renders from file://,
  // no dev server, no network (shell-agnostic per user decision).
  let builtOk = true;
  try {
    execFileSync("bun", ["x", "vite", "build", "--base=./"], {
      cwd: ROOT + "apps/leon-web", stdio: ["ignore", "pipe", "pipe"],
    });
  } catch { builtOk = false; }
  // file:// + type=module needs the same flag a desktop shell passes.
  const fileBr = await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const fileCtx = await fileBr.newContext();
  const filePage = await fileCtx.newPage();
  let fileBlocks = -1;
  try {
    await filePage.goto("file://" + ROOT + "apps/leon-web/dist/index.html");
    await filePage.waitForSelector('[data-testid="block-0"]', { timeout: 8000 });
    fileBlocks = await filePage.locator('[data-testid^="block-"]').count();
  } catch { /* build or boot failed */ }
  await fileBr.close();
  m.push({
    id: "P15",
    pass: builtOk && fileBlocks > 0,
    detail: builtOk && fileBlocks > 0 ? `file:// boot renders ${fileBlocks} blocks` : "file:// boot failed",
  });

  // P16 — doc-header form: big bold left-aligned title over a rule, and
  // the Info inspector (location reverse lookup) at desktop width.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(250);
  const hdr = await page.evaluate(() => {
    const t = document.querySelector(".doc-meta strong");
    const meta = document.querySelector(".doc-meta");
    const cs = t ? getComputedStyle(t) : null;
    const info = document.querySelector('[data-testid="info-panel"]');
    const loc = document.querySelector('[data-testid="info-location"]');
    return {
      size: cs ? parseFloat(cs.fontSize) : 0,
      weight: cs ? parseInt(cs.fontWeight, 10) : 0,
      rule: meta ? parseFloat(getComputedStyle(meta).borderBottomWidth) : 0,
      infoShown: info ? getComputedStyle(info).display !== "none" : false,
      loc: loc ? loc.textContent ?? "" : "",
    };
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  // The Info panel collapses and reopens (user decision: always visible + toggle).
  await page.locator('[data-testid="info-collapse"]').click();
  const collapsed = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="info-panel"]');
    return el ? getComputedStyle(el).display === "none" : true; // panel unmounted = collapsed
  });
  await page.locator('[data-testid="info-toggle"]').click();
  const reopened = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="info-panel"]');
    return el ? getComputedStyle(el).display !== "none" : false;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  m.push({
    id: "P16",
    pass: hdr.size >= 24 && hdr.weight >= 600 && hdr.rule >= 1 && hdr.infoShown && hdr.loc.includes("📁") && collapsed && reopened,
    detail: `title ${hdr.size}px/${hdr.weight}, rule ${hdr.rule}px, info ${hdr.infoShown}, loc ${hdr.loc.trim()}, collapse ${collapsed}, reopen ${reopened}`,
  });
  await page.setViewportSize({ width: 1280, height: 900 });

  // P17 — whiteboard block renders as a canvas: note/shape rects + connector lines.
  await page.click('[data-testid="doc-doc-demo-0001"]');
  const wb = await page.evaluate(() => ({
    svg: document.querySelectorAll("svg.wb").length,
    rects: document.querySelectorAll("svg.wb rect").length,
    lines: document.querySelectorAll("svg.wb line").length,
  }));
  m.push({
    id: "P17",
    pass: wb.svg >= 1 && wb.rects >= 2 && wb.lines >= 1,
    detail: `whiteboard ${wb.svg} canvas, ${wb.rects} elements, ${wb.lines} connector(s)`,
  });

  // P18 — editing behaviour: dragging a block row onto another reorders the doc.
  const txt = (sel: string) => page.evaluate(
    (s) => document.querySelector(s)?.textContent?.trim() ?? "",
    sel,
  );
  const b0before = await txt('[data-testid="block-0"]');
  const b1before = await txt('[data-testid="block-1"]');
  await page.dragAndDrop('[data-testid="block-0"]', '[data-testid="block-1"]');
  const b0after = await txt('[data-testid="block-0"]');
  m.push({
    id: "P18",
    pass: b0after === b1before && b0before !== b0after,
    detail: `drag reorder: block0 "${b0before.slice(0, 16)}…" → "${b0after.slice(0, 16)}…"`,
  });

  // P19 — desktop shell: the Tauri config points the shell at the built dist
  // and the native menu bar (CMP-49) carries all seven idea menus — File /
  // Edit / Format / View / Navigation / Window / Help — with the open/save/
  // export bridge ids intact. The cargo-check verdict is a marker written by
  // `bun run desktop-check` (cargo is slow; verify stays fast) — a missing
  // marker fails the criterion.
  const conf = readFileSync(ROOT + "apps/leon-desktop/src-tauri/tauri.conf.json", "utf8");
  const shell = readFileSync(ROOT + "apps/leon-desktop/src-tauri/src/main.rs", "utf8");
  const confOk = conf.includes('"frontendDist": "../../leon-web/dist"');
  const menuOk =
    ["open", "save", "export"].every((id) => shell.includes(`with_id("${id}"`)) &&
    ["File", "Edit", "Format", "View", "Navigation", "Window", "Help"].every((n) =>
      shell.includes(`SubmenuBuilder::new(app, "${n}")`));
  const cargoOk = existsSync(EVIDENCE + "cargo-check.ok");
  m.push({
    id: "P19",
    pass: confOk && menuOk && cargoOk,
    detail: `tauri conf→dist ${confOk}, menu bar ${menuOk}, cargo check marker ${cargoOk}`,
  });

  // P20 — tweet cards: an x.com status embed renders as a fxtwitter card
  // (author + text); offline the same block degrades to its plain link.
  let tweet: { card: boolean; text: string } = { card: false, text: "" };
  try {
    await page.waitForSelector('[data-testid="tweet-card"]', { timeout: 6000 });
    tweet = { card: true, text: await page.evaluate(() => document.querySelector('[data-testid="tweet-card"]')?.textContent ?? "") };
  } catch {
    tweet = { card: false, text: "" };
  }
  const fb = await page.evaluate(() => document.querySelector('a.embed[href*="jack/status/20"]') !== null);
  m.push({
    id: "P20",
    pass: (tweet.card && tweet.text.includes("@jack") && tweet.text.includes("twttr")) || (!tweet.card && fb),
    detail: tweet.card
      ? `tweet card: "${tweet.text.slice(0, 40).trim()}…"`
      : `fxtwitter unreachable → link fallback ${fb}`,
  });

  // P21 — document styles: the styled demo document renders the real theme
  // graphics — vendored backdrop image, washi separator as a CSS custom
  // property, and the resolved font stack (no AI replacements).
  const editorStyle = await page.evaluate(
    () => document.querySelector("#editor")?.getAttribute("style") ?? "",
  );
  const p21Backdrop = editorStyle.includes("/theme/backdrop");
  const p21Washi = editorStyle.includes("--leon-sep-image");
  const p21Font = editorStyle.includes("SF Pro Rounded");
  const p21Color = editorStyle.includes("rgb(42, 42, 42)") || editorStyle.includes("rgb(232, 232, 232)");
  m.push({
    id: "P21",
    pass: p21Backdrop && p21Washi && p21Font && p21Color,
    detail: `editor style → backdrop ${p21Backdrop}, washi ${p21Washi}, fonts ${p21Font}, colour ${p21Color}`,
  });

  return m;
}

async function main(): Promise<void> {
  mkdirSync(EVIDENCE, { recursive: true });
  const checks: Check[] = [];

  // Refresh the committed snapshot from the live space when the network allows,
  // so feature expectations (P1/P3) match what the app renders.
  // Offline: the existing snapshot stays and verify remains deterministic.
  sh("bun", ["scripts/leon-api.ts"]);

  // §1 goal 4 — types: tsc --noEmit over both projects, zero `any` in src/.
  const tc = sh("bun", ["run", "typecheck"]);
  checks.push({
    name: "typecheck (tsc --noEmit, core + web)",
    verdict: tc.ok ? "PASS" : "FAIL",
    evidence: [tc.ok ? "tsc clean" : lastLines(tc.out, 6)],
  });

  // §1 goals 3-4 + §2 #2/#4/#6 — tests: property corpus, compat, golden.
  // Also carries P4 (fragment-fidelity sweep over the live snapshot).
  const te = sh("bun", ["test"]);
  checks.push({
    name: "bun test (property + compat + golden + P4 sweep)",
    verdict: te.ok ? "PASS" : "FAIL",
    evidence: [lastLines(te.out, 2)],
  });

  // §1 goal 1 + §2 #5 — bench refreshes report.json with the node-side budgets.
  const be = sh("bun", ["run", "bench"]);
  checks.push({
    name: "bench: vault import < 100 ms, parse+serialize ≥ 200k blocks/s",
    verdict: be.ok ? "PASS" : "FAIL",
    evidence: [lastLines(be.out, 2)],
  });

  // §1 goal 2 — LOC budget: leon-core src ≤ 2 000 lines with full reference coverage.
  const srcDir = ROOT + "packages/leon-core/src/";
  const srcFiles = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));
  const loc = srcFiles.reduce((n, f) => n + readFileSync(srcDir + f, "utf8").split("\n").length, 0);
  checks.push({
    name: "LOC budget: leon-core src ≤ 2 000 lines",
    verdict: loc <= 2000 ? "PASS" : "FAIL",
    evidence: [`${loc} lines across ${srcFiles.length} files`],
  });

  // §2 #3 + §1 goal 1 — live journey with evidence (screenshots, trace).
  const webDir = ROOT + "apps/leon-web/";
  const vite = spawn("bun", ["x", "vite", "--port", String(PORT), "--strictPort"], {
    cwd: webDir,
    stdio: "inherit",
  });
  let browser: Browser | null = null;
  let result: JourneyResult | null = null;
  let renderMs: number | null = null;
  let feature: FeatureCriterion[] = [];
  try {
    await waitForServer(BASE);
    browser = await chromium.launch();
    const context = await browser.newContext();
    await context.tracing.start({ screenshots: true, snapshots: true });
    const page = await context.newPage();
    try {
      result = await runJourney(page, BASE, EVIDENCE);
      feature = await runFeatureCriteria(page, BASE);
    } finally {
      await context.tracing.stop({ path: EVIDENCE + "trace.zip" });
    }
    renderMs = result.renderMs;
  } finally {
    await browser?.close();
    vite.kill("SIGTERM");
  }

  for (const s of result?.steps ?? []) {
    console.log(`${s.ok ? "PASS" : "FAIL"}  ${s.name}${s.detail ? " — " + s.detail : ""}`);
  }
  checks.push({
    name: "editor journeys (playwright)",
    verdict: result !== null && result.passed ? "PASS" : "FAIL",
    evidence: result ? result.steps.filter((s) => s.ok).map((s) => s.name) : ["journey crashed"],
  });
  checks.push({
    name: "in-browser render 1 000 blocks < 250 ms",
    verdict: renderMs !== null && renderMs < 250 ? "PASS" : "FAIL",
    evidence: [renderMs === null ? "not measured" : `${renderMs.toFixed(1)} ms`],
  });

  for (const p of feature) console.log(`${p.pass ? "PASS" : "FAIL"}  feature ${p.id} — ${p.detail}`);
  checks.push({
    name: "feature criteria (nav · types · styling · form · dark)",
    verdict: feature.length > 0 && feature.every((p) => p.pass) ? "PASS" : "FAIL",
    evidence: feature.filter((p) => !p.pass).map((p) => `${p.id}: ${p.detail}`),
  });

  // §3 verdict — belongs to the tested commit; a new commit needs a fresh check.
  const commitRes = sh("git", ["rev-parse", "--short", "HEAD"]);
  const tested = commitRes.ok ? commitRes.out.trim() : "uncommitted";
  const verdict = {
    tested_commit: tested,
    checks,
    unverified_checks: [
      {
        name: "Reference REST API live calls",
        reason:
          "verified live 2026-12-17 out-of-band (Bearer auth; GET /documents, /blocks, /folders, /documents?folderId=, /tasks, /reminders → 200; scripts/leon-api.ts snapshots the space) — verify itself stays offline-first (snapshot fallback)",
      },
      {
        name: "X search via FxTwitter",
        reason:
          "api.fxtwitter.com verified live (no auth, GET /2/status/20 → 200); agent-side research surface — verify stays offline-first",
      },
    ],
  };
  await Bun.write(EVIDENCE + "verdict.json", JSON.stringify(verdict, null, 2) + "\n");
  await Bun.write(
    EVIDENCE + "features.json",
    JSON.stringify({ tested_commit: tested, generatedAt: new Date().toISOString(), metrics: feature }, null, 2) + "\n",
  );

  // Merge browser numbers into the bench report (node-side budgets are recorded there).
  const reportPath = ROOT + "benches/report.json";
  const reportFile = Bun.file(reportPath);
  const report = ((await reportFile.exists()) ? JSON.parse(await reportFile.text()) : {}) as Record<string, unknown>;
  report.browserRenderMs = renderMs;
  report.browserRenderBudgetMs = 250;
  report.journey = result?.steps ?? [];
  report.journeyPassed = result !== null && result.passed;
  await Bun.write(reportPath, JSON.stringify(report, null, 2) + "\n");

  for (const c of checks) console.log(`${c.verdict}  ${c.name}`);
  console.log(`\nverdict: ${EVIDENCE}verdict.json  feature: ${EVIDENCE}features.json  (tested_commit ${tested})`);
  const code = checks.every((c) => c.verdict === "PASS") ? 0 : 1;
  console.log(code === 0 ? "VERIFY PASS" : "VERIFY FAIL");
  process.exit(code);
}

await main();