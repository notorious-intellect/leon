// idea.ts — bidirectional bridge: idea REST block JSON <-> LEON block model.
//
// importLeonBlocks: wire JSON -> LEON blocks (code blocks with language
//   mermaid/latex/diff become diagram/math/diff; unknown types become
//   "unknown" blocks preserving the raw payload).
// toLeonBlocks: LEON blocks -> wire JSON (LEON-exclusive types fold into
//   their closest idea shape per REGISTRY leonFallback).

import {
  type Block, type BlockStatus, type CollectionBlock, type CollectionItem,
  type LeonBlockJson, type Decoration, type Doc,
  type EmbedBlock, type FileBlock, type FontFamily, type ImageBlock,
  type LineBlock, type LineStyle, type ListStyle, type RichUrlBlock,
  type StatusBlock, type TextBlock, type TextStyle, type TocBlock,
  type UnknownBlock, type WbElement, type WhiteboardBlock,
} from "./types.ts";
import { asBoolean, asNumber, asString, clampIndent, newId } from "./util.ts";
import { drawingSvgUrl } from "./drawing.ts";

const TEXT_STYLES = new Set(["h1", "h2", "h3", "h4", "caption"]);
const LIST_STYLES = new Set(["bullet", "numbered", "task", "toggle"]);
const LINE_STYLES = new Set(["regular", "strong", "light", "pageBreak"]);
const DECORATIONS = new Set(["callout", "quote"]);
const STATUS_VALUES = new Set(["todo", "doing", "done", "blocked"]);

export function importLeonBlocks(input: LeonBlockJson | LeonBlockJson[]): Block[] {
  const list = Array.isArray(input) ? input : [input];
  return list.map(importLeonBlock);
}

/** A live idea document (REST `GET /blocks?id=` returns ONE page-root
 *  object) → leon Doc: the page root's `markdown` is the title, its
 *  `content` children become the flat block list, and `styling` is captured
 *  verbatim for the renderer — the same Doc shape importPlainTextSearch
 *  produces, so vault-level tools (round-trip, export) treat both alike. */
export function importLeonDoc(c: LeonBlockJson): Doc {
  const doc: Doc = {
    id: asString(c.id) ?? newId(),
    title: asString(c.markdown) ?? asString(c.title) ?? "",
    tags: [],
    blocks: Array.isArray(c.content) ? c.content.map(importLeonBlock) : [],
  };
  if (typeof c.styling === "object" && c.styling !== null) {
    doc.styling = c.styling as Record<string, unknown>;
  }
  return doc;
}

