// leon-api.ts — pull the live idea space over REST into the static snapshot
// apps/leon-web serves at /leon-live.json (works without the dev proxy, so
// production builds and offline verifies still render the real space).
//
//   bun scripts/leon-api.ts        (run from the repo root; bun loads .env)
//
// Creds: LEON_API_URL + LEON_API_KEY in .env (see .env.example).
// Auth convention verified live 2026-12-17: `Authorization: Bearer <pdk_…>`.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const base = process.env.LEON_API_URL;
const key = process.env.LEON_API_KEY;
if (!base || !key) {
  console.error("LEON_API_URL / LEON_API_KEY missing — fill .env (see .env.example)");
  process.exit(1);
}

interface DocItem { id: string; title: string }
interface FolderItem { id: string; name: string; documentCount?: number }
interface TaskItem {
  id: string; markdown: string;
  taskInfo?: { state?: string };
  location?: { type?: string; title?: string; documentId?: string };
}
interface LeonBlockJson {
  id?: string; type?: string; markdown?: string;
  content?: LeonBlockJson[]; [k: string]: unknown;
}

const H: Record<string, string> = { Authorization: `Bearer ${key}`, Accept: "application/json" };
// idea's /folders list mixes real folders with these special locations.
const SPECIAL = new Set(["unsorted", "daily_notes", "trash", "templates"]);

function countBlocks(b: LeonBlockJson): number {
  const kids = Array.isArray(b.content) ? b.content : [];
  return kids.length + kids.reduce((n, k) => n + countBlocks(k), 0);
}

async function getJson<T>(path: string): Promise<T | null> {
  const r = await fetch(`${base}${path}`, { headers: H });
  if (!r.ok) {
    console.error(`  GET ${path} -> ${r.status} ${r.statusText}`);
    return null;
  }
  return (await r.json()) as T;
}

// --- documents + block trees -------------------------------------------------
const docsRes = await getJson<{ items: DocItem[] }>("/documents");
if (!docsRes) process.exit(1);
const { items } = docsRes;

const docs: { id: string; title: string; block: LeonBlockJson; tags?: string[] }[] = [];
for (const it of items) {
  const block = await getJson<LeonBlockJson>(`/blocks?id=${encodeURIComponent(it.id)}`);
  if (!block) {
    console.error(`  skip ${it.title}: GET /blocks failed`);
    continue;
  }
  const n = countBlocks(block);
  docs.push({ id: it.id, title: it.title, block });
  console.log(`  ${it.title} — ${n} block${n === 1 ? "" : "s"}`);
}

// --- folders + membership (idea's sidebar groups docs by folder) ------------
const foldersRes = await getJson<{ items: FolderItem[] }>("/folders");
const realFolders = (foldersRes?.items ?? []).filter((f) => !SPECIAL.has(f.id));
const folderDocs: Record<string, string[]> = {};
for (const f of realFolders) {
  const r = await getJson<{ items: DocItem[] }>(`/documents?folderId=${encodeURIComponent(f.id)}`);
  const ids = (r?.items ?? []).map((i) => i.id);
  folderDocs[f.id] = ids;
  console.log(`  folder ${f.name} — ${ids.length} docs`);
}

// --- collections (best effort; a space may have none) -------------------------
let realCollections: { id: string; name: string; documentIds?: string[] }[] = [];
try {
  const colRaw = (await getJson<Record<string, unknown>>("/collections")) ?? {};
  const colList = (colRaw.items ?? colRaw.collections ?? []) as { id: string; name: string; documentIds?: string[] }[];
  realCollections = colList.map((c) => ({ id: c.id, name: c.name, ...(c.documentIds ? { documentIds: c.documentIds } : {}) }));
} catch { /* endpoint absent */ }
console.log(`  ${realCollections.length} collections`);

// --- tasks + reminders -------------------------------------------------------
const tasks = (await getJson<{ items: TaskItem[] }>("/tasks?scope=all"))?.items ?? [];
const reminders = (await getJson<{ items: unknown[] }>("/reminders"))?.items ?? [];
console.log(`  ${tasks.length} tasks, ${reminders.length} reminders`);

// --- tags (MCP-derived) -----------------------------------------------------
// idea's REST wire carries no per-document tags; the agent-side MCP probe
// records them in apps/leon-web/public/leon-tags.json ({docId: [tag,…]}).
// Merging keeps tag chips and the Tags nav group alive across refreshes.
const tagsPath = new URL("../apps/leon-web/public/leon-tags.json", import.meta.url).pathname;
let tagMap: Record<string, string[]> = {};
try {
  tagMap = JSON.parse(readFileSync(tagsPath, "utf8")) as Record<string, string[]>;
} catch { /* no tag file yet */ }
for (const d of docs) {
  const t = tagMap[d.id];
  if (t) d.tags = t;
}

const out = {
  fetchedAt: new Date().toISOString(),
  api: base,
  folders: realFolders.map((f) => ({ id: f.id, name: f.name })),
  folderDocs,
  collections: realCollections,
  tasks,
  reminders,
  docs,
};
const pubDir = new URL("../apps/leon-web/public/", import.meta.url).pathname;
mkdirSync(pubDir, { recursive: true });
const dest = pubDir + "leon-live.json";
// Rate-limited refreshes must not erase good data: keep the previous snapshot's
// value for anything this run failed to fetch (429s skip docs, folders, tasks).
try {
  const prev = JSON.parse(readFileSync(dest, "utf8")) as typeof out;
  const oldDoc = new Map((prev.docs ?? []).map((d) => [d.id, d]));
  out.docs = out.docs.map((d) => {
    const has = d.block && typeof d.block === "object" && Object.keys(d.block).length > 0;
    return has ? d : (oldDoc.get(d.id) ?? d);
  });
  if (!out.folders.length && prev.folders?.length) {
    out.folders = prev.folders;
    out.folderDocs = prev.folderDocs;
  }
  if (!out.collections.length && prev.collections?.length) out.collections = prev.collections;
  if (!out.tasks.length && prev.tasks?.length) out.tasks = prev.tasks;
  if (!out.reminders.length && prev.reminders?.length) out.reminders = prev.reminders;
} catch { /* first write */ }
writeFileSync(dest, JSON.stringify(out, null, 1) + "\n");
console.log(`wrote ${dest} (${docs.length}/${items.length} docs, ${realFolders.length} folders, ${tasks.length} tasks)`);