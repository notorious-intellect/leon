// verify.ts — THE machine-checkable trigger (success-criteria: "Every
// criterion below is machine-checkable. scripts/verify.ts is the trigger").
// Runs, in order: typecheck, bun test, bench (refreshes benches/report.json),
// the leon-core LOC budget, then the playwright e2e journey against a live
// vite server (screenshots + trace into .evidence/). Emits the §3 verdict
// JSON to .evidence/verdict.json, merges browser numbers into the bench
// report, and exits non-zero on any FAIL. §4 BLOCKED items are recorded with
// reasons, never silently dropped.

import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { type Browser, chromium } from "playwright";
import { type JourneyResult, runJourney } from "../apps/leon-web/e2e/journey.ts";

const PORT = 5199;
const BASE = `http://localhost:${PORT}`;
const ROOT = new URL("../", import.meta.url).pathname;
const EVIDENCE = ROOT + ".evidence/";

interface Check {
  name: string;
  verdict: "PASS" | "FAIL";
  evidence: string[];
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

async function main(): Promise<void> {
  mkdirSync(EVIDENCE, { recursive: true });
  const checks: Check[] = [];

  // §1 goal 4 — types: tsc --noEmit over both projects, zero `any` in src/.
  const tc = sh("bun", ["run", "typecheck"]);
  checks.push({
    name: "typecheck (tsc --noEmit, core + web)",
    verdict: tc.ok ? "PASS" : "FAIL",
    evidence: [tc.ok ? "tsc clean" : lastLines(tc.out, 6)],
  });

  // §1 goals 3-4 + §2 #2/#4/#6 — tests: property corpus, idea compat, golden.
  const te = sh("bun", ["test"]);
  checks.push({
    name: "bun test (property + idea-compat + golden)",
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

  // §1 goal 2 — LOC budget: leon-core src ≤ 2 000 lines with full idea coverage.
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
  try {
    await waitForServer(BASE);
    browser = await chromium.launch();
    const context = await browser.newContext();
    await context.tracing.start({ screenshots: true, snapshots: true });
    const page = await context.newPage();
    try {
      result = await runJourney(page, BASE, EVIDENCE);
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

  // §3 verdict — belongs to the tested commit; a new commit needs a fresh check.
  const commitRes = sh("git", ["rev-parse", "--short", "HEAD"]);
  const verdict = {
    tested_commit: commitRes.ok ? commitRes.out.trim() : "uncommitted",
    checks,
    unverified_checks: [
      { name: "Live Realm read", reason: "realm LOCATED (…/com.lukilabs.lukiapp/LukiMain_<spaceId>_<uuid>.realm, 4,718,592 B, mtime 2026-12-17 11:50 — the on-device sync wrote it) but the shell can stat and not open it (EPERM on the container's Data/Library subtree), so REST + snapshot remain the import path" },
      { name: "idea REST API live calls", reason: "verified live 2026-12-17 out-of-band (Bearer auth; GET /documents + /blocks → 200; scripts/leon-api.ts snapshots the space) — listed here because verify itself stays offline-first (snapshot fallback)" },
      { name: "X search via FxTwitter", reason: "api.fxtwitter.com verified live (no auth, GET /2/status/20 → 200); agent-side research surface — verify stays offline-first" },
    ],
  };
  await Bun.write(EVIDENCE + "verdict.json", JSON.stringify(verdict, null, 2) + "\n");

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
  console.log(`\nverdict: ${EVIDENCE}verdict.json  (tested_commit ${verdict.tested_commit})`);
  const code = checks.every((c) => c.verdict === "PASS") ? 0 : 1;
  console.log(code === 0 ? "VERIFY PASS" : "VERIFY FAIL");
  process.exit(code);
}

await main();