function importLeonBlock(c: LeonBlockJson): Block {
  const id = asString(c.id) ?? newId();
  const indent = typeof c.indentationLevel === "number" ? clampIndent(c.indentationLevel) : undefined;
  /** indentationLevel is emitted only when > 0 (level 0 = key absent). */
  const mk = (b: Block): Block => {
    if (indent !== undefined && indent > 0) b.indentationLevel = indent;
    return b;
  };
  const t = asString(c.type) ?? "";

  switch (t) {
    case "text": {
      const b: TextBlock = { id, type: "text", markdown: asString(c.markdown) ?? "" };
      const ts = asString(c.textStyle);
      if (ts && TEXT_STYLES.has(ts)) b.textStyle = ts as TextStyle;
      const ls = asString(c.listStyle);
      if (ls && LIST_STYLES.has(ls)) b.listStyle = ls as ListStyle;
      if (Array.isArray(c.decorations)) {
        const dec = c.decorations.filter((d): d is Decoration => typeof d === "string" && DECORATIONS.has(d));
        if (dec.length > 0) b.decorations = dec;
      }
      if (typeof c.checked === "boolean") b.checked = c.checked;
      const color = asString(c.color);
      if (color) b.color = color;
      const font = asString(c.font);
      if (font) b.font = font as FontFamily;
      return mk(b);
    }
    case "line": {
      const ls = asString(c.lineStyle);
      const b: LineBlock = { id, type: "line", lineStyle: ls && LINE_STYLES.has(ls) ? (ls as LineStyle) : "regular" };
      return mk(b);
    }
    case "code": {
      const lang = asString(c.language) ?? "";
      const raw = asString(c.rawCode) ?? "";
      if (lang === "mermaid") return mk({ id, type: "diagram", mermaid: raw });
      if (lang === "latex") return mk({ id, type: "math", latex: raw });
      if (lang === "diff") return mk({ id, type: "diff", code: raw, language: "diff" });
      return mk({ id, type: "code", language: lang, rawCode: raw });
    }
    case "table":
      return mk({ id, type: "table", markdown: asString(c.markdown) ?? "" });
    case "collection": {
      const items: CollectionItem[] = (Array.isArray(c.items) ? c.items : []).map((e) => {
        const o = (e ?? {}) as Record<string, unknown>;
        const props: Record<string, string> = {};
        if (typeof o.properties === "object" && o.properties !== null) {
          for (const [k, v] of Object.entries(o.properties as Record<string, unknown>)) {
            props[k] = typeof v === "string" ? v : v === undefined || v === null ? "" : String(v);
          }
        }
        return { id: asString(o.id) ?? newId(), title: asString(o.title) ?? "", properties: props };
      });
      const b: CollectionBlock = { id, type: "collection", items };
      const ti = asString(c.markdown);
      if (ti) b.title = ti;
      return mk(b);
    }
    case "page": {
      const title = asString(c.markdown) ?? asString(c.title) ?? "";
      const content = Array.isArray(c.content) ? c.content.map(importLeonBlock) : [];
      return mk({ id, type: "page", title, textStyle: c.textStyle === "card" ? "card" : "page", content });
    }
    case "image": {
      const b: ImageBlock = { id, type: "image", url: asString(c.url) ?? "" };
      const alt = asString(c.altText);
      if (alt) b.altText = alt;
      const cap = asString(c.caption);
      if (cap) b.caption = cap;
      return mk(b);
    }
    case "richUrl": {
      const b: RichUrlBlock = { id, type: "richUrl", url: asString(c.url) ?? "" };
      const ti = asString(c.title);
      if (ti) b.title = ti;
      const de = asString(c.description);
      if (de) b.description = de;
      const im = asString(c.image);
      if (im) b.image = im;
      return mk(b);
    }
    case "file": {
      const b: FileBlock = { id, type: "file", fileName: asString(c.fileName) ?? "" };
      const u = asString(c.url);
      if (u) b.url = u;
      const m = asString(c.mimeType);
      if (m) b.mimeType = m;
      const s = asNumber(c.fileSize);
      if (s !== undefined) b.fileSize = s;
      return mk(b);
    }
    case "video":
      return mk({ id, type: "video", url: asString(c.url) ?? "" });
    // LEON-native types that may appear on the wire
    case "diagram":
      return mk({ id, type: "diagram", mermaid: asString(c.mermaid) ?? "" });
    case "diff":
      return mk({ id, type: "diff", code: asString(c.code) ?? "", language: asString(c.language) ?? "diff" });
    case "embed": {
      const b: EmbedBlock = { id, type: "embed", url: asString(c.url) ?? "" };
      const ti = asString(c.title);
      if (ti) b.title = ti;
      return mk(b);
    }
    case "whiteboard": {
      const els: WbElement[] = (Array.isArray(c.elements) ? c.elements : []).map((e, i) => {
        const o = (e ?? {}) as Record<string, unknown>;
        const kind = o.kind === "shape" || o.kind === "connector" || o.kind === "draw" || o.kind === "text" || o.kind === "image" || o.kind === "frame" ? o.kind : "note";
        const b: WbElement = {
          id: asString(o.id) ?? "e" + i,
          kind,
          x: asNumber(o.x) ?? 0,
          y: asNumber(o.y) ?? 0,
          w: asNumber(o.w) ?? 0,
          h: asNumber(o.h) ?? 0,
        };
        const tx = asString(o.text);
        if (tx) b.text = tx;
        const fr = asString(o.from);
        if (fr) b.from = fr;
        const to = asString(o.to);
        if (to) b.to = to;
        const sh = o.shape === "rect" || o.shape === "diamond" || o.shape === "ellipse" ? o.shape : undefined;
        if (sh) b.shape = sh;
        const x2 = asNumber(o.x2);
        if (x2 !== undefined) b.x2 = x2;
        const y2 = asNumber(o.y2);
        if (y2 !== undefined) b.y2 = y2;
        if (Array.isArray(o.points)) b.points = o.points.map(asNumber).filter((n): n is number => n !== undefined);
        const src = asString(o.src);
        if (src) b.src = src;
        if (o.arrow === true) b.arrow = true;
        const fl = asString(o.fill);
        if (fl) b.fill = fl;
        const st = asString(o.stroke);
        if (st) b.stroke = st;
        const sw = asNumber(o.strokeWidth);
        if (sw !== undefined) b.strokeWidth = sw;
        const gid = asString(o.groupId);
        if (gid) b.groupId = gid;
        // CMP-53 — the properties-panel fields ride the same whitelist.
        const op = asNumber(o.opacity);
        if (op !== undefined) b.opacity = op;
        const ro = asNumber(o.rotation);
        if (ro !== undefined) b.rotation = ro;
        const ss = asString(o.strokeStyle);
        if (ss) b.strokeStyle = ss;
        const sl = asString(o.sloppiness);
        if (sl) b.sloppiness = sl;
        const ed = asString(o.edges);
        if (ed) b.edges = ed;
        const lk = asString(o.link);
        if (lk) b.link = lk;
        return b;
      });
      const b: WhiteboardBlock = { id, type: "whiteboard", elements: els };
      return mk(b);
    }
    case "toc": {
      const b: TocBlock = { id, type: "toc" };
      const ml = asNumber(c.maxLevel);
      if (ml !== undefined) b.maxLevel = ml;
      return mk(b);
    }
    case "status": {
      const sv = asString(c.status) ?? "todo";
      const b: StatusBlock = { id, type: "status", status: STATUS_VALUES.has(sv) ? (sv as BlockStatus) : "todo" };
      const la = asString(c.label);
      if (la !== undefined) b.label = la;
      return mk(b);
    }
    case "progress":
      return mk({ id, type: "progress", value: asNumber(c.value) ?? 0 });
    case "accordion": {
      const kids = Array.isArray(c.children) ? c.children : Array.isArray(c.content) ? c.content : [];
      return mk({
        id, type: "accordion", title: asString(c.title) ?? "",
        open: asBoolean(c.open) === true, children: kids.map(importLeonBlock),
      });
    }
    default: {
      const b: UnknownBlock = { id, type: "unknown", raw: { ...c } };
      return mk(b);
    }
  }
}

