/**
 * FEAT-64 — the share sheet's receipt side: turning whatever another app
 * posts into leon (text, links, photos, files) into typed inbox items, and
 * the markdown each item inserts as. Pure — no DOM, no React — so the parse
 * rules are pinned by tests/shareSheet.test.ts.
 *
 * The web share target rides the `?share=` query param: another app opens
 * leon with posted content and the boot effect parses it into the inbox.
 * The Tauri shell can post the same payloads through the existing
 * leon://menu route. `classifyShare` is the honest classifier: http(s) URLs
 * are links (photos when the URL ends in an image extension), file:///… and
 * document extensions are files, everything else is text.
 */
import { newId } from "@leon/core";

export type ShareKind = "text" | "link" | "photo" | "file";

export interface ShareItem {
  id: string;
  kind: ShareKind;
  value: string;
  receivedAt: number;
}

const IMAGE_RE = /\.(png|jpe?g|gif|webp|svg|avif|bmp)(\?.*)?$/i;
const FILE_RE = /\.(pdf|md|markdown|txt|rtf|docx?|odt|csv|tsv|xlsx?|zip|json)(\?.*)?$/i;

/** Classify a raw share payload into the four kinds the sheet accepts. */
export function classifyShare(raw: string): ShareKind {
  const v = raw.trim();
  if (/^https?:\/\//i.test(v)) return IMAGE_RE.test(v) ? "photo" : "link";
  if (/^file:\/\//i.test(v) || FILE_RE.test(v)) return "file";
  return "text";
}

/** Parse a share payload into an inbox item; null when there is nothing to receive. */
export function parseSharePayload(raw: string, id?: string): ShareItem | null {
  const v = raw.trim();
  if (!v) return null;
  return { id: id ?? newId(), kind: classifyShare(v), value: v, receivedAt: Date.now() };
}

/** The markdown an inbox item inserts into the open document. */
export function shareMarkdown(item: ShareItem): string {
  return item.kind === "photo" ? `![](${item.value})` : item.value;
}

/** Row glyph per kind — the sheet's only visual differentiator. */
export const SHARE_KIND_GLYPH: Record<ShareKind, string> = {
  text: "¶",
  link: "↗",
  photo: "🖼",
  file: "📎",
};