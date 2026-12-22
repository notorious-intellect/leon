/**
 * Realm → Doc mapping, kept pure (no native binding in this module) so bun
 * tests and the node-side extractor share it. my app idea's realm exposes
 * DocumentDataModel + BlockDataModel tables; those rows are converted to
 * idea wire blocks and fed through importLeonBlocks, so realm imports and
 * REST imports produce identical Doc trees. Generic row mapping stays for
 * foreign realms and tests.
 */
import type { Block, LeonBlockJson, Doc } from "./types.ts";
import { importLeonBlocks } from "./leon.ts";

export interface RealmRow {
  [key: string]: unknown;
}
export interface RealmTable {
  name: string;
  rows: RealmRow[];
}

const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

const parseJson = (v: unknown): Record<string, unknown> | null => {
  if (typeof v !== "string" || v.trim() === "" || v.trim()[0] !== "{") return null;
  try {
    return JSON.parse(v) as Record<string, unknown>;
  } catch {
    return null;
  }
};

const asList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(str).filter((s) => s !== "") : [];

/** idea block `style` JSON → wire styling fields importLeonBlocks understands. */
function styleToLeon(style: unknown): LeonBlockJson {
  const s = parseJson(style) ?? {};
  const out: LeonBlockJson = {};
  if (Array.isArray(s.decorations) && s.decorations.length) out.decorations = s.decorations.map(str);
  if (typeof s.listStyle === "string" && s.listStyle !== "") out.listStyle = s.listStyle;
  if (typeof s.textStyle === "string" && s.textStyle !== "") out.textStyle = s.textStyle;
  if (typeof s.indentationLevel === "number") out.indentationLevel = s.indentationLevel;
  if (typeof s.checked === "boolean") out.checked = s.checked;
  if (typeof s.color === "string" && s.color !== "") out.color = s.color;
  if (typeof s.font === "string" && s.font !== "") out.font = s.font;
  return out;
}

/**
 * Map my app idea's realm tables into Docs: each DocumentDataModel row becomes a
 * Doc titled by its root block, children resolved through BlockDataModel.
 * Cycles are cut at revisit. Returns [] when the tables are absent.
 */
export function leonDocsFromTables(tables: RealmTable[]): Doc[] {
  return leonSpaceFromTables(tables).docs;
}

/** One contributor row → a person (idea stores details as a JSON string). */
export interface LeonContributor {
  id: string;
  name: string;
  role: string;
  email: string;
}

export interface LeonSpace {
  docs: Doc[];
  folders: { id: string; name: string; parentFolderId: string | null; documentIds: string[] }[];
  folderDocs: Record<string, string[]>;
  contributors: LeonContributor[];
  /** Document ids the user starred (DocumentUserAttributesModel.isStarred). */
  starred: string[];
  /** Daily-note day identifiers from MetaObjectDataModel (type === "day"). */
  days: string[];
}

const table = (tables: RealmTable[], re: RegExp): RealmTable | undefined =>
  tables.find((t) => re.test(t.name));

/**
 * Exhaustive realm mapping: every class my app idea's schema carries is read —
 * documents, blocks, folders, contributors, per-document attributes (starred),
 * and meta objects (daily-note days). Classes without feature meaning
 * (SyncMetaData, configs, links) pass through untouched in the tables.
 */
export function leonSpaceFromTables(tables: RealmTable[]): LeonSpace {
  const docs = leonDocsFromTablesInner(tables);

  const foldersT = table(tables, /folderdata/i);
  const folders = (foldersT?.rows ?? []).map((r) => ({
    id: str(r.id),
    name: str(r.name),
    parentFolderId: r.parentFolderId === null || r.parentFolderId === undefined ? null : str(r.parentFolderId),
    documentIds: asList(r.documentIds).length ? asList(r.documentIds) : asList(r.documents),
  }));
  const folderDocs: Record<string, string[]> = {};
  for (const f of folders) if (f.documentIds.length) folderDocs[f.id] = f.documentIds;

  const contribT = table(tables, /contributordata/i);
  const contributors: LeonContributor[] = (contribT?.rows ?? []).map((r) => {
    const d = parseJson(r._userDetails) ?? {};
    return {
      id: str(r._userId),
      name: str(d.firstName) || str(d.email) || str(r._userId),
      role: str(r._role),
      email: str(d.email),
    };
  });

  const attrT = table(tables, /userattributes/i);
  const starred = (attrT?.rows ?? []).filter((r) => r.isStarred === true).map((r) => str(r.documentId));

  const metaT = table(tables, /metaobject/i);
  const days = (metaT?.rows ?? [])
    .filter((r) => str(r.type) === "day")
    .map((r) => str((parseJson(r.rawObjectData) ?? {}).dayIdentifier))
    .filter((s) => s !== "");

  return { docs, folders, folderDocs, contributors, starred, days };
}

