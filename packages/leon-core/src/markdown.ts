// markdown.ts — idea-flavoured markdown: parser + deterministic serializer.
//
// Parse rules (from docs/decisions.md + the test suite):
//   - indentation is "N spaces = level N" (2 spaces per level), clamped 0..5
//   - indentationLevel is emitted ONLY when > 0 (level 0 = key absent),
//     matching idea's wire format and the LEON block model
//   - paragraphs merge consecutive plain lines; everything else is a block
//   - %%...%% = unknown/collection block (optionally "unknown:" prefixed)
//   - ::name:...:: directives; :::accordion[+] title ... ::: = container
//   - $$...$$ single-line or multi-line math
//
// Serializer is the exact inverse (fixed point: parse(serialize(x)) === x).

import {
  type Block, type BlockStatus, type CollectionBlock, type CollectionItem,
  type AudioBlock, type Decoration, type DrawingBlock, type DrawingStroke, type EmbedBlock, type FileBlock,
  type FontFamily, type ImageBlock, type LineStyle, type RichUrlBlock,
  type StatusBlock, type TextBlock, type TextStyle, type TocBlock,
  type WbElement, type WhiteboardBlock,
} from "./types.ts";
import { clampIndent, isRecord, newId } from "./util.ts";

const FENCE_OPEN = /^```(\S*)\s*$/;
const HEADING = /^(#{1,4})\s+(.*)$/;
const DIVIDER = /^(-{3,}|\*{3,}|_{3,})$/;
const TASK = /^-\s\[( |x|X)\]\s+(.*)$/;
const BULLET = /^-\s+(.*)$/;
const NUMBERED = /^\d+\.\s+(.*)$/;
const TOGGLE = /^\+\s+(.*)$/;
const MD_IMAGE = /^!\[([^\]]*)\]\(([^)]*)\)$/;
const URL_LINE = /^https?:\/\/\S+$/;
const MATH_INLINE = /^\$\$(.+)\$\$$/;
const UNKNOWN = /^%%(.*)%%$/;
// Consumes the decoration token plus exactly one separator space, so the
// serializer's "> [!deco] " + inner round-trips inner verbatim (idea
// fixtures carry leading spaces, e.g. " plain quote").
const TOKEN = /^\s*\[!(\w+)\] ?/;
const STYLE_DIRECTIVE = /^::style:(.*)::$/;
const LINE_DIRECTIVE = /^::line:(\S+)::$/;
const TOC_DIRECTIVE = /^::toc(?::(\d+))?::$/;
const STATUS_DIRECTIVE = /^::status:(.+)::$/;
const PROGRESS_DIRECTIVE = /^::progress:(\d+)::$/;
const RICHURL_DIRECTIVE = /^::richurl:(.+)::$/;
const IMAGE_DIRECTIVE = /^::image:(.+)::$/;
const EMBED_DIRECTIVE = /^::embed:(.+)::$/;
const AUDIO_DIRECTIVE = /^::audio:(.+)::$/;
const DRAWING_DIRECTIVE = /^::drawing:(.+)::$/;
const WHITEBOARD_DIRECTIVE = /^::whiteboard:(.+)::$/;
const COLLECTION_DIRECTIVE = /^::collection:(.+)::$/;
const FILE_DIRECTIVE = /^::file:(.+)::$/;
const VIDEO_DIRECTIVE = /^::video:(.+)::$/;
const CAPTION_DIRECTIVE = /^::caption:(.*)::$/;
const PAGE_DIRECTIVE = /^::page:(.*)::$/;
const PAGE_CARD_DIRECTIVE = /^::page-card:(.*)::$/;
const ACCORDION_DIRECTIVE = /^:::accordion(\+)?\s*(.*)$/;

const TEXT_STYLES = new Set(["h1", "h2", "h3", "h4", "caption"]);
const LINE_STYLES = new Set(["regular", "strong", "light", "pageBreak"]);
const STATUS_VALUES = new Set(["todo", "doing", "done", "blocked"]);

interface Style { color?: string; font?: string; }

function leadLevel(raw: string): number {
  const m = /^ +/.exec(raw);
  return m ? Math.floor(m[0].length / 2) : 0;
}

function styleAttrs(body: string): Style {
  const s: Style = {};
  for (const part of body.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1);
    if (k === "color" && v) s.color = v;
    else if (k === "font" && v) s.font = v;
  }
  return s;
}

/** Container collection: lines deeper than R, skipping blank-line gaps that
 *  aren't followed by another deeper line; stops at the terminator or a
 *  same-level-or-shallower line. */
function collectKids(lines: string[], i: number, R: number, term: string): { kids: string[]; j: number; consumedTerm: boolean } {
  const kids: string[] = [];
  let j = i + 1;
  for (; j < lines.length; j++) {
    const c = lines[j] as string;
    const ct = c.trim();
    if (ct === term) break;
    if (ct === "") {
      let k = j + 1;
      while (k < lines.length && (lines[k] as string).trim() === "") k++;
      if (k < lines.length && leadLevel(lines[k] as string) > R) kids.push(c);
      else break;
    } else if (leadLevel(c) > R) {
      kids.push(c);
    } else break;
  }
  return { kids, j, consumedTerm: j < lines.length && (lines[j] as string).trim() === term };
}

export function parseMarkdown(md: string): Block[] {
  return parseLines(md.split("\n"), 0);
}

function parseLines(lines: string[], offset: number): Block[] {
  const out: Block[] = [];
  let para: { lines: string[]; level: number; style: Style | null } | null = null;
  let style: Style | null = null;

  const flush = (): void => {
    if (!para) return;
    const b: TextBlock = { id: newId(), type: "text", markdown: para.lines.join("\n") };
    if (para.level > 0) b.indentationLevel = para.level;
    if (para.style?.color) b.color = para.style.color;
    if (para.style?.font) b.font = para.style.font as FontFamily;
    out.push(b);
    para = null;
  };

  /** text-ish block: consumes pending style, flushes paragraph */
  const pushText = (b: TextBlock): void => {
    flush();
    if (style?.color) b.color = style.color;
    if (style?.font) b.font = style.font as FontFamily;
    style = null;
    out.push(b);
  };

  /** any other block: clears pending style, flushes paragraph */
  const pushPlain = (b: Block): void => {
    flush();
    style = null;
    out.push(b);
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] as string;
    const t = raw.trim();
    const R = leadLevel(raw);
    const lvl = clampIndent(R - offset);
    const ind = lvl > 0 ? { indentationLevel: lvl } : {};

    if (t === "") { flush(); style = null; continue; }
    if (t === ":::" || t === "::end::") continue; // stray context terminators

    // ---- style directive (pending; applies to the next text-ish block) ----
    const mStyle = STYLE_DIRECTIVE.exec(t);
    if (mStyle) { flush(); style = styleAttrs(mStyle[1] as string); continue; }

    // ---- fenced code / mermaid / diff ----
    const mFence = FENCE_OPEN.exec(t);
    if (mFence) {
      flush(); style = null;
      const lang = mFence[1] as string;
      const pfx = "  ".repeat(R);
      const inner: string[] = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const c = lines[j] as string;
        if (c.trim() === "```") break;
        inner.push(c.startsWith(pfx) ? c.slice(pfx.length) : c);
      }
      i = j; // consume closing fence (or EOF)
      const code = inner.join("\n");
      if (lang === "mermaid") out.push({ id: newId(), type: "diagram", ...ind, mermaid: code });
      else if (lang === "diff") out.push({ id: newId(), type: "diff", ...ind, code, language: "diff" });
      else out.push({ id: newId(), type: "code", ...ind, language: lang, rawCode: code });
      continue;
    }

    // ---- page blocks ----
    const mCard = PAGE_CARD_DIRECTIVE.exec(t);
    const mPage = mCard ?? PAGE_DIRECTIVE.exec(t);
    if (mPage) {
      flush(); style = null;
      const { kids, j, consumedTerm } = collectKids(lines, i, R, "::end::");
      const content = parseLines(kids, offset + R + 1);
      i = consumedTerm ? j : j - 1;
      out.push({ id: newId(), type: "page", ...ind, title: mPage[1] as string, textStyle: mCard ? "card" : "page", content });
      continue;
    }

    // ---- accordions ----
    const mAcc = ACCORDION_DIRECTIVE.exec(t);
    if (mAcc) {
      flush(); style = null;
      const open = mAcc[1] === "+";
      const title = mAcc[2] as string;
      const { kids, j, consumedTerm } = collectKids(lines, i, R, ":::");
      const children = parseLines(kids, offset + R + 1);
      i = consumedTerm ? j : j - 1;
      out.push({ id: newId(), type: "accordion", ...ind, title, open, children });
      continue;
    }

    // ---- single-line directives ----
    const mLine = LINE_DIRECTIVE.exec(t);
    if (mLine) {
      flush(); style = null;
      const ls = LINE_STYLES.has(mLine[1] as string) ? (mLine[1] as LineStyle) : "regular";
      out.push({ id: newId(), type: "line", ...ind, lineStyle: ls });
      continue;
    }
    const mToc = TOC_DIRECTIVE.exec(t);
    if (mToc) {
      flush(); style = null;
      const b: TocBlock = { id: newId(), type: "toc", ...ind };
      if (mToc[1]) b.maxLevel = Number(mToc[1]);
      out.push(b);
      continue;
    }
    const mStatus = STATUS_DIRECTIVE.exec(t);
    if (mStatus) {
      flush(); style = null;
      const body = mStatus[1] as string;
      const eq = body.indexOf("=");
      const sv = eq < 0 ? body : body.slice(0, eq);
      const b: StatusBlock = { id: newId(), type: "status", ...ind, status: STATUS_VALUES.has(sv) ? (sv as BlockStatus) : "todo" };
      if (eq >= 0) b.label = body.slice(eq + 1);
      out.push(b);
      continue;
    }
    const mProgress = PROGRESS_DIRECTIVE.exec(t);
    if (mProgress) { flush(); style = null; out.push({ id: newId(), type: "progress", ...ind, value: Number(mProgress[1]) }); continue; }
    const mRich = RICHURL_DIRECTIVE.exec(t);
    if (mRich) {
      flush(); style = null;
      const p = (mRich[1] as string).split("|");
      const b: RichUrlBlock = { id: newId(), type: "richUrl", ...ind, url: p[0] as string };
      if (p[1] !== undefined && p[1] !== "") b.title = p[1];
      if (p[2] !== undefined && p[2] !== "") b.description = p[2];
      if (p[3] !== undefined && p[3] !== "") b.image = p[3];
      out.push(b);
      continue;
    }
    const mImg = IMAGE_DIRECTIVE.exec(t);
    if (mImg) {
      flush(); style = null;
      const p = (mImg[1] as string).split("|");
      const b: ImageBlock = { id: newId(), type: "image", ...ind, url: p[0] as string };
      if (p[1] !== undefined && p[1] !== "") b.altText = p[1];
      if (p[2] !== undefined && p[2] !== "") b.caption = p[2];
      out.push(b);
      continue;
    }
    const mEmbed = EMBED_DIRECTIVE.exec(t);
    if (mEmbed) {
      flush(); style = null;
      const p = (mEmbed[1] as string).split("|");
      const b: EmbedBlock = { id: newId(), type: "embed", ...ind, url: p[0] as string };
      if (p[1] !== undefined && p[1] !== "") b.title = p[1];
      out.push(b);
      continue;
    }
    const mAudio = AUDIO_DIRECTIVE.exec(t);
    if (mAudio) {
      flush(); style = null;
      const p = (mAudio[1] as string).split("|");
      const b: AudioBlock = { id: newId(), type: "audio", ...ind, url: p[0] as string };
      if (p[1] !== undefined && p[1] !== "") b.title = p[1];
      out.push(b);
      continue;
    }
    const mDraw = DRAWING_DIRECTIVE.exec(t);
    if (mDraw) {
      flush(); style = null;
      let strokes: DrawingStroke[] = [];
      let broken = false;
      try {
        const o = JSON.parse(mDraw[1] as string) as { strokes?: DrawingStroke[]; broken?: boolean };
        if (Array.isArray(o.strokes)) strokes = o.strokes;
        else broken = true;
        if (o.broken === true) broken = true;
      } catch {
        broken = true;
      }
      const b: DrawingBlock = { id: newId(), type: "drawing", ...ind, strokes };
      if (broken) b.broken = true;
      out.push(b);
      continue;
    }
    const mWb = WHITEBOARD_DIRECTIVE.exec(t);
    if (mWb) {
      flush();
      let els: WbElement[] = [];
      let legacy = false;
      try {
        const parsed: unknown = JSON.parse(mWb[1] as string);
        if (Array.isArray(parsed)) {
          els = parsed as WbElement[];
        } else {
          // FEAT-37 — the previous framework wrapped the payload:
          // {"legacy":true,"elements":[...]}. The flag rides the block
          // until a migration clears it on the new version.
          const wrapped = parsed as { legacy?: boolean; elements?: WbElement[] };
          if (Array.isArray(wrapped.elements)) els = wrapped.elements;
          legacy = wrapped.legacy === true;
        }
      } catch {
        els = [];
      }
      const wb: WhiteboardBlock = { id: newId(), type: "whiteboard", ...ind, elements: els };
      if (legacy) wb.legacy = true;
      out.push(wb);
      continue;
    }
    const mCol = COLLECTION_DIRECTIVE.exec(t);
    if (mCol) {
      flush();
      let colTitle = "";
      let items: CollectionItem[] = [];
      try {
        const o = JSON.parse(mCol[1] as string) as { title?: string; items?: CollectionItem[] };
        colTitle = typeof o.title === "string" ? o.title : "";
        items = Array.isArray(o.items) ? o.items : [];
      } catch {
        items = [];
      }
      const b: CollectionBlock = { id: newId(), type: "collection", ...ind, items };
      if (colTitle !== "") b.title = colTitle;
      out.push(b);
      continue;
    }
    const mFile = FILE_DIRECTIVE.exec(t);
    if (mFile) {
      flush(); style = null;
      const p = (mFile[1] as string).split("|");
      const b: FileBlock = { id: newId(), type: "file", ...ind, fileName: p[0] as string };
      if (p[1] !== undefined && p[1] !== "") b.url = p[1];
      if (p[2] !== undefined && p[2] !== "") b.mimeType = p[2];
      if (p[3] !== undefined && p[3] !== "") b.fileSize = Number(p[3]);
      out.push(b);
      continue;
    }
    const mVideo = VIDEO_DIRECTIVE.exec(t);
    if (mVideo) { flush(); style = null; out.push({ id: newId(), type: "video", ...ind, url: mVideo[1] as string }); continue; }
    const mCap = CAPTION_DIRECTIVE.exec(t);
    if (mCap) {
      pushText({ id: newId(), type: "text", ...ind, markdown: mCap[1] as string, textStyle: "caption" });
      continue;
    }
    const mUnk = UNKNOWN.exec(t);
    if (mUnk) {
      flush(); style = null;
      const inner = mUnk[1] as string;
      let parsed: unknown;
      try { parsed = JSON.parse(inner); } catch {
        const m2 = /^unknown:(.*)$/.exec(inner);
        if (m2) { try { parsed = JSON.parse(m2[1] as string); } catch { parsed = undefined; } }
      }
      out.push({ id: newId(), type: "unknown", ...ind, raw: isRecord(parsed) ? parsed : { text: inner } });
      continue;
    }

    // ---- bare URL -> richUrl ----
    if (URL_LINE.test(t)) { flush(); style = null; out.push({ id: newId(), type: "richUrl", ...ind, url: t }); continue; }

    // ---- math: single-line $$x$$ and multi-line $$\n...\n$$ ----
    const mMath = MATH_INLINE.exec(t);
    if (mMath) { flush(); style = null; out.push({ id: newId(), type: "math", ...ind, latex: mMath[1] as string }); continue; }
    if (t === "$$") {
      flush(); style = null;
      const pfx = "  ".repeat(R);
      const inner: string[] = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const c = lines[j] as string;
        if (c.trim() === "$$") break;
        inner.push(c.startsWith(pfx) ? c.slice(pfx.length) : c);
      }
      i = j;
      out.push({ id: newId(), type: "math", ...ind, latex: inner.join("\n") });
      continue;
    }

    // ---- markdown image ----
    const mMDImg = MD_IMAGE.exec(t);
    if (mMDImg) {
      flush(); style = null;
      const b: ImageBlock = { id: newId(), type: "image", ...ind, url: mMDImg[2] as string, altText: mMDImg[1] as string };
      out.push(b);
      continue;
    }

    // ---- headings / dividers / lists / tasks / toggles ----
    const mHead = HEADING.exec(t);
    if (mHead) {
      pushText({ id: newId(), type: "text", ...ind, markdown: mHead[2] as string, textStyle: ("h" + mHead[1]!.length) as TextStyle });
      continue;
    }
    if (DIVIDER.test(t)) {
      flush(); style = null;
      const ls: LineStyle = t.startsWith("-") ? "regular" : t.startsWith("*") ? "strong" : "light";
      out.push({ id: newId(), type: "line", ...ind, lineStyle: ls });
      continue;
    }
    const mTask = TASK.exec(t);
    if (mTask) {
      pushText({ id: newId(), type: "text", ...ind, markdown: mTask[2] as string, listStyle: "task", checked: mTask[1] !== " " });
      continue;
    }
    const mBullet = BULLET.exec(t);
    if (mBullet) { pushText({ id: newId(), type: "text", ...ind, markdown: mBullet[1] as string, listStyle: "bullet" }); continue; }
    const mNum = NUMBERED.exec(t);
    if (mNum) { pushText({ id: newId(), type: "text", ...ind, markdown: mNum[1] as string, listStyle: "numbered" }); continue; }
    const mTog = TOGGLE.exec(t);
    if (mTog) { pushText({ id: newId(), type: "text", ...ind, markdown: mTog[1] as string, listStyle: "toggle" }); continue; }

    // ---- quotes / callouts ----
    if (t.startsWith(">")) {
      flush();
      let rest = t.slice(1);
      const decs: Decoration[] = [];
      for (;;) {
        const mt = TOKEN.exec(rest);
        if (!mt) break;
        const d = mt[1] as string;
        if (d === "callout" || d === "quote") decs.push(d);
        rest = rest.slice(mt[0].length);
      }
      const decorations: Decoration[] = decs.length > 0 ? decs : ["quote"];
      let tb: Partial<TextBlock> = { markdown: rest };
      const mh = HEADING.exec(rest);
      const mtk = TASK.exec(rest);
      const mb = BULLET.exec(rest);
      const mn = NUMBERED.exec(rest);
      const mtg = TOGGLE.exec(rest);
      const mcp = CAPTION_DIRECTIVE.exec(rest);
      if (mh) tb = { markdown: mh[2] as string, textStyle: ("h" + mh[1]!.length) as TextStyle };
      else if (mtk) tb = { markdown: mtk[2] as string, listStyle: "task", checked: mtk[1] !== " " };
      else if (mb) tb = { markdown: mb[1] as string, listStyle: "bullet" };
      else if (mn) tb = { markdown: mn[1] as string, listStyle: "numbered" };
      else if (mtg) tb = { markdown: mtg[1] as string, listStyle: "toggle" };
      else if (mcp) tb = { markdown: mcp[1] as string, textStyle: "caption" };
      pushText({ id: newId(), type: "text", ...ind, decorations, ...tb } as TextBlock);
      continue;
    }

    // ---- tables ----
    if (t.startsWith("|")) {
      flush(); style = null;
      const rows: string[] = [t];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const c = lines[j] as string;
        const ct = c.trim();
        if (!ct.startsWith("|")) break;
        if (leadLevel(c) !== R) break;
        rows.push(ct);
      }
      i = j - 1;
      out.push({ id: newId(), type: "table", ...ind, markdown: rows.join("\n") });
      continue;
    }

    // ---- paragraphs (consecutive plain lines at the same level merge) ----
    const contentLine = raw.replace(/^ +/, "");
    if (para && para.level === lvl) {
      para.lines.push(contentLine);
    } else {
      flush();
      para = { lines: [contentLine], level: lvl, style };
      style = null;
    }
  }
  flush();
  return out;
}

