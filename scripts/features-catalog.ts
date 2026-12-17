#!/usr/bin/env bun
/**
 * Feature tracking directory generator (docs/success-criteria.md companion).
 *
 * Reads .features/catalog.json (the hand-maintained Craft→leon inventory),
 * cross-references it against the real test journeys (apps/leon-web/e2e/
 * journey.ts step names) and the verify criteria (.evidence/features.json),
 * and writes:
 *   .features/CHECKLIST.md — per-kind checklist of every screen/component/feature
 *   .features/MAP.md       — value-ranked map: value → leon location → coverage
 *
 * Machine rules (exit 1 on violation):
 *   R1  every entry with status "done" has ≥1 coverage (journey step or verify id)
 *   R2  every journey name in the catalog exists verbatim in journey.ts
 *   R3  every verify id exists in .evidence/features.json (when present)
 *   R4  value ≥ 4 entries flagged in the map when journey-uncovered (verify-only)
 *
 * Usage: bun run features-catalog   (from repo root)
 */
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const catalog = JSON.parse(readFileSync(join(ROOT, ".features/catalog.json"), "utf8"));

// R2 source of truth: the real journey step names.
const journeySrc = readFileSync(join(ROOT, "apps/leon-web/e2e/journey.ts"), "utf8");
const journeyNames = new Set<string>();
for (const m of journeySrc.matchAll(/await step\("((?:[^"\\]|\\.)*)"/g)) journeyNames.add(m[1]!);

// R3 source of truth: verify criterion ids from the last feature run.
const verifyIds = new Set<string>();
if (existsSync(join(ROOT, ".evidence/features.json"))) {
  try {
    const doc = JSON.parse(readFileSync(join(ROOT, ".evidence/features.json"), "utf8"));
    const metrics = Array.isArray(doc) ? doc : (doc.metrics ?? []);
    for (const m of metrics) {
      if (m && typeof m.id === "string") verifyIds.add(m.id);
    }
  } catch { /* stale evidence is fine; R3 only checks present ids */ }
}

interface Entry { id: string; kind: string; name: string; value: number; status: string; sources: string[]; leon: string | null; journey: string[]; verify: string[]; }
const entries = (catalog.entries as Entry[]).map((e) => ({ ...e, journey: e.journey ?? [], verify: e.verify ?? [] }));
const errors: string[] = [];
const journeyGaps: Entry[] = [];

for (const e of entries) {
  for (const j of e.journey ?? []) if (!journeyNames.has(j)) errors.push(`R2 ${e.id}: journey step not found: "${j}"`);
  for (const v of e.verify ?? []) if (verifyIds.size > 0 && !verifyIds.has(v)) errors.push(`R3 ${e.id}: verify id not found: ${v}`);
  const cov = (e.journey?.length ?? 0) + (e.verify?.length ?? 0);
  if (e.status === "done" && cov === 0) errors.push(`R1 ${e.id}: done but no journey/verify coverage`);
  if ((e.journey?.length ?? 0) === 0 && e.value >= 4 && e.status !== "missing") journeyGaps.push(e);
}

const chip = (e: Entry) =>
  [...(e.journey ?? []).map((j) => `journey:${j}`), ...(e.verify ?? []).map((v) => `verify:${v}`)].join(" · ") || "—";

// ---- CHECKLIST.md -------------------------------------------------------
const kinds: Array<[string, string]> = [["screen", "Screens"], ["component", "Screen components"], ["feature", "Features"]];
let cl = `# Feature checklist — Craft → leon\n\n Generated ${catalog.generated} · ${entries.length} entries · sources: ${Object.values(catalog.sources).join(" | ")}\n\n`;
cl += `Rules: done ⇒ ≥1 coverage; journey steps parsed live from apps/leon-web/e2e/journey.ts.\n`;
for (const [kind, title] of kinds) {
  const rows = entries.filter((e) => e.kind === kind).sort((a, b) => b.value - a.value);
  cl += `\n## ${title} (${rows.length})\n\n`;
  for (const e of rows) {
    const box = e.status === "done" ? "x" : e.status === "partial" ? "~" : " ";
    cl += `- [${box}] **${e.id}** ${e.name} — value ${e.value} · ${e.status} · leon: \`${e.leon ?? "—"}\` · coverage: ${chip(e)}\n`;
  }
}

// ---- MAP.md --------------------------------------------------------------
let map = `# Feature map — value → leon → test coverage\n\n Generated ${catalog.generated}\n\n`;
for (let v = 5; v >= 1; v--) {
  const rows = entries.filter((e) => e.value === v).sort((a, b) => (a.kind + a.id).localeCompare(b.kind + b.id));
  if (!rows.length) continue;
  map += `\n## Value ${v} (${rows.length})\n\n| id | kind | name | status | leon | coverage |\n|---|---|---|---|---|---|\n`;
  for (const e of rows) map += `| ${e.id} | ${e.kind} | ${e.name} | ${e.status} | \`${e.leon ?? "—"}\` | ${chip(e)} |\n`;
}
const missing = entries.filter((e) => e.status === "missing").sort((a, b) => b.value - a.value);
const partial = entries.filter((e) => e.status === "partial").sort((a, b) => b.value - a.value);
map += `\n## Gaps\n\n### Missing (${missing.length})\n\n`;
for (const e of missing) map += `- **${e.id}** ${e.name} (value ${e.value}) — sources: ${e.sources.join(", ")}\n`;
map += `\n### Partial (${partial.length})\n\n`;
for (const e of partial) map += `- **${e.id}** ${e.name} (value ${e.value}) — leon: \`${e.leon ?? "—"}\`\n`;
if (journeyGaps.length) {
  map += `\n### Verify-only coverage for value≥4 (R4 informational)\n\n`;
  for (const e of journeyGaps) map += `- **${e.id}** ${e.name} — covered by ${chip(e)} only\n`;
}

writeFileSync(join(ROOT, ".features/CHECKLIST.md"), cl);
writeFileSync(join(ROOT, ".features/MAP.md"), map);

const done = entries.filter((e) => e.status === "done").length;
const part = entries.filter((e) => e.status === "partial").length;
console.log(`features-catalog: ${entries.length} entries — done ${done}, partial ${part}, missing ${entries.length - done - part}`);
console.log(`journeys parsed: ${journeyNames.size} · verify ids seen: ${verifyIds.size}`);
for (const err of errors) console.log(err);
if (errors.length) process.exit(1);
console.log("PARITY-CATALOG-OK");