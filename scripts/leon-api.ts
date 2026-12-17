// leon-api.ts — pull the live idea space over REST into the static snapshot
// apps/leon-web serves at /leon-live.json (works without the dev proxy, so
// production builds and offline verifies still render the real space).
//
//   bun scripts/leon-api.ts        (run from the repo root; bun loads .env)
//
// Creds: LEON_API_URL + LEON_API_KEY in .env (see .env.example).
// Auth convention verified live 2026-12-17: `Authorization: Bearer <pdk_…>`.

import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.LEON_API_URL;
const key = process.env.LEON_API_KEY;
if (!base || !key) {
  console.error("LEON_API_URL / LEON_API_KEY missing — fill .env (see .env.example)");
  process.exit(1);
}

interface DocItem { id: string; title: string }
interface LeonBlockJson {
  id?: string; type?: string; markdown?: string;
  content?: LeonBlockJson[]; [k: string]: unknown;
}

const H: Record<string, string> = { Authorization: `Bearer ${key}`, Accept: "application/json" };

function countBlocks(b: LeonBlockJson): number {
  const kids = Array.isArray(b.content) ? b.content : [];
  return kids.length + kids.reduce((n, k) => n + countBlocks(k), 0);
}

const docsRes = await fetch(`${base}/documents`, { headers: H });
if (!docsRes.ok) {
  console.error(`GET /documents -> ${docsRes.status} ${docsRes.statusText}`);
  process.exit(1);
}
const { items } = (await docsRes.json()) as { items: DocItem[] };

const docs: { id: string; title: string; block: LeonBlockJson }[] = [];
for (const it of items) {
  const r = await fetch(`${base}/blocks?id=${encodeURIComponent(it.id)}`, { headers: H });
  if (!r.ok) {
    console.error(`  skip ${it.title}: GET /blocks -> ${r.status}`);
    continue;
  }
  const block = (await r.json()) as LeonBlockJson;
  const n = countBlocks(block);
  docs.push({ id: it.id, title: it.title, block });
  console.log(`  ${it.title} — ${n} block${n === 1 ? "" : "s"}`);
}

const out = { fetchedAt: new Date().toISOString(), api: base, docs };
const pubDir = new URL("../apps/leon-web/public/", import.meta.url).pathname;
mkdirSync(pubDir, { recursive: true });
const dest = pubDir + "leon-live.json";
writeFileSync(dest, JSON.stringify(out, null, 1) + "\n");
console.log(`wrote ${dest} (${docs.length}/${items.length} docs)`);