// ---------------------------------------------------------------------------
// serializer
// ---------------------------------------------------------------------------

function styleLineFor(b: TextBlock): string | null {
  if (!b.color && !b.font) return null;
  const parts: string[] = [];
  if (b.color) parts.push("color=" + b.color);
  if (b.font) parts.push("font=" + b.font);
  return "::style:" + parts.join(";") + "::";
}

function textBodyLines(b: TextBlock): string[] {
  const lines: string[] = [];
  const sl = styleLineFor(b);
  if (sl) lines.push(sl);
  let inner: string;
  if (b.textStyle === "caption") inner = "::caption:" + b.markdown + "::";
  else if (b.textStyle) inner = "#".repeat(Number(b.textStyle.slice(1))) + " " + b.markdown;
  else if (b.listStyle === "bullet") inner = "- " + b.markdown;
  else if (b.listStyle === "numbered") inner = "1. " + b.markdown;
  else if (b.listStyle === "task") inner = (b.checked ? "- [x] " : "- [ ] ") + b.markdown;
  else if (b.listStyle === "toggle") inner = "+ " + b.markdown;
  else inner = b.markdown;
  if (b.decorations && b.decorations.length > 0) {
    inner = "> " + b.decorations.map((d) => "[!" + d + "]").join("") + " " + inner;
  }
  for (const l of inner.split("\n")) lines.push(l);
  return lines;
}

