#!/usr/bin/env bun
/**
 * Feature tracking directory generator (docs/success-criteria.md companion).
 *
 * Reads .features/catalog.json (the hand-maintained Craft→leon inventory),
 * cross-references it against the real test journeys (apps/leon-web/e2e/
 * journey.ts step names), the verify criteria (.evidence/features.json) and the
 * per-entry review verdicts (review.{function,design,appearance,connections,
 * location,item}), and writes:
 *   .features/CHECKLIST.md    — per-kind checklist; every item carries its five
 *                             review verdicts as nested subtasks + gap notes
 *   .features/MAP.md          — value-ranked map: value → leon location → coverage
 *   .features/ITEMS.md        — per-item docs: name, five-field entry with
 *                             verdict glyphs, connections, relative location,
 *                             and the optional 6th `motion` review field
 *   .features/review-notes.md — review digest: census, broken connections, gaps,
 *                             motion census
 *
 * Machine rules (exit 1 on violation):
 *   R1  every entry with status "done" has ≥1 coverage (journey step or verify id)
 *   R2  every journey name in the catalog exists verbatim in journey.ts
 *   R3  every verify id exists in .evidence/features.json (when present)
 *   R4  value ≥ 4 entries flagged in the map when journey-uncovered (verify-only)
 *   R5  every entry carries a complete review object: six booleans
 *       (function/design/appearance/connections/location/item); notes keys ⊆ the five fields
 *   R6  review.item = AND(function, design, appearance, location) and status is
 *       derived: missing ⇔ no own field true; done ⇔ item ∧ connections; else partial
 *   R7  review.connections ⇔ every connected entry is non-missing;
 *       every connections[] id resolves to a catalog entry
 *   R8  every `motion` field (6th entry field — mandatory since v4; all entries carry it) starts with a verdict
 *       token (feature/gap/absent/n/a) — descriptive review evidence, never derived
 *   R9  every entry carries `tier` ∈ required|optional|platform-na (v5 tier
 *       wave); required-missing entries carry a dated `deferral` annotation
 *       (deferred surfaces read as decisions); optional-missing entries stay
 *       unflagged; platform-na entries are excluded from required debt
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

interface Review {
  function: boolean; design: boolean; appearance: boolean;
  connections: boolean; location: boolean; item: boolean;
  notes?: Record<string, string>;
}
interface Entry {
  id: string; code?: string; kind: string; name: string; value: number; status: string;
  tier?: string; deferral?: string;
  sources: string[]; leon: string | null; journey: string[]; verify: string[];
  function?: string; design?: string; appearance?: string; connections: string[]; location?: string;
  motion?: string;
  review?: Review;
}
const OWN = ["function", "design", "appearance", "location"] as const;
const FIVE = ["function", "design", "appearance", "connections", "location"] as const;
const ALL6 = [...FIVE, "item"] as const;
const TIERS: readonly string[] = ["required", "optional", "platform-na"];
const tierSections: Array<[string, string]> = [["required", "Required"], ["optional", "Optional"], ["platform-na", "Platform n/a"]];
const entries = (catalog.entries as Entry[]).map((e) => ({
  ...e, journey: e.journey ?? [], verify: e.verify ?? [], connections: e.connections ?? [],
}));
const byId = new Map(entries.map((e) => [e.id, e]));
const errors: string[] = [];
const journeyGaps: Entry[] = [];

const derivedStatus = (e: Entry): string => {
  const r = e.review!;
  if (!OWN.some((f) => r[f])) return "missing";
  return r.item && r.connections ? "done" : "partial";
};

for (const e of entries) {
  for (const j of e.journey ?? []) if (!journeyNames.has(j)) errors.push(`R2 ${e.id}: journey step not found: "${j}"`);
  for (const v of e.verify ?? []) if (verifyIds.size > 0 && !verifyIds.has(v)) errors.push(`R3 ${e.id}: verify id not found: ${v}`);
  const cov = (e.journey?.length ?? 0) + (e.verify?.length ?? 0);
  if (e.status === "done" && cov === 0) errors.push(`R1 ${e.id}: done but no journey/verify coverage`);
  if ((e.journey?.length ?? 0) === 0 && e.value >= 4 && e.status !== "missing") journeyGaps.push(e);

  const r = e.review;
  if (!r) { errors.push(`R5 ${e.id}: no review object`); continue; }
  for (const f of ALL6) if (typeof r[f] !== "boolean") errors.push(`R5 ${e.id}: review.${f} missing or not a boolean`);
  for (const k of Object.keys(r.notes ?? {})) {
    if (!(FIVE as readonly string[]).includes(k)) errors.push(`R5 ${e.id}: review.notes key "${k}" outside the five fields`);
  }
  if (r.item !== OWN.every((f) => r[f])) errors.push(`R6 ${e.id}: review.item ≠ AND(function, design, appearance, location)`);
  const ds = derivedStatus(e);
  if (e.status !== ds) errors.push(`R6 ${e.id}: status "${e.status}" ≠ derived "${ds}"`);
  const unresolved = e.connections.filter((c) => !byId.has(c));
  if (unresolved.length) errors.push(`R7 ${e.id}: unresolved connections: ${unresolved.join(", ")}`);
  else {
    const cd = e.connections.every((c) => byId.get(c)!.status !== "missing");
    if (r.connections !== cd) errors.push(`R7 ${e.id}: review.connections ${r.connections} ≠ derived ${cd} (neighbour missing)`);
  }
  if (e.motion !== undefined && !/^(feature|gap|absent|n\/a) — /.test(e.motion)) {
    errors.push(`R8 ${e.id}: motion field lacks a verdict token (feature/gap/absent/n/a)`);
  }
  // R9 — tier dimension (v5 wave): required | optional | platform-na on every
  // entry; required-missing must carry a dated deferral annotation so the
  // whiteboard-cluster debt reads as a decision, not an oversight.
  if (!TIERS.includes(e.tier ?? "")) errors.push(`R9 ${e.id}: tier "${e.tier ?? "∅"}" not in required|optional|platform-na`);
  if (e.tier === "required" && e.status === "missing" && !/^\d{4}-\d{2}-\d{2}/.test(e.deferral ?? "")) {
    errors.push(`R9 ${e.id}: required-missing lacks a dated deferral annotation`);
  }
}

const chip = (e: Entry) =>
  [...(e.journey ?? []).map((j) => `journey:${j}`), ...(e.verify ?? []).map((v) => `verify:${v}`)].join(" · ") || "—";
const codeOf = (e: Entry) => e.code ?? e.id;

// ---- CHECKLIST.md -------------------------------------------------------
const kinds: Array<[string, string]> = [["screen", "Screens"], ["component", "Screen components"], ["feature", "Features"], ["behavior", "Behaviors"]];
let cl = `# Feature checklist — Craft → leon\n\n Generated ${catalog.generated} · ${entries.length} entries · sources: ${Object.values(catalog.sources).join(" | ")}\n\n`;
const tierCount = (t: string) => entries.filter((e) => (e.tier ?? "required") === t).length;
cl += `Tiers (R9): required ${tierCount("required")} · optional ${tierCount("optional")} · platform n/a ${tierCount("platform-na")} — sections are tier-major, kind-minor.\n`;
cl += `Rules: done ⇒ ≥1 coverage; journey steps parsed live from apps/leon-web/e2e/journey.ts.\n`;
cl += `Review: each item carries five verdict subtasks (function / design / appearance / connections / location) judged against live leon; an unmet field may carry a gap note (R5–R7).\n`;
for (const [tier, tlabel] of tierSections) {
  const tierRows = entries.filter((e) => (e.tier ?? "required") === tier);
  cl += `\n## ${tlabel} (${tierRows.length})\n`;
  for (const [kind, title] of kinds) {
    const rows = tierRows.filter((e) => e.kind === kind).sort((a, b) => b.value - a.value);
    if (!rows.length) continue;
    cl += `\n### ${title} (${rows.length})\n\n`;
    for (const e of rows) {
      const box = e.status === "done" ? "x" : e.status === "partial" ? "~" : " ";
      cl += `- [${box}] **${codeOf(e)}** \`${e.id}\` ${e.name} — value ${e.value} · ${e.status} · leon: \`${e.leon ?? "—"}\` · coverage: ${chip(e)}\n`;
      if (e.deferral) cl += `  - deferral: ${e.deferral}\n`;
      const r = e.review;
      if (r) {
        for (const f of FIVE) {
          const ok = r[f];
          const note = ok ? undefined : r.notes?.[f];
          cl += `  - [${ok ? "x" : " "}] ${f}${note ? ` — ${note}` : ""}\n`;
        }
      }
    }
  }
}

// ---- MAP.md --------------------------------------------------------------
let map = `# Feature map — value → leon → test coverage\n\n Generated ${catalog.generated}\n\n`;
map += `Tiers (R9): required ${tierCount("required")} · optional ${tierCount("optional")} · platform n/a ${tierCount("platform-na")}. Required debt = required-missing entries, each carrying a dated deferral annotation.\n`;
for (let v = 5; v >= 1; v--) {
  const rows = entries.filter((e) => e.value === v).sort((a, b) => (a.kind + a.id).localeCompare(b.kind + b.id));
  if (!rows.length) continue;
  map += `\n## Value ${v} (${rows.length})\n\n| code | id | kind | name | status | tier | leon | coverage |\n|---|---|---|---|---|---|---|---|\n`;
  for (const e of rows) map += `| ${codeOf(e)} | ${e.id} | ${e.kind} | ${e.name} | ${e.status} | ${e.tier ?? "required"} | \`${e.leon ?? "—"}\` | ${chip(e)} |\n`;
}
const missing = entries.filter((e) => e.status === "missing").sort((a, b) => b.value - a.value);
const partial = entries.filter((e) => e.status === "partial").sort((a, b) => b.value - a.value);
map += `\n## Gaps\n`;
for (const [tier, tlabel] of tierSections) {
  const rows = missing.filter((e) => (e.tier ?? "required") === tier);
  if (!rows.length) continue;
  map += `\n### Missing — ${tlabel} (${rows.length})\n\n`;
  for (const e of rows) {
    map += `- **${codeOf(e)}** ${e.name} (value ${e.value}) — sources: ${e.sources.join(", ")}${e.deferral ? ` — deferred: ${e.deferral}` : ""}\n`;
  }
}
map += `\n### Partial (${partial.length})\n\n`;
for (const e of partial) map += `- **${codeOf(e)}** ${e.name} (value ${e.value}) — leon: \`${e.leon ?? "—"}\`${e.tier && e.tier !== "required" ? ` — tier: ${e.tier}` : ""}\n`;
const broken = entries.filter((e) => e.review && !e.review.connections).sort((a, b) => b.value - a.value);
map += `\n### Broken connections (R7) — ${broken.length}\n\n`;
for (const e of broken) {
  const missN = e.connections.filter((c) => byId.get(c)!.status === "missing");
  map += `- **${codeOf(e)}** ${e.name} (value ${e.value}) — connects to missing: ${missN.join(", ") || "—"}\n`;
}
if (journeyGaps.length) {
  map += `\n### Verify-only coverage for value≥4 (R4 informational)\n\n`;
  for (const e of journeyGaps) map += `- **${e.code ?? e.id}** ${e.name} — covered by ${chip(e)} only\n`;
}

// ---- ITEMS.md (catalog v2 per-item docs, verdict-aware) -------------------
const itemKinds: Array<[string, string]> = [["screen", "Screens"], ["component", "Components"], ["feature", "Features"], ["behavior", "Behaviors"]];
let items = `# Feature item docs — Craft → leon\n\n Generated ${catalog.generated} · ${entries.length} items · each documented with function, design, appearance, connections, and relative location — plus the per-field leon review verdict (✓/✗), gap notes, and the optional motion review field.\n`;
for (const [kind, title] of itemKinds) {
  const rows = entries.filter((e) => e.kind === kind).sort((a, b) => codeOf(a).localeCompare(codeOf(b)));
  if (!rows.length) continue;
  items += `\n## ${title} (${rows.length})\n`;
  for (const e of rows) {
    items += `\n### ${codeOf(e)} · \`${e.id}\` — ${e.name} · ${e.tier ?? "required"}\n\n`;
    if (e.deferral) items += `- **Deferral:** ${e.deferral}\n`;
    const r = e.review;
    const v = (f: (typeof FIVE)[number]) => (r ? (r[f] ? "✓" : "✗") : "?");
    const gap = (f: (typeof FIVE)[number]) => {
      const nt = r?.notes?.[f];
      return !r?.[f] && nt ? ` · gap: ${nt}` : "";
    };
    const missN = e.connections.filter((c) => byId.get(c)?.status === "missing");
    items += `- **Function:** ${v("function")} ${e.function ?? "—"}${gap("function")}\n`;
    items += `- **Design:** ${v("design")} ${e.design ?? "—"}${gap("design")}\n`;
    items += `- **Appearance:** ${v("appearance")} ${e.appearance ?? "—"}${gap("appearance")}\n`;
    items += `- **Connections:** ${v("connections")} ${e.connections.join(", ") || "—"}${missN.length ? ` · unmet: points at missing ${missN.join(", ")}` : ""}${gap("connections")}\n`;
    items += `- **Location:** ${v("location")} ${e.location ?? "—"}${gap("location")}\n`;
    if (e.motion) items += `- **Motion:** ${e.motion}\n`;
    if (r) {
      const met = FIVE.filter((f) => r[f]).length;
      const unmet = FIVE.filter((f) => !r[f]);
      items += `- **Item:** ${r.item ? "✓" : "✗"} — ${met}/5 subtasks met${unmet.length ? ` (unmet: ${unmet.join(", ")})` : ""}\n`;
    }
  }
}

// ---- review-notes.md (review digest) --------------------------------------
const cnt = (s: string) => entries.filter((e) => e.status === s).length;
let rn = `# Feature review notes — Craft → leon\n\n Generated ${catalog.generated} · ${entries.length} entries · census: ${cnt("done")} done · ${cnt("partial")} partial · ${cnt("missing")} missing\n\n`;
rn += `Method: each entry field carries a verdict (review.{function,design,appearance,connections,location}) judged against live leon — component reads and UI probes, not status reuse. review.item = AND(function, design, appearance, location); review.connections ⇔ every connected entry non-missing; status derives from the verdicts (R6/R7). Gap notes attach to unmet fields only. R9: tier ∈ required|optional|platform-na; required-missing carries a dated deferral annotation; optional-missing stays unflagged; platform n/a is excluded from required debt.\n`;
rn += `\n## Census by kind\n\n| kind | done | partial | missing |\n|---|---|---|---|\n`;
for (const [kind, title] of kinds) {
  const rows = entries.filter((e) => e.kind === kind);
  rn += `| ${title} | ${rows.filter((e) => e.status === "done").length} | ${rows.filter((e) => e.status === "partial").length} | ${rows.filter((e) => e.status === "missing").length} |\n`;
}
rn += `\n## Census by tier (R9)\n\n| tier | done | partial | missing |\n|---|---|---|---|\n`;
for (const [tier, tlabel] of tierSections) {
  const rows = entries.filter((e) => (e.tier ?? "required") === tier);
  rn += `| ${tlabel} | ${rows.filter((e) => e.status === "done").length} | ${rows.filter((e) => e.status === "partial").length} | ${rows.filter((e) => e.status === "missing").length} |\n`;
}
const reqDebt = entries.filter((e) => e.tier === "required" && e.status === "missing").sort((a, b) => b.value - a.value);
rn += `\n## Required debt — missing, dated deferrals apply (${reqDebt.length})\n\n`;
for (const e of reqDebt) rn += `- **${codeOf(e)}** ${e.name} (value ${e.value}) — ${e.deferral ?? "—"}\n`;
const nonReqMissing = entries.filter((e) => e.status === "missing" && e.tier !== "required").sort((a, b) => b.value - a.value);
if (nonReqMissing.length) {
  rn += `\n## Optional & platform n/a missing (unflagged by design)\n\n`;
  for (const e of nonReqMissing) rn += `- **${codeOf(e)}** ${e.name} (value ${e.value}) — tier: ${e.tier}\n`;
}
rn += `\n## Broken connections (${broken.length})\n\n`;
for (const e of broken) {
  const missN = e.connections.filter((c) => byId.get(c)!.status === "missing");
  rn += `- **${codeOf(e)}** ${e.name} — points at missing: ${missN.join(", ") || "—"}\n`;
}
const noted = entries.filter((e) => e.review?.notes && Object.keys(e.review.notes).length > 0);
rn += `\n## Gap notes (${noted.length} entries)\n\n`;
for (const e of noted) {
  rn += `- **${codeOf(e)}** ${e.name}\n`;
  for (const [f, n] of Object.entries(e.review!.notes!)) rn += `  - ${f}: ${n}\n`;
}

// ---- Motion census (optional 6th field — descriptive review evidence) -------
const mtok = (t: string) => entries.filter((e) => e.motion?.startsWith(`${t} — `)).length;
rn += `\n## Motion census (optional 6th field — R8)\n\n`;
rn += `feature ${mtok("feature")} · gap ${mtok("gap")} · absent ${mtok("absent")} · n/a ${mtok("n/a")} of ${entries.length} entries. The motion field records the leon-vs-Craft motion review (verdict token + evidence); it never feeds status.\n`;

writeFileSync(join(ROOT, ".features/CHECKLIST.md"), cl);
writeFileSync(join(ROOT, ".features/MAP.md"), map);
writeFileSync(join(ROOT, ".features/ITEMS.md"), items);
writeFileSync(join(ROOT, ".features/review-notes.md"), rn);

console.log(`features-catalog: ${entries.length} entries — done ${cnt("done")}, partial ${cnt("partial")}, missing ${cnt("missing")}`);
console.log(`journeys parsed: ${journeyNames.size} · verify ids seen: ${verifyIds.size} · broken connections: ${broken.length} · gap notes: ${noted.length}`);
console.log(`motion census: feature ${mtok("feature")} · gap ${mtok("gap")} · absent ${mtok("absent")} · n/a ${mtok("n/a")}`);
console.log(`tier census: required ${tierCount("required")} · optional ${tierCount("optional")} · platform n/a ${tierCount("platform-na")} · required-missing debt ${entries.filter((e) => e.tier === "required" && e.status === "missing").length}`);
for (const err of errors) console.log(err);
if (errors.length) process.exit(1);
console.log("PARITY-CATALOG-OK");