export function toLeonBlocks(blocks: Block[]): LeonBlockJson[] {
  const out: LeonBlockJson[] = [];
  for (const b of blocks) pushExported(out, b);
  return out;
}

function pushExported(out: LeonBlockJson[], b: Block): void {
  const e = exportBlock(b);
  if (Array.isArray(e)) for (const x of e) out.push(x);
  else out.push(e);
}

function exportBlock(b: Block): LeonBlockJson | LeonBlockJson[] {
  switch (b.type) {
    case "text": {
      const o: Record<string, unknown> = { id: b.id, type: "text", markdown: b.markdown };
      if (b.textStyle) o.textStyle = b.textStyle;
      if (b.listStyle) o.listStyle = b.listStyle;
      if (b.decorations && b.decorations.length > 0) o.decorations = b.decorations;
      if (b.checked !== undefined) o.checked = b.checked;
      if (b.indentationLevel !== undefined) o.indentationLevel = b.indentationLevel;
      if (b.color) o.color = b.color;
      if (b.font) o.font = b.font;
      return o as LeonBlockJson;
    }
    case "line":
      return { id: b.id, type: "line", lineStyle: b.lineStyle };
    case "code":
      return { id: b.id, type: "code", language: b.language, rawCode: b.rawCode };
    case "table":
      return { id: b.id, type: "table", markdown: b.markdown };
    case "collection": {
      const o: Record<string, unknown> = {
        id: b.id,
        type: "collection",
        markdown: b.title ?? "Collection",
        items: b.items.map((it) => ({
          id: it.id, type: "collectionItem", title: it.title,
          properties: it.properties, markdown: "", content: [],
        })),
      };
      return o as LeonBlockJson;
    }
    case "math":
      return { id: b.id, type: "code", language: "latex", rawCode: b.latex };
    case "diagram":
      return { id: b.id, type: "code", language: "mermaid", rawCode: b.mermaid };
    case "diff":
      return { id: b.id, type: "code", language: "diff", rawCode: b.code };
    case "richUrl": {
      const o: Record<string, unknown> = { id: b.id, type: "richUrl", url: b.url };
      if (b.title) o.title = b.title;
      if (b.description) o.description = b.description;
      if (b.image) o.image = b.image;
      return o as LeonBlockJson;
    }
    case "image": {
      const o: Record<string, unknown> = { id: b.id, type: "image", url: b.url };
      if (b.altText) o.altText = b.altText;
      if (b.caption) o.caption = b.caption;
      return o as LeonBlockJson;
    }
    case "file": {
      const o: Record<string, unknown> = { id: b.id, type: "file", fileName: b.fileName };
      if (b.url) o.url = b.url;
      if (b.mimeType) o.mimeType = b.mimeType;
      if (b.fileSize !== undefined) o.fileSize = b.fileSize;
      return o as LeonBlockJson;
    }
    case "video":
      return { id: b.id, type: "file", fileName: b.url.split("/").pop() ?? "", url: b.url, mimeType: "video/mp4" };
    case "embed": {
      const o: Record<string, unknown> = { id: b.id, type: "richUrl", url: b.url };
      if (b.title) o.title = b.title;
      return o as LeonBlockJson;
    }
    case "audio":
      return { id: b.id, type: "file", fileName: b.url.split("/").pop() ?? "", url: b.url, mimeType: "audio/mpeg" };
    case "drawing":
      return { id: b.id, type: "image", url: drawingSvgUrl(b.strokes) };
    case "whiteboard": {
      const o: Record<string, unknown> = { id: b.id, type: "whiteboard", elements: b.elements };
      return o as LeonBlockJson;
    }
    case "status":
      return { id: b.id, type: "text", markdown: "::status:" + b.status + (b.label !== undefined ? "=" + b.label : "") + "::" };
    case "progress":
      return { id: b.id, type: "text", markdown: "::progress:" + b.value + "::" };
    case "toc":
      return { id: b.id, type: "text", markdown: "::toc" + (b.maxLevel !== undefined ? ":" + b.maxLevel : "") + "::" };
    case "accordion": {
      // idea has no accordion: fold into a toggle text block; children become
      // sibling text blocks one level deeper (idea flat-sibling semantics).
      const parentIndent = clampIndent(b.indentationLevel ?? 0);
      const out: LeonBlockJson[] = [{ id: b.id, type: "text", listStyle: "toggle", markdown: b.title }];
      for (const child of b.children) {
        const ce = exportBlock(child);
        const arr = Array.isArray(ce) ? ce : [ce as LeonBlockJson];
        for (const x of arr) {
          x.indentationLevel = clampIndent(parentIndent + 1 + (child.indentationLevel ?? 0));
          out.push(x);
        }
      }
      return out;
    }
    case "page": {
      const content: LeonBlockJson[] = [];
      for (const c of b.content) pushExported(content, c);
      return { id: b.id, type: "page", textStyle: b.textStyle ?? "page", markdown: b.title, content };
    }
    case "unknown":
      return { id: b.id, ...b.raw } as LeonBlockJson;
  }
}