function pipeJoin(parts: (string | undefined)[]): string {
  return parts.map((p) => p ?? "").join("|");
}

function prefixLines(s: string, pfx: string): string {
  if (pfx === "") return s;
  return s.split("\n").map((l) => (l === "" ? "" : pfx + l)).join("\n");
}

function serializeNested(blocks: Block[], extraPfx: string): string {
  return blocks.map((b) => prefixLines(serializeBlock(b), extraPfx)).join("\n\n");
}

function lineMarker(ls: LineStyle): string {
  if (ls === "strong") return "***";
  if (ls === "light") return "___";
  if (ls === "pageBreak") return "::line:pageBreak::";
  return "---";
}

function fenceLines(lang: string, raw: string): string[] {
  return ["```" + lang, ...raw.split("\n"), "```"];
}

function serializeBlock(b: Block): string {
  const A = clampIndent(b.indentationLevel);
  const ind = "  ".repeat(A);
  const done = (lines: string[]): string => lines.map((l) => (ind === "" ? l : ind + l)).join("\n");

  switch (b.type) {
    case "text": return done(textBodyLines(b));
    case "line": return done([lineMarker(b.lineStyle)]);
    case "code": return done(fenceLines(b.language, b.rawCode));
    case "diagram": return done(fenceLines("mermaid", b.mermaid));
    case "diff": return done(fenceLines("diff", b.code));
    case "math":
      return b.latex.includes("\n")
        ? done(["$$", ...b.latex.split("\n"), "$$"])
        : done(["$$" + b.latex + "$$"]);
    case "table": return done(b.markdown.split("\n"));
    case "collection":
      return done(["::collection:" + JSON.stringify({ title: b.title ?? "", items: b.items }) + "::"]);
    case "richUrl": return done(["::richurl:" + pipeJoin([b.url, b.title, b.description, b.image]) + "::"]);
    case "image":
      if (b.caption !== undefined) return done(["::image:" + pipeJoin([b.url, b.altText, b.caption]) + "::"]);
      if (b.altText !== undefined) return done(["![" + b.altText + "](" + b.url + ")"]);
      return done(["::image:" + b.url + "::"]);
    case "file": {
      const parts: (string | undefined)[] = [b.fileName, b.url, b.mimeType];
      if (b.fileSize !== undefined) parts.push(String(b.fileSize));
      return done(["::file:" + pipeJoin(parts) + "::"]);
    }
    case "video": return done(["::video:" + b.url + "::"]);
    case "embed": return done(["::embed:" + pipeJoin([b.url, b.title]) + "::"]);
    case "audio": return done(["::audio:" + pipeJoin([b.url, b.title]) + "::"]);
    case "drawing": {
      const payload: Record<string, unknown> = { strokes: b.strokes };
      if (b.broken === true) payload.broken = true;
      return done(["::drawing:" + JSON.stringify(payload) + "::"]);
    }
    case "whiteboard":
      // FEAT-37 — legacy payloads keep the wrapper form so the flag
      // survives a markdown round-trip.
      return done(["::whiteboard:" + JSON.stringify(b.legacy === true ? { legacy: true, elements: b.elements } : b.elements) + "::"]);
    case "toc": return done(["::toc" + (b.maxLevel !== undefined ? ":" + b.maxLevel : "") + "::"]);
    case "status": return done(["::status:" + b.status + (b.label !== undefined ? "=" + b.label : "") + "::"]);
    case "progress": return done(["::progress:" + b.value + "::"]);
    case "page": {
      const head = ind + "::" + (b.textStyle === "card" ? "page-card" : "page") + ":" + b.title + "::";
      const term = ind + "::end::";
      return b.content.length === 0
        ? head + "\n" + term
        : head + "\n" + serializeNested(b.content, ind + "  ") + "\n" + term;
    }
    case "accordion": {
      const head = ind + ":::accordion" + (b.open === true ? "+" : "") + " " + b.title;
      const term = ind + ":::";
      return b.children.length === 0
        ? head + "\n" + term
        : head + "\n" + serializeNested(b.children, ind + "  ") + "\n" + term;
    }
    case "unknown": return done(["%%" + JSON.stringify(b.raw) + "%%"]);
  }
}

export function serializeMarkdown(blocks: Block[]): string {
  if (blocks.length === 0) return "";
  return blocks.map(serializeBlock).join("\n\n") + "\n";
}