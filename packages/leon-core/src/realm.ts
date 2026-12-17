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
  const docsT = tables.find((t) => /documentdata/i.test(t.name));
  const blocksT = tables.find((t) => /blockdata/i.test(t.name));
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
    out.push({
      id: str(d.id),
      title,
      tags,
      isDailyNote: /^\d{4}-\d{2}-\d{2}$/.test(title),
      blocks,
    });
  }
  return out;
}

// --- generic row mapping (foreign realms + unit tests) ----------------------

/** Tables that look like documents, in preference order. */
const DOC_TABLES = ["Document", "documents", "Doc", "document", "ZDOCUMENT"];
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
    const named = DOC_TABLES.some((n) => t.name.toLowerCase() === n.toLowerCase());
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