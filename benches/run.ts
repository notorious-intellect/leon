// benches/run.ts — performance budgets from docs/success-criteria.md §1.
//
// Node-side budgets measured here:
//   1. import fixture vault          < 100 ms
//   2. core parse+serialize          >= 200k blocks/s (combined pipeline)
// The in-browser budget (render 1 000 blocks < 250 ms) is measured by
// scripts/verify.ts via playwright and merged into the report there.
//
// Writes benches/report.json. Exits 1 if any measured budget is missed.

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import {
  importVault, parseMarkdown, serializeMarkdown,
  type Block, type BlockType,
} from "../packages/leon-core/src/index.ts";

const VAULT = "packages/leon-core/tests/fixtures/vault";
const N = 50_000;

// --- deterministic mixed-doc generator (LCG; no deps, seed fixed) ----------
let seed = 42;
const rnd = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)] as T;

const WORDS = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa", "leaf", "node", "leon", "block", "doc"];
const FLAT_TYPES: BlockType[] = ["text", "line", "code", "table", "collection", "math", "richUrl", "image", "file", "video", "audio", "drawing", "diagram", "diff", "embed", "whiteboard", "toc", "status", "progress", "unknown"];

function sentence(): string {
  const n = 3 + Math.floor(rnd() * 8);
  return Array.from({ length: n }, () => pick(WORDS)).join(" ");
}

function makeBlock(i: number): Block {
  const t = pick(FLAT_TYPES);
  const base = { id: "b" + i };
  const indent = rnd() < 0.2 ? { indentationLevel: 1 + Math.floor(rnd() * 5) } : {};
  switch (t) {
    case "text": return { ...base, type: "text", markdown: sentence(), ...indent };
    case "line": return { ...base, type: "line", lineStyle: pick(["regular", "strong", "light"] as const), ...indent };
    case "code": return { ...base, type: "code", language: pick(["ts", "py", "rs", ""] as const), rawCode: sentence() + "\n" + sentence(), ...indent };
    case "table": return { ...base, type: "table", markdown: "| a | b |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |", ...indent };
    case "collection": return { ...base, type: "collection", title: sentence(), items: [{ id: "ci" + i, title: sentence(), properties: { status: "todo" } }], ...indent };
    case "math": return { ...base, type: "math", latex: pick(["x^2", "\\int_0^1 f", "a + b = c"] as const), ...indent };
    case "richUrl": return { ...base, type: "richUrl", url: "https://example.com/" + i, title: sentence(), ...indent };
    case "image": return { ...base, type: "image", url: "https://x/" + i + ".png", altText: sentence(), ...indent };
    case "file": return { ...base, type: "file", fileName: "f" + i + ".pdf", url: "https://x/f" + i, mimeType: "application/pdf", fileSize: 1024 * i, ...indent };
    case "video": return { ...base, type: "video", url: "https://x/v" + i + ".mp4", ...indent };
    case "audio": return { ...base, type: "audio", url: "https://x/a" + i + ".mp3", title: sentence(), ...indent };
    case "drawing": return { ...base, type: "drawing", strokes: [{ points: [[20, 20], [120, 20], [120, 100], [20, 20]], shape: "rect" as const, pen: true }] };
    case "diagram": return { ...base, type: "diagram", mermaid: "graph TD;\n  A --> B", ...indent };
    case "diff": return { ...base, type: "diff", code: "+ added\n- removed\n  kept", language: "diff", ...indent };
    case "embed": return { ...base, type: "embed", url: "https://x/e" + i, title: sentence(), ...indent };
    case "whiteboard": return { ...base, type: "whiteboard", elements: [
      { id: "e1", kind: "note", x: 20, y: 20, w: 180, h: 80, text: sentence() },
      { id: "e2", kind: "connector", x: 0, y: 0, w: 0, h: 0, from: "e1", to: "e1" },
    ], ...indent };
    case "toc": return { ...base, type: "toc", maxLevel: 1 + Math.floor(rnd() * 4), ...indent };
    case "status": return { ...base, type: "status", status: pick(["todo", "doing", "done", "blocked"] as const), label: sentence(), ...indent };
    case "progress": return { ...base, type: "progress", value: Math.floor(rnd() * 101), ...indent };
    case "page": return { ...base, type: "page", title: sentence(), textStyle: pick(["page", "card"] as const), content: [{ id: "bc" + i, type: "text", markdown: sentence() }], ...indent };
    case "accordion": return { ...base, type: "accordion", title: sentence(), open: rnd() < 0.5, children: [{ id: "bc" + i, type: "text", markdown: sentence() }], ...indent };
    case "unknown": return { ...base, type: "unknown", raw: { type: "whiteboard", n: i }, ...indent };
  }
}

