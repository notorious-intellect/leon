// registry.ts — block-type registry: labels, icons, exclusivity, leon fallbacks.

import { type BlockType, LEON_FALLBACK_LABEL } from "./types.ts";

export interface TypeDef {
  label: string;
  icon: string;
  /** LEON-exclusive type (no direct idea equivalent). */
  exclusive?: boolean;
  /** Closest idea block shape used when exporting to idea. */
  leonFallback?: string;
}

export const ALL_TYPES: BlockType[] = [
  "text", "line", "code", "table", "collection", "math", "richUrl",  "image", "file", "video", "audio", "drawing",
  "diagram", "diff", "embed", "whiteboard", "toc", "status", "progress", "accordion", "page", "unknown",
];

/** The 8 LEON-exclusive component types (docs/decisions.md). */
export const EXCLUSIVE_TYPES: BlockType[] = [
  "math", "diagram", "diff", "embed", "toc", "status", "progress", "accordion",
];

const ICONS: Record<BlockType, string> = {
  text: "📝", line: "➖", code: "💻", table: "📊", collection: "🗃️", math: "∑", richUrl: "🔗",
  image: "🖼️", file: "📎", video: "🎬", audio: "🎙️", drawing: "✏️", diagram: "📈", diff: "🔀", embed: "🧩",
  whiteboard: "🎨",
  toc: "🗂️", status: "🚦", progress: "📶", accordion: "🪗", page: "📄", unknown: "❓",
};

function def(t: BlockType, extra?: Partial<TypeDef>): TypeDef {
  return { label: LEON_FALLBACK_LABEL[t], icon: ICONS[t], ...extra };
}

export const REGISTRY: Record<BlockType, TypeDef> = {
  text: def("text"),
  line: def("line"),
  code: def("code"),
  table: def("table"),
  collection: def("collection"),
  math: def("math", { exclusive: true, leonFallback: "code" }),
  richUrl: def("richUrl"),
  image: def("image"),
  file: def("file"),
  video: def("video"),
  audio: def("audio", { leonFallback: "file" }),
  drawing: def("drawing", { leonFallback: "image" }),
  diagram: def("diagram", { exclusive: true, leonFallback: "code" }),
  diff: def("diff", { exclusive: true, leonFallback: "code" }),
  embed: def("embed", { exclusive: true, leonFallback: "richUrl" }),
  whiteboard: def("whiteboard", { leonFallback: "whiteboard" }),
  toc: def("toc", { exclusive: true, leonFallback: "text" }),
  status: def("status", { exclusive: true, leonFallback: "text" }),
  progress: def("progress", { exclusive: true, leonFallback: "text" }),
  accordion: def("accordion", { exclusive: true, leonFallback: "text" }),
  page: def("page"),
  unknown: def("unknown"),
};

/** Display label for insert menus. Several types share one idea fallback
 *  label (math/diagram/diff → "Code", text/status/progress → "Text"), which
 *  made the slash menu read as duplicates; exclusive types get their own
 *  names here. Testids stay registry-keyed, so nothing else moves. */
const MENU_LABEL: Partial<Record<BlockType, string>> = {
  math: "Math", diagram: "Diagram", diff: "Diff", status: "Status",
  progress: "Progress", accordion: "Accordion", video: "Video",
};

export function menuLabel(t: BlockType): string {
  return MENU_LABEL[t] ?? REGISTRY[t].label;
}

export function isKnownType(v: unknown): v is BlockType {
  return typeof v === "string" && (ALL_TYPES as string[]).includes(v);
}