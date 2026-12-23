// LEON document model — the idea-compatible block union.
// Every variant carries `id`; `indentationLevel` (0..5) is the flat idea
// indentation semantic — toggle children are SIBLINGS with a higher level,
// never nested. Only `page` nests via `content`.

export type TextStyle = "h1" | "h2" | "h3" | "h4" | "caption";
export type ListStyle = "bullet" | "numbered" | "task" | "toggle";
export type Decoration = "callout" | "quote";
export type LineStyle = "regular" | "strong" | "light" | "pageBreak";
export type FontFamily = "system" | "serif" | "mono" | "rounded";
export type BlockStatus = "todo" | "doing" | "done" | "blocked";

export interface BaseBlock {
  id: string;
  indentationLevel?: number;
  /** Galley-margin annotation: a note pinned to this block. */
  comment?: string;
}

export interface TextBlock extends BaseBlock {
  type: "text";
  markdown: string;
  textStyle?: TextStyle;
  listStyle?: ListStyle;
  decorations?: Decoration[];
  checked?: boolean;
  color?: string;
  font?: FontFamily;
}

export interface LineBlock extends BaseBlock {
  type: "line";
  lineStyle: LineStyle;
}

export interface CodeBlock extends BaseBlock {
  type: "code";
  language: string;
  rawCode: string;
}

export interface TableBlock extends BaseBlock {
  type: "table";
  markdown: string;
}

/** One record in a collection: a title plus flat property values. */
export interface CollectionItem {
  id: string;
  title: string;
  properties: Record<string, string>;
}

export interface CollectionBlock extends BaseBlock {
  type: "collection";
  title?: string;
  items: CollectionItem[];
}

export interface MathBlock extends BaseBlock {
  type: "math";
  latex: string;
}

export interface RichUrlBlock extends BaseBlock {
  type: "richUrl";
  url: string;
  title?: string;
  description?: string;
  image?: string;
}

export interface ImageBlock extends BaseBlock {
  type: "image";
  url: string;
  altText?: string;
  caption?: string;
}

export interface FileBlock extends BaseBlock {
  type: "file";
  fileName: string;
  url?: string;
  mimeType?: string;
  fileSize?: number;
}

export interface VideoBlock extends BaseBlock {
  type: "video";
  url: string;
}

// --- LEON-exclusive block types (no idea equivalent) ---

export interface DiagramBlock extends BaseBlock {
  type: "diagram";
  mermaid: string;
}

export interface DiffBlock extends BaseBlock {
  type: "diff";
  code: string;
  language?: string;
}

export interface EmbedBlock extends BaseBlock {
  type: "embed";
  url: string;
  title?: string;
}

/** Audio media: a playable sound — a voice memo or a linked track. */
export interface AudioBlock extends BaseBlock {
  type: "audio";
  url: string;
  title?: string;
}

/** One freehand ink stroke; `shape` is the recognizer's snapped primitive. */
export interface DrawingStroke {
  /** [x, y] pairs in canvas coordinates */
  points: number[][];
  /** shape-recognition verdict — renders as a primitive instead of a path */
  shape?: "line" | "rect" | "ellipse";
  /** drawn with a pen/stylus (pointerType "pen") → heavier stroke */
  pen?: boolean;
}

/** Drawing & shape recognition (ink): freehand strokes on a canvas. */
export interface DrawingBlock extends BaseBlock {
  type: "drawing";
  strokes: DrawingStroke[];
  /** the wire payload failed to parse — renders the error card */
  broken?: boolean;
}

/** One canvas item on a whiteboard: a sticky note, a shape, or a connector. */
export interface WbElement {
  id: string;
  kind: "note" | "shape" | "connector" | "draw" | "text" | "image" | "frame";
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  /** connector endpoints (element ids) */
  from?: string;
  to?: string;
  /** shape sub-kind (shape only): rect | diamond | ellipse */
  shape?: "rect" | "diamond" | "ellipse";
  /** free connector end point — when set, overrides the from/to anchors */
  x2?: number;
  y2?: number;
  /** freehand stroke, flat [x0,y0,x1,y1,…] in canvas coords (draw only) */
  points?: number[];
  /** media source — data or http URL (image only) */
  src?: string;
  /** connector arrowhead at the end anchor (arrow vs plain line) */
  arrow?: boolean;
  /** style overrides — the properties panel edits these (CMP-53) */
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  groupId?: string;
  // CMP-53 — properties-panel fields (craft's shape-actions panel): opacity
  // 0–100, stroke style, rotation degrees, hand-drawn sloppiness, corner
  // treatment and a link URL. All optional; absent = the CSS defaults.
  opacity?: number;
  strokeStyle?: string;
  rotation?: number;
  sloppiness?: string;
  edges?: string;
  link?: string; // BEH-05 — elements sharing a groupId move as one unit
}

