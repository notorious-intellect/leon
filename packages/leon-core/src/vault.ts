// vault.ts — idea PlainTextSearch JSON import + LEON native JSON round-trip.

// Namespace import on purpose: vite externalizes node:fs for the browser
// bundle (importVault is node-only), and named bindings of an externalized
// module fail the rollup build.
import * as fs from "node:fs";
import { parseMarkdown } from "./markdown.ts";
import { type Doc } from "./types.ts";
import { asNumber, asString } from "./util.ts";

/** Apple/CoreData reference date: 2001-01-01T00:00:00Z. */
const APPLE_EPOCH_MS = 978_307_200_000;

export function fromDate(appleSeconds: number): Date {
  return new Date(appleSeconds * 1000 + APPLE_EPOCH_MS);
}

function tagsOf(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : [];
}

/** Import one idea PlainTextSearch document (vault JSON shape). */
export function importPlainTextSearch(json: Record<string, unknown>): Doc {
  return {
    id: asString(json.documentId) ?? "",
    title: asString(json.title) ?? "",
    tags: tagsOf(json.tags),
    isDailyNote: json.isDailyNote === true,
    modified: typeof json.modified === "number" ? fromDate(json.modified) : undefined,
    contentHash: asString(json.contentHash),
    stamp: asString(json.stamp),
    lastViewed: asNumber(json.lastViewed),
    plainTextContent: asString(json.plainTextContent),
    tagSearchContent: asString(json.tagSearchContent),
    blockCount: asNumber(json.blockCount),
    blocks: parseMarkdown(asString(json.markdownContent) ?? ""),
    // idea page styling rides on the wire verbatim; the renderer interprets
    // it in apps/leon-web/src/leon-style.ts.
    styling:
      typeof json.styling === "object" && json.styling !== null
        ? (json.styling as Record<string, unknown>)
        : undefined,
  };
}

/** Import every document_*.json in a vault dir, ordered by numeric suffix. */
export function importVault(dir: string): Doc[] {
  const base = dir.endsWith("/") ? dir : dir + "/";
  const files = fs.readdirSync(dir).filter((f) => /^document_.*\.json$/.test(f));
  files.sort((a, b) => {
    const na = /(\d+)\.json$/.exec(a)?.[1];
    const nb = /(\d+)\.json$/.exec(b)?.[1];
    if (na !== undefined && nb !== undefined && na !== nb) return Number(na) - Number(nb);
    return a.localeCompare(b);
  });
  return files.map((f) =>
    importPlainTextSearch(JSON.parse(fs.readFileSync(base + f, "utf8")) as Record<string, unknown>),
  );
}

/** Serialise a Doc to the LEON native JSON shape (Date -> ms epoch). */
export function documentToJSON(doc: Doc): string {
  return JSON.stringify({
    id: doc.id,
    title: doc.title,
    tags: doc.tags,
    isDailyNote: doc.isDailyNote,
    modified: doc.modified instanceof Date ? doc.modified.getTime() : undefined,
    contentHash: doc.contentHash,
    stamp: doc.stamp,
    lastViewed: doc.lastViewed,
    plainTextContent: doc.plainTextContent,
    tagSearchContent: doc.tagSearchContent,
    blockCount: doc.blockCount,
    blocks: doc.blocks,
    // styling serialises last so round-trip key order matches the vault files.
    styling: doc.styling,
  });
}

/** Parse LEON native JSON back into a Doc (inverse of documentToJSON). */
export function documentFromJSON(o: Record<string, unknown>): Doc {
  return {
    id: asString(o.id) ?? "",
    title: asString(o.title) ?? "",
    tags: tagsOf(o.tags),
    isDailyNote: o.isDailyNote === true ? true : o.isDailyNote === false ? false : undefined,
    modified: typeof o.modified === "number" ? new Date(o.modified) : undefined,
    contentHash: asString(o.contentHash),
    stamp: asString(o.stamp),
    lastViewed: asNumber(o.lastViewed),
    plainTextContent: asString(o.plainTextContent),
    tagSearchContent: asString(o.tagSearchContent),
    blockCount: asNumber(o.blockCount),
    blocks: (Array.isArray(o.blocks) ? o.blocks : []) as Doc["blocks"],
    styling: o.styling as Record<string, unknown> | undefined,
  };
}