function makeBlocks(n: number): Block[] {
  return Array.from({ length: n }, (_, i) => makeBlock(i));
}

function commit(): string {
  try { return execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch { return "uncommitted"; } // fixed argv, no shell interpolation
}

// --- budget 1: fixture vault import ----------------------------------------
const vaultDocs = importVault(VAULT);
const t0 = performance.now();
importVault(VAULT); // measured run (JIT warm from the first)
const vaultMs = performance.now() - t0;

// --- budget 2: parse + serialize throughput --------------------------------
const blocks = makeBlocks(N);
// warm up
parseMarkdown(serializeMarkdown(makeBlocks(2_000)));
seed = 42; // keep the measured doc deterministic regardless of warm-up draws

const ts0 = performance.now();
const md = serializeMarkdown(blocks);
const ts1 = performance.now();
const parsed = parseMarkdown(md);
const ts2 = performance.now();

const serializeMs = ts1 - ts0;
const parseMs = ts2 - ts1;
const serializeBps = N / (serializeMs / 1000);
const parseBps = parsed.length / (parseMs / 1000);
const combinedBps = (N + parsed.length) / ((serializeMs + parseMs) / 1000);

const report = {
  generatedAt: new Date().toISOString(),
  commit: commit(),
  node: process.version,
  budgets: {
    vaultImport: {
      budgetMs: 100,
      actualMs: Number(vaultMs.toFixed(2)),
      docs: vaultDocs.length,
      verdict: vaultMs < 100 ? "PASS" : "FAIL",
    },
    parseSerialize: {
      budgetBlocksPerSec: 200_000,
      actualBlocksPerSec: Math.round(combinedBps),
      parseBlocksPerSec: Math.round(parseBps),
      serializeBlocksPerSec: Math.round(serializeBps),
      verdict: combinedBps >= 200_000 ? "PASS" : "FAIL",
    },
    browserRender: {
      budgetMs: 250,
      actualMs: null,
      verdict: "MEASURED_BY_VERIFY",
      note: "scripts/verify.ts drives the web app (playwright) and records the in-browser 1 000-block render time",
    },
  },
  details: {
    blocks: N,
    markdownChars: md.length,
    parsedBlocks: parsed.length,
    roundTripCountPreserved: parsed.length === N,
    parseMs: Number(parseMs.toFixed(2)),
    serializeMs: Number(serializeMs.toFixed(2)),
  },
};

writeFileSync(new URL("../benches/report.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");

const b = report.budgets;
console.log(`vault import:        ${b.vaultImport.actualMs} ms  (budget < ${b.vaultImport.budgetMs} ms)  ${b.vaultImport.verdict}`);
console.log(`parse+serialize:     ${b.parseSerialize.actualBlocksPerSec} blocks/s  (budget >= ${b.parseSerialize.budgetBlocksPerSec})  ${b.parseSerialize.verdict}`);
console.log(`  parse:             ${b.parseSerialize.parseBlocksPerSec} blocks/s  (${report.details.parseMs} ms / ${N} blocks)`);
console.log(`  serialize:         ${b.parseSerialize.serializeBlocksPerSec} blocks/s  (${report.details.serializeMs} ms)`);
console.log(`browser render:      ${b.browserRender.verdict} (budget < ${b.browserRender.budgetMs} ms — measured by verify)`);
console.log(`round-trip count:    ${report.details.parsedBlocks}/${N} preserved`);

const ok = b.vaultImport.verdict === "PASS" && b.parseSerialize.verdict === "PASS";
console.log(ok ? "\nBENCH PASS — report written to benches/report.json" : "\nBENCH FAIL — see benches/report.json");
process.exit(ok ? 0 : 1);