export interface WhiteboardBlock extends BaseBlock {
  type: "whiteboard";
  elements: WbElement[];
  /** FEAT-37 — payload came from the previous framework; the preview wears
   *  an Update Needed label and opening it offers the migration dialog. */
  legacy?: boolean;
}

export interface TocBlock extends BaseBlock {
  type: "toc";
  maxLevel?: number;
}

export interface StatusBlock extends BaseBlock {
  type: "status";
  status: BlockStatus;
  label?: string;
}

export interface ProgressBlock extends BaseBlock {
  type: "progress";
  value: number; // 0..100
}

export interface AccordionBlock extends BaseBlock {
  type: "accordion";
  title: string;
  open?: boolean;
  children: Block[];
}

export interface PageBlock extends BaseBlock {
  type: "page";
  title: string;
  textStyle?: "page" | "card";
  /** Preset surface: plain, ruled lines, or a graph grid. Background
   *  colour always stays the --lift token so ink contrast is guaranteed;
   *  bgImage (if set) sits behind the rules, never over the text. */
  bg?: "plain" | "lined" | "grid";
  bgImage?: string;
  content: Block[];
}

export interface UnknownBlock extends BaseBlock {
  type: "unknown";
  raw: Record<string, unknown>;
}

export type Block =
  | TextBlock
  | LineBlock
  | CodeBlock
  | TableBlock
  | CollectionBlock
  | MathBlock
  | RichUrlBlock
  | ImageBlock
  | FileBlock
  | VideoBlock
  | DiagramBlock
  | DiffBlock
  | EmbedBlock
  | AudioBlock
  | DrawingBlock
  | WhiteboardBlock
  | TocBlock
  | StatusBlock
  | ProgressBlock
  | AccordionBlock
  | PageBlock
  | UnknownBlock;

export type BlockType = Block["type"];

export interface Doc {
  id: string;
  title: string;
  tags: string[];
  /** idea page styling (fontFamily, backgroundColor pair, backdrop, themeId…)
   *  captured verbatim from the wire; the renderer interprets it
   *  (apps/leon-web leon-style.ts). Absent on native/fixture docs. */
  styling?: Record<string, unknown>;
  isDailyNote?: boolean;
  modified?: Date;
  contentHash?: string;
  stamp?: string;
  lastViewed?: number;
  plainTextContent?: string;
  tagSearchContent?: string;
  blockCount?: number;
  blocks: Block[];
}

// idea wire format (as seen in leon-doc.json fixture + the reference reference types).
export interface LeonBlockJson {
  id?: string;
  type?: string;
  markdown?: string;
  textStyle?: string;
  listStyle?: string;
  decorations?: string[];
  checked?: boolean;
  indentationLevel?: number;
  color?: string;
  font?: string;
  lineStyle?: string;
  language?: string;
  rawCode?: string;
  url?: string;
  title?: string;
  description?: string;
  altText?: string;
  caption?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  content?: LeonBlockJson[];
  styling?: Record<string, unknown>;
  separatorStyle?: string;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export const LEON_FALLBACK_LABEL: Record<BlockType, string> = {
  text: "Text",
  line: "Divider",
  code: "Code",
  table: "Table",
  collection: "Collection",
  math: "Code",
  richUrl: "Link",
  image: "Image",
  file: "File",
  video: "File",
  audio: "Audio",
  drawing: "Image",
  diagram: "Code",
  diff: "Code",
  embed: "Embed",
  whiteboard: "Whiteboard",
  toc: "Table of contents",
  status: "Text",
  progress: "Text",
  accordion: "Toggle",
  page: "Page",
  unknown: "Unknown",
};