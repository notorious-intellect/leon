// SCR-23 + CMP-51 — whiteboard editor window: an in-app overlay (identical on
// web and Tauri, playwright-journey-testable) that edits a whiteboard block's
// elements. House modal pattern from DrawingModal: AnimatePresence scrim +
// dialog, EASE transitions, Escape/⌘W close, full keyboard path.
//
// CMP-51 adds the editing toolbar: hand / selection / rectangle / diamond /
// ellipse / arrow / line / draw / text / image / eraser, plus a More-tools
// menu (frame / laser / lasso) with a keep-active preference, shortcut badges
// on every tool, and the bottom-left canvas actions group. The active tool
// drives the canvas cursor and pointer behaviour; drawn elements persist
// through the same onPatch funnel and the same undo history.
import {
  useEffect, useRef, useState,
  type ChangeEvent, type PointerEvent as RPointerEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { type WhiteboardBlock, type WbElement } from "@leon/core";
import { EASE } from "./panels.tsx";
import { diamondPts, elBody, ptsToStr } from "./wb-shapes.tsx";
import { mermaidLayout, NODE_H, NODE_W } from "./mermaid.ts";

type Tool =
  | "hand" | "select" | "rect" | "diamond" | "ellipse" | "arrow" | "line"
  | "draw" | "text" | "image" | "eraser" | "frame" | "laser" | "lasso";

/** Primary tool strip — badges mirror Excalidraw's shortcut keys. */
const TOOLS: { tool: Tool; label: string; ico: string; badge: string }[] = [
  { tool: "hand", label: "Hand — pan the canvas", ico: "✋", badge: "H" },
  { tool: "select", label: "Selection", ico: "↖", badge: "1" },
  { tool: "rect", label: "Rectangle", ico: "▭", badge: "2" },
  { tool: "diamond", label: "Diamond", ico: "◇", badge: "3" },
  { tool: "ellipse", label: "Ellipse", ico: "◯", badge: "4" },
  { tool: "arrow", label: "Arrow", ico: "⇗", badge: "5" },
  { tool: "line", label: "Line", ico: "╱", badge: "6" },
  { tool: "draw", label: "Draw — freehand", ico: "✎", badge: "7" },
  { tool: "text", label: "Text", ico: "T", badge: "8" },
  { tool: "image", label: "Insert image", ico: "▣", badge: "9" },
  { tool: "eraser", label: "Eraser", ico: "◪", badge: "0" },
];
/** More-tools menu contents. */
const MORE_TOOLS: { tool: Tool; label: string; ico: string; badge: string }[] = [
  { tool: "frame", label: "Frame", ico: "⛶", badge: "F" },
  { tool: "laser", label: "Laser pointer", ico: "◉", badge: "K" },
  { tool: "lasso", label: "Lasso select", ico: "◌", badge: "L" },
];
const TOOL_KEYS: Record<string, Tool> = {
  h: "hand", "1": "select", "2": "rect", "3": "diamond", "4": "ellipse",
  "5": "arrow", "6": "line", "7": "draw", "8": "text", "9": "image",
  "0": "eraser", f: "frame", k: "laser", l: "lasso",
};

const VW = 1200;
const VH = 800;

// CMP-53 — the properties panels' swatch and width sets (craft's
// shape-actions panel vocabulary).
const STROKES = ["#1e1e1e", "#e03131", "#2f9e44", "#1971c2", "#f08c00"];
const FILLS = ["#ffc9c9", "#b2f2bb", "#a5d8ff", "#ffec99"];
const WIDTHS: [string, number][] = [
  ["thin", 1.5],
  ["bold", 2.5],
  ["xbold", 4],
];
// CMP-54 — canvas-background swatches (pixel-sampled from the dark-mode
// capture: #405877 selected, #282E38 surface).
const BG_COLORS = ["#405877", "#282E38"];

type Drag = {
  ids: string[];
  mode: "move" | "resize";
  sx: number;
  sy: number;
  origs: Record<string, WbElement>;
};
type PanDrag = { sx: number; sy: number; px: number; py: number; s: number };
type Draft =
  | { mode: "box"; tool: Tool; x0: number; y0: number; x1: number; y1: number }
  | { mode: "conn"; arrow: boolean; x0: number; y0: number; x1: number; y1: number }
  | { mode: "draw"; pts: number[] }
  | { mode: "lasso"; x0: number; y0: number; x1: number; y1: number };

const newId = () => "el-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const boxOf = (d: { x0: number; y0: number; x1: number; y1: number }) => ({
  x: Math.min(d.x0, d.x1),
  y: Math.min(d.y0, d.y1),
  w: Math.abs(d.x1 - d.x0),
  h: Math.abs(d.y1 - d.y0),
});

/** Move an element (and its free end) by a delta. */
const shiftEl = (e: WbElement, dx: number, dy: number): WbElement => ({
  ...e,
  x: e.x + dx,
  y: e.y + dy,
  ...(e.x2 !== undefined ? { x2: e.x2 + dx } : {}),
  ...(e.y2 !== undefined ? { y2: e.y2 + dy } : {}),
});

/** Per-kind SVG body lives in wb-shapes.tsx (shared with the preview). */