function leonDocsFromTablesInner(tables: RealmTable[]): Doc[] {
  const docsT = table(tables, /documentdata/i);
  const blocksT = table(tables, /blockdata/i);
  if (!docsT || !blocksT) return [];
  const byId = new Map<string, RealmRow>();
  for (const r of blocksT.rows) byId.set(str(r.id), r);

  const kidsOf = (row: RealmRow | undefined): RealmRow[] =>
    asList(row?.blocks).map((k) => byId.get(k)).filter((r): r is RealmRow => r !== undefined);

  const toLeon = (row: RealmRow, seen: Set<string>): LeonBlockJson => {
    const out: LeonBlockJson = {
      id: str(row.id),
      type: str(row.type) || "text",
      markdown: typeof row.content === "string" ? row.content : "",
      ...styleToLeon(row.style),
    };
    const kids = kidsOf(row).filter((k) => !seen.has(str(k.id)));
    if (kids.length) out.content = kids.map((k) => toLeon(k, new Set([...seen, str(row.id)])));
    return out;
  };

  const attrT = table(tables, /userattributes/i);
  const attrOf = (id: string): RealmRow | undefined =>
    (attrT?.rows ?? []).find((r) => str(r.documentId) === id);

  const out: Doc[] = [];
  for (const d of docsT.rows) {
    const root = byId.get(str(d.rootBlockId));
    if (!root) continue;
    const title = str(root.content);
    const blocks: Block[] = importLeonBlocks(
      kidsOf(root).map((k) => toLeon(k, new Set([str(root.id)]))),
    );
    const off = parseJson(d.offSchemaProperties) ?? {};
    const tags = Array.isArray(off.tags) ? off.tags.map(str) : asList(root.tags);
    const modified = d.modified instanceof Date ? d.modified : d.modified ? new Date(str(d.modified)) : undefined;
    out.push({
      id: str(d.id),
      title,
      tags,
      isDailyNote: /^\d{4}-\d{2}-\d{2}$/.test(title),
      blocks,
      modified: modified && !Number.isNaN(modified.getTime()) ? modified : undefined,
      lastViewed: attrOf(str(d.id))?.lastViewed as number | undefined,
    });
  }
  return out;
}

// --- generic row mapping (foreign realms + unit tests) ----------------------

/** Tables that look like documents, in preference order — any table whose
 *  name ends in "document" also matches (realm classes carry app-prefixed
 *  names like Z<App>DOCUMENT). */
const DOC_TABLES = ["Document", "documents", "Doc"];
/** Columns that carry a document's title. */
const TITLE_COLS = ["title", "name", "documentTitle", "ZTITLE"];
/** Columns that carry markdown / body content. */
const BODY_COLS = ["markdown", "content", "text", "body", "rawMarkdown", "ZCONTENT"];

function firstOf(row: RealmRow, cols: string[]): string {
  for (const c of cols) {
    const v = row[c];
    if (typeof v === "string" && v.trim() !== "") return v;
  }
  return "";
}

/** One row → one Doc. Rows without a body become heading-only notes. */
export function rowToDoc(row: RealmRow): Doc | null {
  const title = firstOf(row, TITLE_COLS);
  if (title === "") return null;
  const body = firstOf(row, BODY_COLS);
  // Leon has no heading block type — headings are markdown in text blocks.
  const blocks: Block[] = body
    ? [{ id: str(row.id ?? title), type: "text", markdown: body }]
    : [{ id: str(row.id ?? title), type: "text", markdown: "# " + title }];
  return {
    id: str(row.id ?? row.uuid ?? title),
    title,
    tags: Array.isArray(row.tags) ? (row.tags as unknown[]).map(str) : [],
    isDailyNote: Boolean(row.isDailyNote ?? row.daily),
    blocks,
  };
}

/**
 * Map every realm table that looks like documents into Docs.
 * Table order is preserved; tables without recognisable columns are skipped.
 */
export function mapRealmRows(tables: RealmTable[]): Doc[] {
  const out: Doc[] = [];
  for (const t of tables) {
    const lower = t.name.toLowerCase();
    const named =
      DOC_TABLES.some((n) => lower === n.toLowerCase()) || lower.endsWith("document");
    const looksLikeDocs =
      t.rows.some((r) => firstOf(r, TITLE_COLS) !== "") &&
      (named || t.rows.some((r) => firstOf(r, BODY_COLS) !== ""));
    if (!looksLikeDocs) continue;
    for (const r of t.rows) {
      const d = rowToDoc(r);
      if (d) out.push(d);
    }
  }
  return out;
}