export function WhiteboardEditor({ open, block, onPatch, onClose }: {
  open: boolean;
  block: WhiteboardBlock | undefined;
  onPatch: (elements: WbElement[]) => void;
  onClose: () => void;
}) {
  const els = block?.elements ?? [];
  const byId = new Map(els.map((e) => [e.id, e]));
  const [tool, setToolState] = useState<Tool>("select");
  const [keepActive, setKeepActive] = useState(true);
  const [more, setMore] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [past, setPast] = useState<WbElement[][]>([]);
  const [future, setFuture] = useState<WbElement[][]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [panDrag, setPanDrag] = useState<PanDrag | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [laserPts, setLaserPts] = useState<number[]>([]);
  const [help, setHelp] = useState(false);
  const [toolErr, setToolErr] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const placeRef = useRef({ x: 200, y: 140 });
  const laserT = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setTool = (t: Tool) => {
    setToolState(t);
    setToolErr(null);
    if (t !== "laser") setLaserPts([]);
  };

  // Fresh session on every open — no stale selection, tool, pan or history.
  useEffect(() => {
    if (!open) return;
    setSel([]);
    setEditingId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPast([]);
    setFuture([]);
    setHelp(false);
    setMore(false);
    setMenu(false);
    setFinding(false);
    setFindQ("");
    setBg(undefined);
    setCtx(null);
    setSnap(false);
    setZen(false);
    setGenOpen(false);
    setGenSrc("");
    setExportOpen(false);
    setGrid(true);
    setDraft(null);
    setDrag(null);
    setPanDrag(null);
    setLaserPts([]);
    setTool("select");
    return () => { if (laserT.current) clearTimeout(laserT.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const commit = (next: WbElement[]) => {
    setPast((p) => [...p.slice(-19), els]);
    setFuture([]);
    setToolErr(null);
    onPatch(next);
  };
  const undo = () => {
    const prev = past.at(-1);
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture([els, ...future]);
    onPatch(prev);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setPast([...past, els]);
    setFuture(future.slice(1));
    onPatch(next);
  };
  const delSel = () => {
    if (sel.length === 0) return;
    commit(els.filter((e) => !sel.includes(e.id)));
    setSel([]);
  };
  const add = (kind: "note" | "shape") => {
    const id = newId();
    commit([...els, {
      id,
      kind,
      x: 120 + Math.round(Math.random() * 240),
      y: 90 + Math.round(Math.random() * 160),
      w: 200,
      h: 90,
      text: kind === "note" ? "New note" : "",
    }]);
    setSel([id]);
  };
  // BEH-05 — clipboard. Duplicate offsets the selection 16 px and remaps
  // connector endpoints and group ids inside the copied set; cut/copy/paste
  // replay it. Session state: the whiteboard has no document clipboard.
  const clipRef = useRef<WbElement[] | null>(null);
  const spawn = (list: WbElement[], dx: number, dy: number): WbElement[] => {
    const map = new Map<string, string>();
    for (const e of list) map.set(e.id, newId());
    return list.map((e) => {
      const from = e.from !== undefined ? map.get(e.from) ?? e.from : undefined;
      const to = e.to !== undefined ? map.get(e.to) ?? e.to : undefined;
      const groupId = e.groupId !== undefined ? map.get(e.groupId) ?? e.groupId : undefined;
      return {
        ...e,
        id: map.get(e.id) ?? e.id,
        x: e.x + dx,
        y: e.y + dy,
        ...(from !== undefined ? { from } : {}),
        ...(to !== undefined ? { to } : {}),
        ...(groupId !== undefined ? { groupId } : {}),
      };
    });
  };
  const selEls = () => els.filter((e) => sel.includes(e.id));
  const dupSel = () => {
    if (sel.length === 0) return;
    const copies = spawn(selEls(), 16, 16);
    commit([...els, ...copies]);
    setSel(copies.map((c) => c.id));
  };
  const copySel = () => { if (sel.length > 0) clipRef.current = selEls(); };
  const pasteClip = () => {
    const c = clipRef.current;
    if (c === null || c.length === 0) return;
    const copies = spawn(c, 16, 16);
    commit([...els, ...copies]);
    setSel(copies.map((p) => p.id));
  };
  const cutSel = () => { copySel(); delSel(); };

  // BEH-05 — layer order. Render order is wire order, so arrange is a pure
  // permutation: front/back splice the selection out and reinsert it; one
  // forward/backward step swaps adjacent mixed pairs, sweeping down for
  // forward and up for backward (craft's Layers section behaviour).
  const reorderSel = (dir: "front" | "back" | "fwd" | "bwd") => {
    if (sel.length === 0) return;
    const moving = els.filter((e) => sel.includes(e.id));
    const rest = els.filter((e) => !sel.includes(e.id));
    if (dir === "front") { commit([...rest, ...moving]); return; }
    if (dir === "back") { commit([...moving, ...rest]); return; }
    const next = [...els];
    if (dir === "fwd") {
      for (let i = next.length - 2; i >= 0; i--) {
        const a = next[i], b = next[i + 1];
        if (a !== undefined && b !== undefined && sel.includes(a.id) && !sel.includes(b.id)) { next[i] = b; next[i + 1] = a; }
      }
    } else {
      for (let i = 1; i < next.length; i++) {
        const a = next[i - 1], b = next[i];
        if (a !== undefined && b !== undefined && sel.includes(b.id) && !sel.includes(a.id)) { next[i - 1] = b; next[i] = a; }
      }
    }
    commit(next);
  };
  const groupSel = () => {
    if (sel.length < 2) return;
    const gid = newId();
    commit(els.map((e) => (sel.includes(e.id) ? { ...e, groupId: gid } : e)));
  };
  const ungroupSel = () => {
    if (sel.length === 0) return;
    commit(els.map((e) => (sel.includes(e.id) && e.groupId !== undefined ? { ...e, groupId: undefined } : e)));
  };
  // CMP-53 — the first selected element drives the panels' checked states
  // and the inspector's geometry fields; every control patches the whole
  // selection in one commit, so multi-select styling works like craft's.
  const selFirst = els.find((e) => e.id === (sel[0] ?? ""));
  const patchSel = (fn: (el: WbElement) => WbElement) =>
    commit(els.map((e) => (sel.includes(e.id) ? fn(e) : e)));
  const setGeom = (id: string, key: "x" | "y" | "w" | "h" | "rotation", n: number) => {
    commit(els.map((e) => {
      if (e.id !== id) return e;
      if (key === "x") return { ...e, x: n };
      if (key === "y") return { ...e, y: n };
      if (key === "w") return { ...e, w: n };
      if (key === "h") return { ...e, h: n };
      return { ...e, rotation: n };
    }));
  };

  const zoomBy = (d: number) =>
    setZoom((z) => Math.min(2, Math.max(0.5, Math.round((z + d) * 100) / 100)));
  // SCR-21: export the board as a standalone SVG (computed styles inlined so
  // the file survives outside the app) or a 2× PNG raster of the same markup.
  const [exportOpen, setExportOpen] = useState(false);
  // CMP-40 — canvas grid toggle (⌘'). Session state: the ::whiteboard:
  // directive carries elements only, so the grid choice is not persisted.
  const [grid, setGrid] = useState(true);
  // CMP-53 — the grid step is a session-state number the inspector edits
  // (same reasoning as the grid toggle: the directive carries elements only).
  const [gridStep, setGridStep] = useState(24);
  // CMP-53 — right inspector (⌥/) and the link editor inside the left panel.
  const [inspector, setInspector] = useState(false);
  const [linkAdding, setLinkAdding] = useState(false);
  // CMP-54 — canvas menu: the hamburger popover, the find panel and the
  // canvas background (session state, like the grid — the ::whiteboard:
  // directive carries elements only).
  const [menu, setMenu] = useState(false);
  const [finding, setFinding] = useState(false);
  const [findQ, setFindQ] = useState("");
  const [bg, setBg] = useState<string | undefined>(undefined);
  // CMP-67 — the right-click context menu (anchored at the click point),
  // snap-to-objects and zen mode: session state, like the grid.
  const [ctx, setCtx] = useState<{ x: number; y: number } | null>(null);
  const [snap, setSnap] = useState(false);
  const [zen, setZen] = useState(false);
  // FEAT-38 — the Generate section: the mermaid source panel's open state
  // and its buffer (session state, like the grid).
  const [genOpen, setGenOpen] = useState(false);
  const [genSrc, setGenSrc] = useState("");
  // CMP-54 — find-on-canvas matches any element whose text contains the
  // query (case-insensitive); connectors, strokes and text-less shapes
  // never match.
  const findMatches = findQ.trim()
    ? els.filter((e) => (e.text ?? "").toLowerCase().includes(findQ.trim().toLowerCase()))
    : [];
  const svgMarkup = (): string | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    const props = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "font-size", "font-family", "opacity"];
    const src = svg.querySelectorAll("*");
    const dst = clone.querySelectorAll("*");
    src.forEach((el, i) => {
      const d = dst.item(i);
      if (!d) return;
      const cs = getComputedStyle(el);
      for (const p of props) {
        const v = cs.getPropertyValue(p);
        if (v) d.setAttribute(p, v);
      }
    });
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(VW));
    clone.setAttribute("height", String(VH));
    clone.removeAttribute("class");
    clone.removeAttribute("style");
    return new XMLSerializer().serializeToString(clone);
  };
  const saveBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const exportSvg = () => {
    const s = svgMarkup();
    if (s) saveBlob(new Blob([s], { type: "image/svg+xml" }), "whiteboard.svg");
    setExportOpen(false);
  };
  const exportPng = () => {
    const svg = svgRef.current;
    const s = svgMarkup();
    if (!svg || !s) { setExportOpen(false); return; }
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = VW * 2;
      c.height = VH * 2;
      const ctx = c.getContext("2d");
      if (!ctx) { setExportOpen(false); return; }
      const bg = getComputedStyle(svg).backgroundColor;
      ctx.fillStyle = bg === "rgba(0, 0, 0, 0)" || bg === "transparent" ? "#ffffff" : bg;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => { if (b) saveBlob(b, "whiteboard.png"); }, "image/png");
      setExportOpen(false);
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
  };
  // CMP-67 — Copy as PNG / Copy as SVG put the rendered canvas on the
  // clipboard (the toolbar's export rows download files; these paste).
  const copyAsPng = () => {
    const svgEl = svgRef.current;
    const s = svgMarkup();
    if (svgEl === null || s === null) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = VW * 2;
      c.height = VH * 2;
      const cx = c.getContext("2d");
      if (cx === null) return;
      const cssBg = getComputedStyle(svgEl).backgroundColor;
      cx.fillStyle = cssBg === "rgba(0, 0, 0, 0)" || cssBg === "transparent" ? "#ffffff" : cssBg;
      cx.fillRect(0, 0, c.width, c.height);
      cx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => {
        if (b !== null) navigator.clipboard.write([new ClipboardItem({ "image/png": b })]).catch(() => {});
      }, "image/png");
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
  };
  const copyAsSvg = () => {
    const s = svgMarkup();
    if (s === null) return;
    const blob = new Blob([s], { type: "image/svg+xml" });
    navigator.clipboard
      .write([new ClipboardItem({ "image/svg+xml": blob })])
      .catch(() => navigator.clipboard.writeText(s))
      .catch(() => {});
  };
  // FEAT-38 — Generate: mermaid flowchart text becomes editable whiteboard
  // shapes. mermaid.ts already lays the graph out for the diagram block; the
  // same layout feeds the canvas — one note per node, anchored connectors for
  // the arrows — placed clear of existing content, in one undoable commit.
  const generateMermaid = (src: string) => {
    const m = mermaidLayout(src);
    if (m.nodes.length === 0) {
      setToolErr("Not a mermaid flowchart — try: graph TD; A[Start] --> B[End]");
      return;
    }
    // Place the cluster clear of existing content (the placement ref when
    // the canvas is empty), mirroring the diagram block's own layout.
    let ox = placeRef.current.x;
    let oy = placeRef.current.y;
    if (els.length > 0) {
      let mx = 0;
      for (const e of els) {
        if (e.kind !== "connector") mx = Math.max(mx, e.x + e.w);
      }
      ox = mx + 80;
      oy = 40;
    }
    const idOf = new Map<string, string>();
    for (const n of m.nodes) idOf.set(n.id, newId());
    const nodes: WbElement[] = m.nodes.map((n) => ({
      id: idOf.get(n.id)!,
      kind: "note",
      x: n.x + ox,
      y: n.y + oy,
      w: NODE_W,
      h: NODE_H,
      text: n.label,
    }));
    const conns: WbElement[] = m.edges.map((e) => ({
      id: newId(),
      kind: "connector",
      from: idOf.get(e.from)!,
      to: idOf.get(e.to)!,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      arrow: true,
    }));
    commit([...els, ...nodes, ...conns]);
    setSel(nodes.map((n) => n.id));
    setMore(false);
    setGenOpen(false);
    setGenSrc("");
  };
  // FEAT-38 — flowchart growth: ⌘↓ grows a connected shape below the
  // selection, ⌘↑ above it (the canvas hint advertises the shortcut). The
  // new node mirrors the selected element's kind and size; one commit, and
  // the selection moves to the new node so growth can chain.
  const growFlow = (dir: "up" | "down") => {
    const src = els.find((e) => e.id === sel[0]);
    if (src === undefined || src.kind === "connector") return;
    const w = Math.max(40, src.w);
    const h = Math.max(30, src.h);
    const y = dir === "down" ? src.y + src.h + 60 : src.y - h - 60;
    const id = newId();
    const node: WbElement =
      src.kind === "note" || src.kind === "frame"
        ? { id, kind: src.kind, x: src.x, y, w, h, text: "" }
        : { id, kind: "shape", shape: src.shape ?? "rect", x: src.x, y, w, h };
    const conn: WbElement = {
      id: newId(),
      kind: "connector",
      from: dir === "down" ? src.id : id,
      to: dir === "down" ? id : src.id,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      arrow: true,
    };
    commit([...els, node, conn]);
    setSel([id]);
  };
  // CMP-40 — reset fits all content into view (craft): a bbox over the
  // elements (connectors resolved through their endpoints), centred and
  // clamped to the 0.5–2 zoom range; an empty board falls back to identity.
  const resetView = () => {
    if (els.length === 0) { setZoom(1); setPan({ x: 0, y: 0 }); return; }
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const grow = (x: number, y: number) => {
      if (x < x1) x1 = x;
      if (y < y1) y1 = y;
      if (x > x2) x2 = x;
      if (y > y2) y2 = y;
    };
    for (const el of els) {
      if (el.kind === "connector") {
        grow(el.x, el.y);
        const a = byId.get(el.from ?? "");
        const b = byId.get(el.to ?? "");
        if (a) { grow(a.x, a.y); grow(a.x + (a.w || 0), a.y + (a.h || 0)); }
        if (b) { grow(b.x, b.y); grow(b.x + (b.w || 0), b.y + (b.h || 0)); }
        if (el.x2 !== undefined) grow(el.x2, el.y2 ?? el.y);
        continue;
      }
      grow(el.x, el.y);
      grow(el.x + (el.w || 0), el.y + (el.h || 0));
    }
    const bw = Math.max(x2 - x1, 1);
    const bh = Math.max(y2 - y1, 1);
    const z = Math.min(2, Math.max(0.5, Math.min(VW / bw, VH / bh)));
    setZoom(Math.round(z * 100) / 100);
    setPan({ x: VW / 2 - (x1 + bw / 2) * z, y: VH / 2 - (y1 + bh / 2) * z });
  };
  const nudge = (dx: number, dy: number) => {
    if (sel.length === 0) return;
    commit(els.map((e) => (sel.includes(e.id) ? shiftEl(e, dx, dy) : e)));
  };

  // Client coords → canvas coords, honouring letterbox, zoom AND pan.
  const toCanvas = (cx: number, cy: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0, s: 1 };
    const r = svg.getBoundingClientRect();
    const s = Math.min(r.width / VW, r.height / VH) || 1;
    const ox = (r.width - VW * s) / 2;
    const oy = (r.height - VH * s) / 2;
    return {
      x: ((cx - r.left - ox) / s - pan.x) / zoom,
      y: ((cy - r.top - oy) / s - pan.y) / zoom,
      s,
    };
  };

  const startDrag = (ev: RPointerEvent, id: string, mode: "move" | "resize") => {
    const el = byId.get(id);
    if (!el) return;
    // BEH-05 — a group member drags (and selects) its whole group; the
    // setSel queued by onElDown is stale in this tick, so expand here too.
    const grp = el.groupId !== undefined ? els.filter((x) => x.groupId === el.groupId).map((x) => x.id) : null;
    const ids = mode === "resize" ? [id] : sel.includes(id) ? sel : grp ?? [id];
    if (mode === "resize" || !sel.includes(id)) setSel(grp ?? [id]);
    const p = toCanvas(ev.clientX, ev.clientY);
    if (mode === "move") setPast((pp) => [...pp.slice(-19), els]);
    const origs: Record<string, WbElement> = {};
    for (const i of ids) {
      const o = byId.get(i);
      if (o) origs[i] = o;
    }
    setDrag({ ids, mode, sx: p.x, sy: p.y, origs });
    (ev.currentTarget as Element).setPointerCapture?.(ev.pointerId);
  };
  const onMove = (ev: RPointerEvent) => {
    const p = toCanvas(ev.clientX, ev.clientY);
    if (panDrag) {
      setPan({
        x: panDrag.px + (ev.clientX - panDrag.sx) / panDrag.s,
        y: panDrag.py + (ev.clientY - panDrag.sy) / panDrag.s,
      });
      return;
    }
    if (draft) {
      if (draft.mode === "draw") {
        const n = draft.pts.length;
        if (n >= 2 && Math.hypot(p.x - draft.pts[n - 2]!, p.y - draft.pts[n - 1]!) < 3) return;
        setDraft({ mode: "draw", pts: [...draft.pts, p.x, p.y] });
      } else {
        setDraft({ ...draft, x1: p.x, y1: p.y });
      }
      return;
    }
    if (tool === "laser") {
      setLaserPts((pts) => {
        const n = pts.length;
        if (n >= 2 && Math.hypot(p.x - pts[n - 2]!, p.y - pts[n - 1]!) < 3) return pts;
        if (laserT.current) clearTimeout(laserT.current);
        laserT.current = setTimeout(() => setLaserPts([]), 900);
        return [...pts, p.x, p.y];
      });
      return;
    }
    if (!drag) return;
    if (drag.mode === "move") {
      const dx = p.x - drag.sx;
      const dy = p.y - drag.sy;
      onPatch(els.map((e) => (drag.ids.includes(e.id) ? shiftEl(e, dx, dy) : e)));
    } else {
      const id = drag.ids[0]!;
      const o = drag.origs[id];
      if (!o) return;
      onPatch(els.map((e) => (e.id === id
        ? {
          ...e,
          w: Math.max(40, Math.round(o.w + (p.x - drag.sx))),
          h: Math.max(30, Math.round(o.h + (p.y - drag.sy))),
        }
        : e)));
    }
  };
  const endPointer = (ev: RPointerEvent) => {
    if (panDrag) { setPanDrag(null); return; }
    if (draft) { commitDraft(draft); setDraft(null); return; }
    // CMP-67 — snap-to-objects: on release, align the dragged element (and
    // its whole group, keeping the drag coherent) to other elements' edges
    // and centres within 8 px.
    if (drag !== null && drag.mode === "move" && snap) {
      const p = toCanvas(ev.clientX, ev.clientY);
      const o = drag.origs[drag.ids[0]!];
      if (o !== undefined) {
        const nx = o.x + (p.x - drag.sx);
        const ny = o.y + (p.y - drag.sy);
        const xs: number[] = [];
        const ys: number[] = [];
        for (const e of els) {
          if (drag.ids.includes(e.id) || e.kind === "connector") continue;
          xs.push(e.x, e.x + e.w / 2, e.x + e.w);
          ys.push(e.y, e.y + e.h / 2, e.y + e.h);
        }
        const best = (v: number, cs: number[]) => {
          let bv = v;
          let bd = 8;
          for (const c of cs) { const d = Math.abs(v - c); if (d < bd) { bd = d; bv = c; } }
          return bv;
        };
        const dx = best(nx, xs) - nx;
        const dy = best(ny, ys) - ny;
        if (dx !== 0 || dy !== 0) {
          const ids = drag.ids;
          onPatch(els.map((e) => (ids.includes(e.id) ? { ...e, x: e.x + dx, y: e.y + dy } : e)));
        }
      }
    }
    setDrag(null);
  };

  const commitDraft = (d: Draft) => {
    const finish = (el: WbElement) => {
      commit([...els, el]);
      setSel([el.id]);
      if (!keepActive) setTool("select");
    };
    if (d.mode === "box") {
      const b = boxOf(d);
      // A click (no drag) places a default-sized element — Excalidraw does the
      // same, and it keeps the journey probes deterministic.
      const tiny = b.w < 24 || b.h < 24;
      const x = tiny ? placeRef.current.x : b.x;
      const y = tiny ? placeRef.current.y : b.y;
      const w = tiny ? 160 : Math.round(b.w);
      const h = tiny ? 100 : Math.round(b.h);
      if (d.tool === "frame") {
        finish({ id: newId(), kind: "frame", x, y, w, h, text: "" });
      } else {
        finish({
          id: newId(),
          kind: "shape",
          shape: d.tool === "diamond" ? "diamond" : d.tool === "ellipse" ? "ellipse" : "rect",
          x, y, w, h,
        });
      }
      return;
    }
    if (d.mode === "conn") {
      if (Math.hypot(d.x1 - d.x0, d.y1 - d.y0) < 12) return; // a click, not a stroke
      finish({ id: newId(), kind: "connector", x: d.x0, y: d.y0, w: 0, h: 0, x2: d.x1, y2: d.y1, arrow: d.arrow });
      return;
    }
    if (d.mode === "draw") {
      if (d.pts.length < 4) return;
      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      for (let i = 0; i + 1 < d.pts.length; i += 2) {
        const px = d.pts[i]!;
        const py = d.pts[i + 1]!;
        minX = Math.min(minX, px); maxX = Math.max(maxX, px);
        minY = Math.min(minY, py); maxY = Math.max(maxY, py);
      }
      finish({ id: newId(), kind: "draw", x: minX, y: minY, w: maxX - minX, h: maxY - minY, points: d.pts });
      return;
    }
    // lasso — select every element whose centre falls inside the loop box
    const b = boxOf(d);
    setSel(els.filter((e) => {
      const cx = e.x + e.w / 2;
      const cy = e.y + e.h / 2;
      return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
    }).map((e) => e.id));
  };

  const onElDown = (ev: RPointerEvent, id: string) => {
    // CMP-67 follow-up — interacting with an element dismisses the context
    // menu, matching the canvas background's onPointerDown: the element path
    // stops propagation, so the wrapper handler never fires for it.
    setCtx(null);
    if (tool === "select") {
      ev.stopPropagation();
      if (ev.shiftKey) {
        setSel(sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id]);
        return;
      }
      startDrag(ev, id, "move");
      return;
    }
    if (tool === "eraser") {
      ev.stopPropagation();
      commit(els.filter((e) => e.id !== id));
      setSel(sel.filter((s) => s !== id));
      return;
    }
    // hand / shape / draw tools bubble to the canvas (pan, draft, place)
  };

  const onCanvasDown = (ev: RPointerEvent) => {
    if (ev.button !== 0) return;
    const p = toCanvas(ev.clientX, ev.clientY);
    if (tool === "hand") {
      const svg = svgRef.current;
      if (!svg) return;
      setPanDrag({ sx: ev.clientX, sy: ev.clientY, px: pan.x, py: pan.y, s: p.s });
      svg.setPointerCapture(ev.pointerId);
      return;
    }
    if (tool === "select") { setSel([]); return; }
    if (tool === "eraser" || tool === "laser") return;
    placeRef.current = { x: p.x, y: p.y };
    svgRef.current?.setPointerCapture(ev.pointerId);
    if (tool === "text") {
      const id = newId();
      commit([...els, { id, kind: "text", x: p.x, y: p.y, w: 200, h: 36, text: "" }]);
      setSel([id]);
      // The click's own default action focuses the click target after this
      // flush — a textarea mounted now would be blurred (and instantly
      // committed) before the user ever typed. Open the editor once the
      // click settles.
      requestAnimationFrame(() => setEditingId(id));
      if (!keepActive) setTool("select");
      return;
    }
    if (tool === "image") { fileRef.current?.click(); return; }
    if (tool === "rect" || tool === "diamond" || tool === "ellipse" || tool === "frame") {
      setDraft({ mode: "box", tool, x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      return;
    }
    if (tool === "arrow" || tool === "line") {
      setDraft({ mode: "conn", arrow: tool === "arrow", x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      return;
    }
    if (tool === "draw") { setDraft({ mode: "draw", pts: [p.x, p.y] }); return; }
    if (tool === "lasso") setDraft({ mode: "lasso", x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };

  const onFile = (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0];
    ev.target.value = "";
    if (!f) return;
    if (f.size > 100 * 1024 * 1024) { setToolErr("Image exceeds the 100 MB limit"); return; }
    if (els.filter((e) => e.kind === "image").length >= 50) { setToolErr("A whiteboard holds up to 50 images"); return; }
    const rd = new FileReader();
    rd.onload = () => {
      const src = String(rd.result ?? "");
      const img = new Image();
      img.onload = () => {
        const nw = img.naturalWidth || 1;
        const nh = img.naturalHeight || 1;
        const s = Math.min(320 / nw, 240 / nh);
        const id = newId();
        commit([...els, {
          id,
          kind: "image",
          src,
          x: placeRef.current.x,
          y: placeRef.current.y,
          w: Math.max(40, Math.round(nw * s)),
          h: Math.max(30, Math.round(nh * s)),
        }]);
        setSel([id]);
        if (!keepActive) setTool("select");
      };
      img.onerror = () => setToolErr("That image could not be read");
      img.src = src;
    };
    rd.readAsDataURL(f);
  };

  const commitText = (id: string, v: string) => {
    setEditingId(null);
    const el = byId.get(id);
    if (el && (el.text ?? "") === v) return;
    commit(els.map((e) => (e.id === id ? { ...e, text: v } : e)));
  };

  // Keyboard path: Esc / ⌘W close, ⌘Z / ⇧⌘Z undo-redo, ⌘' grid, tool
  // shortcuts, ⌘A/⌘D/⌘C/⌘V/⌘X clipboard, ⌘G/⇧⌘G group, ⌘]/⌘[ arrange,
  // Delete removes, arrows nudge the selection. The listener registers once
  // per `open` and reads through a ref: App's own window keydown handler
  // setStates on Escape, and React flushes discrete events synchronously — a
  // per-render re-register would have this listener removed mid-dispatch.
  const onKeyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  onKeyRef.current = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    // CMP-53 — the inspector's inputs type digits and URLs; the tool keys
    // and arrange shortcuts must not fire while a field has focus.
    const tgt = e.target instanceof HTMLElement ? e.target : null;
    if (tgt !== null && (tgt.tagName === "INPUT" || tgt.tagName === "TEXTAREA" || tgt.isContentEditable)) return;
    if (e.key === "Escape" && ctx !== null) { setCtx(null); return; }
    if (e.key === "Escape" && zen) { setZen(false); return; }
    if (e.key === "Escape" && finding) { setFinding(false); return; }
    if (e.key === "Escape") { onClose(); return; }
    if ((e.metaKey || e.ctrlKey) && k === "w") { e.preventDefault(); onClose(); return; }
    if ((e.metaKey || e.ctrlKey) && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if ((e.metaKey || e.ctrlKey) && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
    if ((e.metaKey || e.ctrlKey) && k === "'") { e.preventDefault(); setGrid((g) => !g); return; }
    if (editingId !== null) return;
    // BEH-05 — arrange, group and the clipboard operate on the selection.
    if ((e.metaKey || e.ctrlKey) && k === "a") { e.preventDefault(); setSel(els.map((x) => x.id)); return; }
    if ((e.metaKey || e.ctrlKey) && k === "d") { e.preventDefault(); dupSel(); return; }
    if ((e.metaKey || e.ctrlKey) && k === "c") { e.preventDefault(); copySel(); return; }
    if ((e.metaKey || e.ctrlKey) && k === "v") { e.preventDefault(); pasteClip(); return; }
    if ((e.metaKey || e.ctrlKey) && k === "x") { e.preventDefault(); cutSel(); return; }
    if ((e.metaKey || e.ctrlKey) && k === "g") { e.preventDefault(); if (e.shiftKey) ungroupSel(); else groupSel(); return; }
    if ((e.metaKey || e.ctrlKey) && (k === "]" || k === "[")) {
      e.preventDefault();
      reorderSel(e.altKey ? (k === "]" ? "front" : "back") : k === "]" ? "fwd" : "bwd");
      return;
    }
    // CMP-53 — ⌥/ toggles the properties inspector (craft's context-menu
    // Properties entry); it works with or without a selection.
    if (e.altKey && !e.metaKey && !e.ctrlKey && e.key === "/") {
      e.preventDefault();
      setInspector((v) => !v);
      return;
    }
    // CMP-67 — ⌥S toggles snap-to-objects, ⌥Z toggles zen mode (the menu
    // rows mirror both; e.code keeps the shortcut alive under Option's
    // layout characters on macOS).
    if (e.altKey && !e.metaKey && !e.ctrlKey && (e.code === "KeyS" || k === "s")) { e.preventDefault(); setSnap((v) => !v); return; }
    if (e.altKey && !e.metaKey && !e.ctrlKey && (e.code === "KeyZ" || k === "z")) { e.preventDefault(); setZen((v) => !v); return; }
    // CMP-54 — ⌘F opens find-on-canvas.
    if ((e.metaKey || e.ctrlKey) && k === "f" && !e.shiftKey) {
      e.preventDefault();
      setFinding(true);
      setMenu(false);
      return;
    }
    if (!e.metaKey && !e.ctrlKey && !e.altKey) {
      const tk = TOOL_KEYS[k];
      if (tk) { e.preventDefault(); setTool(tk); return; }
    }
    if ((e.key === "Delete" || e.key === "Backspace") && sel.length > 0) { e.preventDefault(); delSel(); return; }
    // FEAT-38 — ⌘↑↓ grows a flowchart from the selection (the canvas hint
    // advertises it); bare arrows keep nudging.
    if ((e.metaKey || e.ctrlKey) && (e.key === "ArrowDown" || e.key === "ArrowUp") && sel.length > 0) {
      e.preventDefault();
      growFlow(e.key === "ArrowDown" ? "down" : "up");
      return;
    }
    if (sel.length > 0 && e.key.startsWith("Arrow")) {
      e.preventDefault();
      nudge(
        e.key === "ArrowLeft" ? -10 : e.key === "ArrowRight" ? 10 : 0,
        e.key === "ArrowUp" ? -10 : e.key === "ArrowDown" ? 10 : 0,
      );
    }
  };
  useEffect(() => {
    if (!open) return;
    const listener = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [open]);

  const dangling = els.filter(
    (e) => e.kind === "connector" && e.x2 === undefined && (!byId.has(e.from ?? "") || !byId.has(e.to ?? "")),
  );
  const editingEl = editingId !== null ? byId.get(editingId) : undefined;

  return (
    <AnimatePresence>
      {open && block ? (
        <motion.div
          className="modal-scrim wb-scrim"
          data-testid="wb-scrim"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15, ease: EASE }}
        >
          <motion.div
            className={"modal wb-editor" + (zen ? " zen" : "")}
            data-testid="wb-editor"
            role="dialog"
            aria-label="Whiteboard editor"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2, ease: EASE }}
          >
            <div className="wb-titlebar">
              <button
                type="button"
                className="btn wb-menu-btn"
                data-testid="wb-menu-btn"
                aria-label="Canvas menu"
                aria-expanded={menu}
                title="Canvas menu"
                onClick={() => setMenu(!menu)}
              >
                ☰
              </button>
              {menu ? (
                <div className="wb-menu-pop" data-testid="wb-menu-pop" role="menu" aria-label="Canvas menu">
                  <button type="button" className="wb-menu-row" role="menuitem" data-testid="wb-menu-find" onClick={() => { setMenu(false); setFinding(true); }}>
                    <span className="wb-menu-ico" aria-hidden>🔍</span> Find on canvas <kbd>⌘F</kbd>
                  </button>
                  <button type="button" className="wb-menu-row" role="menuitem" data-testid="wb-menu-help" onClick={() => { setMenu(false); setHelp(true); }}>
                    <span className="wb-menu-ico" aria-hidden>💡</span> Help <kbd>?</kbd>
                  </button>
                  <button type="button" className="wb-menu-row" role="menuitem" data-testid="wb-menu-reset" onClick={() => { commit([]); setSel([]); setMenu(false); }}>
                    <span className="wb-menu-ico" aria-hidden>↺</span> Reset the canvas
                  </button>
                  <div className="wb-pop-label">Canvas background</div>
                  <div className="wb-bg-strip">
                    <button
                      type="button"
                      className={"wb-bg-swatch" + (bg === undefined ? " on" : "")}
                      data-testid="wb-bg-default"
                      aria-label="Default canvas background"
                      title="Default"
                      style={{ background: "var(--paper)" }}
                      onClick={() => setBg(undefined)}
                    />
                    {BG_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={"wb-bg-swatch" + (bg === c ? " on" : "")}
                        data-testid={"wb-bg-" + c.slice(1)}
                        aria-label={"Canvas background " + c}
                        style={{ background: c }}
                        onClick={() => setBg(c)}
                      />
                    ))}
                    <span className="wb-bg-div" aria-hidden />
                    <input
                      type="color"
                      className="wb-swatch-custom"
                      data-testid="wb-bg-custom"
                      aria-label="Custom canvas background"
                      value={bg ?? "#405877"}
                      onChange={(ev) => setBg(ev.target.value)}
                    />
                  </div>
                </div>
              ) : null}
              <span className="wb-title">🧠 Whiteboard</span>
              <span className="wb-count" data-testid="wb-count">
                {els.length} element{els.length === 1 ? "" : "s"}
              </span>
              <button
                type="button"
                className="btn"
                data-testid="wb-close"
                aria-label="Close whiteboard editor"
                onClick={onClose}
              >
                ✕
              </button>
            </div>
            {toolErr || dangling.length > 0 ? (
              <div className="wb-error" data-testid="wb-error" role="alert">
                {toolErr ??
                  `⚠ ${dangling.length} connector${dangling.length === 1 ? "" : "s"} missing an endpoint — delete or reconnect it`}
              </div>
            ) : null}
            <div
              className={finding ? "wb-stage finding" : "wb-stage"}
              data-testid="wb-stage"
              onContextMenu={(ev) => {
                ev.preventDefault();
                // CMP-67 — right-click anywhere on the stage opens the context
                // menu at the click point; right-clicking an unselected element
                // selects it first (a selected group keeps its selection).
                const host = ev.currentTarget as HTMLElement;
                const r = host.getBoundingClientRect();
                const rows = sel.length > 0 ? 8 : 6;
                const h = rows * 32 + 28;
                const x = Math.max(4, Math.min(ev.clientX - r.left, r.width - 205));
                const y = Math.max(4, Math.min(ev.clientY - r.top, r.height - h));
                const hit = (ev.target as Element).closest?.("[data-testid^='wb-el-']");
                const hid = hit?.getAttribute("data-testid")?.slice(6);
                if (hid !== undefined && hid !== null && !sel.includes(hid)) setSel([hid]);
                setMenu(false);
                setCtx({ x, y });
              }}
              onPointerDown={() => setCtx(null)}
            >
              <svg
                ref={svgRef}
                className={"wb-canvas tool-" + tool + (panDrag ? " panning" : "")}
                data-testid="wb-canvas"
                style={bg !== undefined ? { background: bg } : undefined}
                viewBox={`0 0 ${VW} ${VH}`}
                role="application"
                aria-label="Whiteboard canvas"
                onPointerDown={onCanvasDown}
                onPointerMove={onMove}
                onPointerUp={endPointer}
                onPointerLeave={endPointer}
                onWheel={(e) => setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }))}
              >
                <defs>
                  <pattern id="wb-dots" width={gridStep} height={gridStep} patternUnits="userSpaceOnUse">
                    <circle className="wb-dot" cx="2" cy="2" r="1.5" />
                  </pattern>
                  <marker
                    id="wb-arrowhead"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="7"
                    markerHeight="7"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" className="wb-arrowhead" />
                  </marker>
                  {/* CMP-53 — hand-drawn sloppiness: turbulence displacement
                      filters, one per level above architect (the crisp default). */}
                  <filter id="wb-rough-1" x="-8%" y="-8%" width="116%" height="116%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves={2} seed={7} result="n1" />
                    <feDisplacementMap in="SourceGraphic" in2="n1" scale={1.8} xChannelSelector="R" yChannelSelector="G" />
                  </filter>
                  <filter id="wb-rough-2" x="-8%" y="-8%" width="116%" height="116%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves={2} seed={13} result="n2" />
                    <feDisplacementMap in="SourceGraphic" in2="n2" scale={3.6} xChannelSelector="R" yChannelSelector="G" />
                  </filter>
                </defs>
                {grid ? <rect width={VW} height={VH} fill="url(#wb-dots)" /> : null}
                <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
                  {els.map((e) => {
                    if (e.kind !== "connector") return null;
                    const a = byId.get(e.from ?? "");
                    const b = byId.get(e.to ?? "");
                    // Anchored connectors follow their endpoints; free ones
                    // (x2/y2) render their own stroke; legacy dangling lines
                    // fall back to their own coordinates so they stay
                    // selectable and deletable — the error banner explains
                    // the broken endpoint. Excalidraw does the same.
                    let ax: number; let ay: number; let bx: number; let by: number;
                    if (a && b) {
                      ax = a.x + a.w / 2; ay = a.y + a.h / 2;
                      bx = b.x + b.w / 2; by = b.y + b.h / 2;
                    } else if (e.x2 !== undefined && e.y2 !== undefined) {
                      ax = e.x; ay = e.y; bx = e.x2; by = e.y2;
                    } else {
                      ax = e.x; ay = e.y;
                      bx = e.x + (e.w > 0 ? e.w : 120);
                      by = e.y + (e.h > 0 ? e.h : 60);
                    }
                    return (
                      <line
                        key={e.id}
                        data-testid={"wb-el-" + e.id}
                        className={"wb-link" + (sel.includes(e.id) ? " wb-sel" : "")}
                        onPointerDown={(ev) => onElDown(ev, e.id)}
                        x1={ax}
                        y1={ay}
                        x2={bx}
                        y2={by}
                        markerEnd={e.arrow ? "url(#wb-arrowhead)" : undefined}
                        stroke={e.stroke}
                        strokeWidth={e.strokeWidth}
                        strokeDasharray={e.strokeStyle === "dashed" ? "10 6" : e.strokeStyle === "dotted" ? "2 5" : undefined}
                        opacity={e.opacity !== undefined ? e.opacity / 100 : undefined}
                        filter={e.sloppiness === "artist" ? "url(#wb-rough-1)" : e.sloppiness === "cartoonist" ? "url(#wb-rough-2)" : undefined}
                      />
                    );
                  })}
                  {els.map((e) => {
                    if (e.kind === "connector") return null;
                    const isSel = sel.includes(e.id);
                    const editable = e.kind !== "draw" && e.kind !== "image";
                    return (
                      <g
                        key={e.id}
                        data-testid={"wb-el-" + e.id}
                        className={
                          (e.kind === "shape" ? "wb-shape"
                            : e.kind === "note" ? "wb-note"
                              : e.kind === "frame" ? "wb-frame-g"
                                : e.kind === "draw" ? "wb-draw"
                                  : e.kind === "text" ? "wb-text"
                                    : "wb-image") +
                          (isSel ? " wb-sel" : "") +
                          (drag?.ids.includes(e.id) ? " wb-dragging" : "")
                        }
                        tabIndex={0}
                        role="button"
                        aria-label={
                          (e.text ? e.text + " — " : "") + e.kind +
                          (editable ? ", double-click to edit text" : "")
                        }
                        onPointerDown={(ev) => onElDown(ev, e.id)}
                        onDoubleClick={editable ? () => setEditingId(e.id) : undefined}
                        transform={e.rotation !== undefined && e.rotation !== 0 ? `rotate(${e.rotation} ${e.x + e.w / 2} ${e.y + e.h / 2})` : undefined}
                        opacity={e.opacity !== undefined ? e.opacity / 100 : undefined}
                        filter={e.sloppiness === "artist" ? "url(#wb-rough-1)" : e.sloppiness === "cartoonist" ? "url(#wb-rough-2)" : undefined}
                      >
                        {elBody(e)}
                        {e.link !== undefined ? (
                          <text className="wb-link-badge" x={e.x + e.w - 18} y={e.y - 6} fontSize={12} aria-hidden="true">🔗</text>
                        ) : null}
                        {isSel && sel.length === 1 && e.kind !== "draw" ? (
                          <rect
                            className="wb-resize"
                            data-testid={"wb-resize-" + e.id}
                            x={e.x + e.w - 9}
                            y={e.y + e.h - 9}
                            width={14}
                            height={14}
                            rx={3}
                            onPointerDown={(ev) => {
                              ev.stopPropagation();
                              startDrag(ev, e.id, "resize");
                            }}
                          />
                        ) : null}
                      </g>
                    );
                  })}
                  {draft?.mode === "box"
                    ? draft.tool === "diamond"
                      ? <polygon className="wb-draft" points={diamondPts(boxOf(draft))} />
                      : draft.tool === "ellipse"
                        ? (
                          <ellipse
                            className="wb-draft"
                            cx={boxOf(draft).x + boxOf(draft).w / 2}
                            cy={boxOf(draft).y + boxOf(draft).h / 2}
                            rx={boxOf(draft).w / 2}
                            ry={boxOf(draft).h / 2}
                          />
                        )
                        : (
                          <rect
                            className="wb-draft"
                            x={boxOf(draft).x}
                            y={boxOf(draft).y}
                            width={boxOf(draft).w}
                            height={boxOf(draft).h}
                            rx={draft.tool === "frame" ? 6 : 2}
                          />
                        )
                    : null}
                  {draft?.mode === "conn"
                    ? (
                      <line
                        className="wb-draft"
                        x1={draft.x0}
                        y1={draft.y0}
                        x2={draft.x1}
                        y2={draft.y1}
                        markerEnd={draft.arrow ? "url(#wb-arrowhead)" : undefined}
                      />
                    )
                    : null}
                  {draft?.mode === "draw"
                    ? (
                      <polyline
                        className="wb-draft-stroke"
                        points={ptsToStr(draft.pts)}
                        fill="none"
                        strokeLinecap="round"
                      />
                    )
                    : null}
                  {draft?.mode === "lasso"
                    ? (
                      <rect
                        className="wb-draft"
                        x={boxOf(draft).x}
                        y={boxOf(draft).y}
                        width={boxOf(draft).w}
                        height={boxOf(draft).h}
                      />
                    )
                    : null}
                  {laserPts.length > 1
                    ? (
                      <polyline
                        className="wb-laser"
                        points={ptsToStr(laserPts)}
                        fill="none"
                        strokeLinecap="round"
                      />
                    )
                    : null}
                  {editingEl && editingEl.kind !== "connector" ? (
                    <foreignObject
                      x={editingEl.x}
                      y={editingEl.y}
                      width={editingEl.w}
                      height={editingEl.h}
                    >
                      <textarea
                        data-testid="wb-text"
                        autoFocus
                        defaultValue={editingEl.text ?? ""}
                        onBlur={(ev) => commitText(editingEl.id, ev.currentTarget.value)}
                        onKeyDown={(ev) => {
                          if (ev.key === "Enter" && !ev.shiftKey) {
                            ev.preventDefault();
                            commitText(editingEl.id, ev.currentTarget.value);
                          }
                        }}
                      />
                    </foreignObject>
                  ) : null}
                </g>
              </svg>
              {els.length === 0 ? (
                <div className="wb-empty" data-testid="wb-empty">
                  <p>Tap to start whiteboard</p>
                  {/* SCR-21: the canvas hint — pan is a direct manipulation. */}
                  <p className="wb-empty-hint">To move canvas, hold Scroll wheel or Space while dragging, or use the hand tool</p>
                  <button
                    type="button"
                    className="btn"
                    data-testid="wb-empty-add"
                    onClick={() => add("note")}
                  >
                    ＋ first note
                  </button>
                </div>
              ) : null}
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="wb-file"
                data-testid="wb-file"
                tabIndex={-1}
                aria-hidden
                onChange={onFile}
              />
              <div className="wb-toolbar" data-testid="wb-toolbar" role="toolbar" aria-label="Whiteboard tools">
                <div className="wb-tools" role="radiogroup" aria-label="Shapes">
                  {TOOLS.map((t) => (
                    <button
                      key={t.tool}
                      type="button"
                      role="radio"
                      aria-checked={tool === t.tool}
                      className={"wb-tool" + (tool === t.tool ? " on" : "")}
                      data-testid={"wb-tool-" + t.tool}
                      aria-label={t.label}
                      title={t.label + " (" + t.badge + ")"}
                      onClick={() => { setTool(t.tool); setMore(false); }}
                    >
                      <span className="wb-ico" aria-hidden>{t.ico}</span>
                      <span className="wb-badge" aria-hidden>{t.badge}</span>
                    </button>
                  ))}
                </div>
                <div className="wb-more-wrap">
                  <button
                    type="button"
                    className={"wb-tool wb-more" + (more ? " on" : "")}
                    data-testid="wb-more"
                    aria-label="More tools"
                    aria-expanded={more}
                    title="More tools"
                    onClick={() => setMore(!more)}
                  >
                    ⋯
                  </button>
                  {more ? (
                    <div className="wb-more-pop" data-testid="wb-more-pop" role="group" aria-label="More tools">
                      {MORE_TOOLS.map((t) => (
                        <button
                          key={t.tool}
                          type="button"
                          role="radio"
                          aria-checked={tool === t.tool}
                          className={"wb-tool-pop" + (tool === t.tool ? " on" : "")}
                          data-testid={"wb-tool-" + t.tool}
                          aria-label={t.label}
                          onClick={() => { setTool(t.tool); setMore(false); }}
                        >
                          <span className="wb-ico" aria-hidden>{t.ico}</span>
                          <span className="wb-pop-label">{t.label}</span>
                          <span className="wb-badge" aria-hidden>{t.badge}</span>
                        </button>
                      ))}
                      <label className="wb-keep">
                        <input
                          type="checkbox"
                          data-testid="wb-keep"
                          checked={keepActive}
                          onChange={(ev) => setKeepActive(ev.currentTarget.checked)}
                        />
                        Keep selected tool active after drawing
                      </label>
                      {/* BEH-05 — the same arrange/group surface the shortcuts
                          expose (CMP-67 adds the right-click menu). */}
                      <div className="wb-pop-sep">Arrange</div>
                      {[
                        { tid: "wb-front", label: "Bring to front", sc: "⌘⌥]", fn: () => reorderSel("front") },
                        { tid: "wb-fwd", label: "Bring forward", sc: "⌘]", fn: () => reorderSel("fwd") },
                        { tid: "wb-bwd", label: "Send backward", sc: "⌘[", fn: () => reorderSel("bwd") },
                        { tid: "wb-back", label: "Send to back", sc: "⌘⌥[", fn: () => reorderSel("back") },
                      ].map((a) => (
                        <button key={a.tid} type="button" className="wb-tool-pop" data-testid={a.tid} aria-label={a.label + " " + a.sc} title={a.label + " " + a.sc} onClick={() => { a.fn(); setMore(false); }}>
                          <span className="wb-pop-label">{a.label}</span>
                          <span className="wb-badge" aria-hidden>{a.sc}</span>
                        </button>
                      ))}
                      <div className="wb-pop-sep">Group</div>
                      <button type="button" className="wb-tool-pop" data-testid="wb-group" aria-label="Group selection ⌘G" title="Group selection ⌘G" disabled={sel.length < 2} onClick={() => { groupSel(); setMore(false); }}>
                        <span className="wb-pop-label">Group</span>
                        <span className="wb-badge" aria-hidden>⌘G</span>
                      </button>
                      <button type="button" className="wb-tool-pop" data-testid="wb-ungroup" aria-label="Ungroup selection ⇧⌘G" title="Ungroup selection ⇧⌘G" disabled={sel.length === 0} onClick={() => { ungroupSel(); setMore(false); }}>
                        <span className="wb-pop-label">Ungroup</span>
                        <span className="wb-badge" aria-hidden>⇧⌘G</span>
                      </button>
                      {/* FEAT-38 — Generate: mermaid text becomes shapes;
                          the row expands an inline source panel (the sweeps
                          show the expand chevron). The section header sits
                          above the row, like the Arrange/Group headers. */}
                      <div className="wb-pop-sep">Generate</div>
                      <button
                        type="button"
                        className="wb-tool-pop"
                        data-testid="wb-gen"
                        aria-expanded={genOpen}
                        onClick={() => setGenOpen(!genOpen)}
                      >
                        <span className="wb-pop-label">Mermaid to Excalidraw</span>
                        <span className={"wb-chev" + (genOpen ? " open" : "")} aria-hidden>›</span>
                      </button>
                      {genOpen ? (
                        <div className="wb-gen-pop" data-testid="wb-gen-pop">
                          <textarea
                            className="wb-gen-field"
                            data-testid="wb-gen-field"
                            aria-label="Mermaid flowchart source"
                            rows={3}
                            placeholder={"graph TD;\nA[Start] --> B[Ship it]"}
                            value={genSrc}
                            onChange={(ev) => setGenSrc(ev.currentTarget.value)}
                            onKeyDown={(ev) => {
                              if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) {
                                ev.preventDefault();
                                generateMermaid(genSrc);
                              } else if (ev.key === "Escape") {
                                setGenOpen(false);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="wb-gen-run"
                            data-testid="wb-gen-run"
                            disabled={genSrc.trim().length === 0}
                            onClick={() => generateMermaid(genSrc)}
                          >
                            Generate
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="wb-canvas-actions" data-testid="wb-canvas-actions" role="group" aria-label="Canvas actions">
                <button type="button" className="btn" data-testid="wb-grid" aria-label="Toggle grid" aria-pressed={grid} title="Toggle grid ⌘'" onClick={() => setGrid((g) => !g)}>
                  ▦
                </button>
                <button type="button" className="btn" data-testid="wb-zoom-out" aria-label="Zoom out" onClick={() => zoomBy(-0.25)}>
                  −
                </button>
                <button
                  type="button"
                  className="btn wb-zoom"
                  data-testid="wb-zoom"
                  aria-label={"Fit content in view, currently " + Math.round(zoom * 100) + "%"}
                  onClick={resetView}
                >
                  <span aria-live="polite">{Math.round(zoom * 100)}%</span>
                </button>
                <button type="button" className="btn" data-testid="wb-zoom-in" aria-label="Zoom in" onClick={() => zoomBy(0.25)}>
                  ＋
                </button>
                <span className="wb-sep" aria-hidden />
                <button type="button" className="btn" data-testid="wb-undo" disabled={past.length === 0} aria-label="Undo" onClick={undo}>
                  ↶
                </button>
                <button type="button" className="btn" data-testid="wb-redo" disabled={future.length === 0} aria-label="Redo" onClick={redo}>
                  ↷
                </button>
                <span className="wb-sep" aria-hidden />
                <button type="button" className="btn" data-testid="wb-del" disabled={sel.length === 0} aria-label="Delete selection" onClick={delSel}>
                  ⌫
                </button>
                <span className="wb-sep" aria-hidden />
                <div className="wb-more-wrap">
                  {exportOpen ? (
                    <div className="wb-more-pop wb-export-pop" data-testid="wb-export-pop" role="menu">
                      <button type="button" className="wb-tool-pop" data-testid="wb-export-png" onClick={exportPng}>
                        <span className="wb-pop-label">Export PNG</span>
                        <span aria-hidden>⤓</span>
                      </button>
                      <button type="button" className="wb-tool-pop" data-testid="wb-export-svg" onClick={exportSvg}>
                        <span className="wb-pop-label">Export SVG</span>
                        <span aria-hidden>⤓</span>
                      </button>
                    </div>
                  ) : null}
                  <button type="button" className="btn" data-testid="wb-export" aria-label="Export board" aria-expanded={exportOpen} onClick={() => setExportOpen(!exportOpen)}>
                    ⤓
                  </button>
                </div>
              </div>
              {/* CMP-53 — left properties panel: styles the selection. Craft
                docks it over the canvas edge; it appears with ≥1 selection
                and every control patches the whole selection in one commit. */}
            {sel.length > 0 ? (
              <div className="wb-props" data-testid="wb-props" role="group" aria-label="Selected shape actions">
                <div className="wb-pop-sep">Stroke</div>
                <div className="wb-sw-row">
                  {STROKES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={"wb-swatch" + (selFirst?.stroke === c ? " on" : "")}
                      style={{ background: c }}
                      data-testid={"wb-stroke-" + c.slice(1)}
                      aria-label={"Stroke " + c}
                      title={"Stroke " + c}
                      onClick={() => patchSel((el) => ({ ...el, stroke: c }))}
                    />
                  ))}
                  <label className="wb-swatch-custom" title="Custom stroke colour">
                    <input
                      type="color"
                      data-testid="wb-stroke-custom"
                      aria-label="Custom stroke colour"
                      defaultValue="#1e1e1e"
                      onChange={(ev) => patchSel((el) => ({ ...el, stroke: ev.target.value }))}
                    />
                  </label>
                </div>
                <div className="wb-pop-sep">Background</div>
                <div className="wb-sw-row">
                  <button
                    type="button"
                    className={"wb-swatch wb-swatch-none" + (selFirst?.fill === undefined || selFirst?.fill === "none" ? " on" : "")}
                    data-testid="wb-fill-none"
                    aria-label="Transparent background"
                    title="Transparent"
                    onClick={() => patchSel((el) => ({ ...el, fill: "none" }))}
                  />
                  {FILLS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={"wb-swatch" + (selFirst?.fill === c ? " on" : "")}
                      style={{ background: c }}
                      data-testid={"wb-fill-" + c.slice(1)}
                      aria-label={"Background " + c}
                      title={"Background " + c}
                      onClick={() => patchSel((el) => ({ ...el, fill: c }))}
                    />
                  ))}
                  <label className="wb-swatch-custom" title="Custom background colour">
                    <input
                      type="color"
                      data-testid="wb-fill-custom"
                      aria-label="Custom background colour"
                      defaultValue="#ffc9c9"
                      onChange={(ev) => patchSel((el) => ({ ...el, fill: ev.target.value }))}
                    />
                  </label>
                </div>
                <div className="wb-pop-sep">Stroke width</div>
                <div className="wb-mini-row">
                  {WIDTHS.map(([lab, n]) => (
                    <button
                      key={lab}
                      type="button"
                      className={"wb-mini" + ((selFirst?.strokeWidth ?? 1.5) === n ? " on" : "")}
                      data-testid={"wb-w-" + lab}
                      aria-label={"Stroke " + lab}
                      onClick={() => patchSel((el) => ({ ...el, strokeWidth: n }))}
                    >
                      {lab === "xbold" ? "Extra bold" : lab.charAt(0).toUpperCase() + lab.slice(1)}
                    </button>
                  ))}
                </div>
                <div className="wb-pop-sep">Stroke style</div>
                <div className="wb-mini-row">
                  {(["solid", "dashed", "dotted"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={"wb-mini" + ((selFirst?.strokeStyle ?? "solid") === s ? " on" : "")}
                      data-testid={"wb-style-" + s}
                      aria-label={"Stroke " + s}
                      onClick={() => patchSel((el) => ({ ...el, strokeStyle: s }))}
                    >
                      {s.charAt(0).toUpperCase() + s.slice(1)}
                    </button>
                  ))}
                </div>
                <div className="wb-pop-sep">Sloppiness</div>
                <div className="wb-mini-row">
                  {(["architect", "artist", "cartoonist"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={"wb-mini" + ((selFirst?.sloppiness ?? "architect") === s ? " on" : "")}
                      data-testid={"wb-sloppy-" + s}
                      aria-label={s}
                      onClick={() => patchSel((el) => ({ ...el, sloppiness: s }))}
                    >
                      {s.charAt(0).toUpperCase() + s.slice(1)}
                    </button>
                  ))}
                </div>
                <div className="wb-pop-sep">Edges</div>
                <div className="wb-mini-row">
                  {(["sharp", "round"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={"wb-mini" + ((selFirst?.edges ?? "sharp") === s ? " on" : "")}
                      data-testid={"wb-edges-" + s}
                      aria-label={s + " edges"}
                      onClick={() => patchSel((el) => ({ ...el, edges: s }))}
                    >
                      {s.charAt(0).toUpperCase() + s.slice(1)}
                    </button>
                  ))}
                </div>
                <div className="wb-pop-sep">Opacity</div>
                <input
                  type="range"
                  className="wb-range"
                  data-testid="wb-opacity"
                  min={0}
                  max={100}
                  value={selFirst?.opacity ?? 100}
                  aria-label="Opacity"
                  onChange={(ev) => patchSel((el) => ({ ...el, opacity: Number(ev.target.value) }))}
                />
                <div className="wb-pop-sep">Layers</div>
                <div className="wb-act-row">
                  {(
                    [
                      { tid: "wb-pp-front", label: "Bring to front", sc: "⌘⌥]", fn: "front" },
                      { tid: "wb-pp-fwd", label: "Bring forward", sc: "⌘]", fn: "fwd" },
                      { tid: "wb-pp-bwd", label: "Send backward", sc: "⌘[", fn: "bwd" },
                      { tid: "wb-pp-back", label: "Send to back", sc: "⌘⌥[", fn: "back" },
                    ] as const
                  ).map((a) => (
                    <button
                      key={a.tid}
                      type="button"
                      className="wb-mini"
                      data-testid={a.tid}
                      aria-label={a.label + " " + a.sc}
                      title={a.label + " " + a.sc}
                      onClick={() => reorderSel(a.fn)}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
                <div className="wb-pop-sep">Actions</div>
                <div className="wb-act-row">
                  <button type="button" className="wb-mini" data-testid="wb-pp-dup" aria-label="Duplicate selection" onClick={dupSel}>
                    ⧉ Duplicate
                  </button>
                  <button type="button" className="wb-mini" data-testid="wb-pp-del" aria-label="Delete selection" onClick={delSel}>
                    ⌫ Delete
                  </button>
                  {selFirst?.link !== undefined ? (
                    <span className="wb-link-row" data-testid="wb-link-row">
                      🔗 {selFirst.link}
                      <button type="button" className="wb-mini" data-testid="wb-pp-unlink" aria-label="Remove link" onClick={() => patchSel((el) => ({ ...el, link: undefined }))}>
                        ✕
                      </button>
                    </span>
                  ) : linkAdding ? (
                    <input
                      className="wb-link-input"
                      data-testid="wb-link-input"
                      placeholder="https://…"
                      aria-label="Link URL"
                      autoFocus
                      onKeyDown={(ev) => {
                        ev.stopPropagation();
                        if (ev.key === "Enter") {
                          const v = ev.currentTarget.value.trim();
                          patchSel((el) => (v === "" ? { ...el, link: undefined } : { ...el, link: v }));
                          setLinkAdding(false);
                        } else if (ev.key === "Escape") {
                          setLinkAdding(false);
                        }
                      }}
                      onBlur={(ev) => {
                        const v = ev.currentTarget.value.trim();
                        if (v !== "") patchSel((el) => ({ ...el, link: v }));
                        setLinkAdding(false);
                      }}
                    />
                  ) : (
                    <button type="button" className="wb-mini" data-testid="wb-pp-link" aria-label="Add link" onClick={() => setLinkAdding(true)}>
                      🔗 Add link
                    </button>
                  )}
                </div>
              </div>
            ) : null}
            {inspector ? (
              <div className="wb-inspector" data-testid="wb-inspector" role="group" aria-label="Canvas and shape properties">
                <div className="wb-insp-head">
                  <strong>Properties</strong>
                  <button type="button" className="wb-insp-close" data-testid="wb-insp-close" aria-label="Close properties" onClick={() => setInspector(false)}>
                    ✕
                  </button>
                </div>
                <div className="wb-pop-sep">Scene</div>
                <div className="wb-insp-row">
                  Elements <span data-testid="wb-scene-count">{els.length}</span>
                </div>
                <div className="wb-insp-row">
                  Canvas <span data-testid="wb-scene-w">{VW} × {VH}</span>
                </div>
                {grid ? (
                  <>
                    <div className="wb-pop-sep">Canvas</div>
                    <label className="wb-insp-row">
                      Grid step
                      <input
                        type="number"
                        className="wb-num"
                        data-testid="wb-grid-step"
                        min={8}
                        max={96}
                        step={4}
                        value={gridStep}
                        aria-label="Grid step"
                        onChange={(ev) => {
                          const n = Number(ev.target.value);
                          if (Number.isFinite(n)) setGridStep(Math.max(8, Math.min(96, n)));
                        }}
                      />
                    </label>
                  </>
                ) : null}
                {selFirst !== undefined && selFirst.kind !== "connector" && sel.length === 1 ? (
                  <>
                    <div className="wb-pop-sep">Shape · {selFirst.kind}</div>
                    {(
                      [
                        ["X", "x", "wb-px"],
                        ["Y", "y", "wb-py"],
                        ["W", "w", "wb-pw"],
                        ["H", "h", "wb-ph"],
                      ] as const
                    ).map(([lab, key, tid]) => (
                      <label key={tid} className="wb-insp-row">
                        {lab}
                        <input
                          type="number"
                          className="wb-num"
                          data-testid={tid}
                          value={Math.round(selFirst[key])}
                          aria-label={lab}
                          onChange={(ev) => {
                            const n = Number(ev.target.value);
                            if (Number.isFinite(n)) setGeom(selFirst.id, key, n);
                          }}
                        />
                      </label>
                    ))}
                    <label className="wb-insp-row">
                      ∠
                      <input
                        type="number"
                        className="wb-num"
                        data-testid="wb-prot"
                        value={Math.round(selFirst.rotation ?? 0)}
                        min={-180}
                        max={180}
                        aria-label="Rotation"
                        onChange={(ev) => {
                          const n = Number(ev.target.value);
                          if (Number.isFinite(n)) setGeom(selFirst.id, "rotation", n);
                        }}
                      />
                    </label>
                  </>
                ) : null}
              </div>
            ) : null}
            {/* FEAT-38 — the flowchart hint floats beside the selection
                (sweep 60). pointer-events:none so it never steals canvas
                clicks; zen mode hides it with the rest of the chrome. */}
            {sel.length > 0 && !zen ? (() => {
              const selEls = els.filter((e) => sel.includes(e.id) && e.kind !== "connector");
              if (selEls.length === 0) return null;
              let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
              for (const e of selEls) {
                x1 = Math.max(x1, e.x + e.w);
                y0 = Math.min(y0, e.y);
                y1 = Math.max(y1, e.y + e.h);
              }
              const left = x1 * zoom + pan.x + 10;
              const top = ((y0 + y1) / 2) * zoom + pan.y - 12;
              return (
                <div className="wb-flow-hint" data-testid="wb-flow-hint" style={{ left, top }} aria-hidden>
                  ⌘↑↓ grow a flowchart
                </div>
              );
            })() : null}
            {/* CMP-67 — right-click context menu, anchored at the click point.
                Rows reuse the hamburger popover's metrics and its grey
                right-aligned kbd shortcuts; dividers split the clipboard,
                view and properties groups. */}
            {ctx !== null ? (
              <div
                className="wb-ctx-pop"
                role="menu"
                data-testid="wb-ctx"
                style={{ left: ctx.x, top: ctx.y }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button type="button" className="wb-menu-row" role="menuitem" data-testid="wb-ctx-paste" onClick={() => { pasteClip(); setCtx(null); }}>
                  Paste<kbd>⌘V</kbd>
                </button>
                {sel.length > 0 ? (
                  <>
                    <button type="button" className="wb-menu-row" role="menuitem" data-testid="wb-ctx-png" onClick={() => { copyAsPng(); setCtx(null); }}>
                      Copy as PNG<kbd>⇧⌥C</kbd>
                    </button>
                    <button type="button" className="wb-menu-row" role="menuitem" data-testid="wb-ctx-svg" onClick={() => { copyAsSvg(); setCtx(null); }}>
                      Copy as SVG
                    </button>
                  </>
                ) : null}
                <div className="wb-ctx-div" />
                <button type="button" className="wb-menu-row" role="menuitem" data-testid="wb-ctx-selectall" onClick={() => { setSel(els.map((x) => x.id)); setCtx(null); }}>
                  Select all<kbd>⌘A</kbd>
                </button>
                <button type="button" className="wb-menu-row" role="menuitem" aria-pressed={grid} data-testid="wb-ctx-grid" onClick={() => { setGrid((g) => !g); setCtx(null); }}>
                  Toggle grid<kbd>⌘'</kbd>
                </button>
                <button type="button" className="wb-menu-row" role="menuitem" aria-pressed={snap} data-testid="wb-ctx-snap" onClick={() => { setSnap((v) => !v); setCtx(null); }}>
                  Snap to objects<kbd>⌥S</kbd>
                </button>
                <button type="button" className="wb-menu-row" role="menuitem" aria-pressed={zen} data-testid="wb-ctx-zen" onClick={() => { setZen((v) => !v); setCtx(null); }}>
                  Zen mode<kbd>⌥Z</kbd>
                </button>
                <div className="wb-ctx-div" />
                <button type="button" className="wb-menu-row" role="menuitem" aria-pressed={inspector} data-testid="wb-ctx-props" onClick={() => { setInspector((v) => !v); setCtx(null); }}>
                  Canvas & Shape properties<kbd>⌥/</kbd>
                </button>
              </div>
            ) : null}
            {zen ? (
              <button type="button" className="wb-zen-chip" data-testid="wb-zen-exit" onClick={() => setZen(false)}>
                Exit zen
              </button>
            ) : null}
            {finding ? (
              <div className="wb-find" data-testid="wb-find" role="search" aria-label="Find on canvas">
                <div className="wb-find-top">
                  <button type="button" className="btn wb-find-close" data-testid="wb-find-close" aria-label="Close" onClick={() => setFinding(false)}>
                    ✕
                  </button>
                </div>
                <div className="wb-find-field">
                  <span aria-hidden>🔍</span>
                  <input
                    data-testid="wb-find-input"
                    placeholder="Find text on canvas..."
                    value={findQ}
                    autoFocus
                    onChange={(ev) => setFindQ(ev.target.value)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Escape") {
                        ev.stopPropagation();
                        setFinding(false);
                      }
                    }}
                  />
                </div>
                <div className="wb-find-body" data-testid="wb-find-body">
                  {findQ.trim() === "" ? null : findMatches.length === 0 ? (
                    <div className="wb-find-empty">No matches</div>
                  ) : (
                    findMatches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className="wb-findrow"
                        data-testid={"wb-findrow-" + m.id}
                        onClick={() => {
                          setSel([m.id]);
                          setPan({ x: VW / 2 - (m.x + m.w / 2) * zoom, y: VH / 2 - (m.y + m.h / 2) * zoom });
                        }}
                      >
                        {(m.text ?? "").slice(0, 48)} · {m.kind}
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : null}
            <div className="wb-help-wrap">
                {help ? (
                  <div className="wb-help" data-testid="wb-help" role="note">
                    <strong>Whiteboard help</strong>
                    <p>
                      Pick a tool (keys 1–0, H) and draw: drag shapes and arrows,
                      freehand with Draw, click for Text and Image. Hand pans,
                      lasso multi-selects, the eraser deletes. Double-click edits
                      text, arrows nudge, ⌘Z undoes. ⌥/ opens the properties
                      panels. Esc or ⌘W closes — every edit is saved to the block.
                    </p>
                  </div>
                ) : null}
                <button
                  type="button"
                  className="btn wb-help-btn"
                  data-testid="wb-help-btn"
                  aria-label="Help"
                  aria-expanded={help}
                  onClick={() => setHelp(!help)}
                >
                  ?
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}