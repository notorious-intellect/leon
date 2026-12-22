// SCR-23 — whiteboard editor window: an in-app overlay (identical on web and
// Tauri, playwright-journey-testable) that edits a whiteboard block's
// elements. House modal pattern from DrawingModal: AnimatePresence scrim +
// dialog, EASE transitions, Escape/⌘W close, full keyboard path.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { type WhiteboardBlock, type WbElement } from "@leon/core";
import { EASE } from "./panels.tsx";

type Drag = {
  id: string;
  mode: "move" | "resize";
  dx: number;
  dy: number;
  ox: number;
  oy: number;
};

const VW = 1200;
const VH = 800;

export function WhiteboardEditor({ open, block, onPatch, onClose }: {
  open: boolean;
  block: WhiteboardBlock | undefined;
  onPatch: (elements: WbElement[]) => void;
  onClose: () => void;
}) {
  const els = block?.elements ?? [];
  const byId = new Map(els.map((e) => [e.id, e]));
  const [sel, setSel] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [past, setPast] = useState<WbElement[][]>([]);
  const [future, setFuture] = useState<WbElement[][]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [help, setHelp] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Fresh session on every open — no stale selection or history.
  useEffect(() => {
    if (!open) return;
    setSel(null);
    setEditingId(null);
    setZoom(1);
    setPast([]);
    setFuture([]);
    setHelp(false);
  }, [open]);

  const commit = (next: WbElement[]) => {
    setPast((p) => [...p.slice(-19), els]);
    setFuture([]);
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
    if (!sel) return;
    commit(els.filter((e) => e.id !== sel));
    setSel(null);
  };
  const add = (kind: "note" | "shape") => {
    const id = "el-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    commit([...els, {
      id,
      kind,
      x: 120 + Math.round(Math.random() * 240),
      y: 90 + Math.round(Math.random() * 160),
      w: 200,
      h: 90,
      text: kind === "note" ? "New note" : "",
    }]);
    setSel(id);
  };
  const zoomBy = (d: number) =>
    setZoom((z) => Math.min(2, Math.max(0.5, Math.round((z + d) * 100) / 100)));
  const nudge = (dx: number, dy: number) => {
    if (!sel) return;
    commit(els.map((e) => (e.id === sel ? { ...e, x: e.x + dx, y: e.y + dy } : e)));
  };

  // Client coords → canvas coords, honouring the letterboxed viewBox and zoom.
  const toCanvas = (cx: number, cy: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const r = svg.getBoundingClientRect();
    const s = Math.min(r.width / VW, r.height / VH);
    const ox = (r.width - VW * s) / 2;
    const oy = (r.height - VH * s) / 2;
    return { x: (cx - r.left - ox) / s / zoom, y: (cy - r.top - oy) / s / zoom };
  };

  const startDrag = (ev: RPointerEvent, id: string, mode: "move" | "resize") => {
    const el = byId.get(id);
    if (!el) return;
    setSel(id);
    const p = toCanvas(ev.clientX, ev.clientY);
    if (mode === "move") setPast((pp) => [...pp.slice(-19), els]);
    setDrag({ id, mode, dx: p.x - el.x, dy: p.y - el.y, ox: el.x, oy: el.y });
  };
  const onMove = (ev: RPointerEvent) => {
    if (!drag) return;
    const p = toCanvas(ev.clientX, ev.clientY);
    if (drag.mode === "move") {
      onPatch(els.map((e) => (e.id === drag.id
        ? { ...e, x: Math.round(p.x - drag.dx), y: Math.round(p.y - drag.dy) }
        : e)));
    } else {
      onPatch(els.map((e) => (e.id === drag.id
        ? { ...e, w: Math.max(40, Math.round(p.x - drag.ox)), h: Math.max(30, Math.round(p.y - drag.oy)) }
        : e)));
    }
  };
  const endDrag = () => setDrag(null);

  const commitText = (id: string, v: string) => {
    setEditingId(null);
    const el = byId.get(id);
    if (el && (el.text ?? "") === v) return;
    commit(els.map((e) => (e.id === id ? { ...e, text: v } : e)));
  };

  // Keyboard path: Esc / ⌘W close, ⌘Z / ⇧⌘Z undo-redo, Delete removes,
  // arrows nudge the selection. The listener registers once per `open` and
  // reads through a ref: App's own window keydown handler setStates on Escape,
  // and React flushes discrete events synchronously — a per-render re-register
  // would have this listener removed mid-dispatch before it ever ran.
  const onKeyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  onKeyRef.current = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (e.key === "Escape") { onClose(); return; }
    if ((e.metaKey || e.ctrlKey) && k === "w") { e.preventDefault(); onClose(); return; }
    if ((e.metaKey || e.ctrlKey) && k === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if ((e.metaKey || e.ctrlKey) && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
    if (editingId !== null) return;
    if ((e.key === "Delete" || e.key === "Backspace") && sel) { e.preventDefault(); delSel(); return; }
    if (sel && e.key.startsWith("Arrow")) {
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
    (e) => e.kind === "connector" && (!byId.has(e.from ?? "") || !byId.has(e.to ?? "")),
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
            className="modal wb-editor"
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
            {dangling.length > 0 ? (
              <div className="wb-error" data-testid="wb-error" role="alert">
                ⚠ {dangling.length} connector{dangling.length === 1 ? "" : "s"} missing an
                endpoint — delete or reconnect it
              </div>
            ) : null}
            <div className="wb-stage">
              <svg
                ref={svgRef}
                className="wb-canvas"
                data-testid="wb-canvas"
                viewBox={`0 0 ${VW} ${VH}`}
                role="application"
                aria-label="Whiteboard canvas"
                onPointerMove={onMove}
                onPointerUp={endDrag}
                onPointerLeave={endDrag}
              >
                <defs>
                  <pattern id="wb-dots" width="24" height="24" patternUnits="userSpaceOnUse">
                    <circle className="wb-dot" cx="2" cy="2" r="1.5" />
                  </pattern>
                </defs>
                <rect width={VW} height={VH} fill="url(#wb-dots)" />
                <g transform={`scale(${zoom})`}>
                  {els.map((e) => {
                    if (e.kind !== "connector") return null;
                    const a = byId.get(e.from ?? "");
                    const b = byId.get(e.to ?? "");
                    // Dangling connectors keep rendering (from their own
                    // coordinates when an endpoint is gone) so they stay
                    // selectable and deletable — the error banner explains
                    // the broken endpoint. Excalidraw does the same.
                    const ax = a ? a.x + a.w / 2 : e.x;
                    const ay = a ? a.y + a.h / 2 : e.y;
                    const bx = b ? b.x + b.w / 2 : e.x + (e.w > 0 ? e.w : 120);
                    const by = b ? b.y + b.h / 2 : e.y + (e.h > 0 ? e.h : 60);
                    return (
                      <line
                        key={e.id}
                        data-testid={"wb-el-" + e.id}
                        className={"wb-link" + (sel === e.id ? " wb-sel" : "")}
                        onPointerDown={(ev) => { ev.stopPropagation(); setSel(e.id); }}
                        x1={ax}
                        y1={ay}
                        x2={bx}
                        y2={by}
                      />
                    );
                  })}
                  {els.map((e) => {
                    if (e.kind === "connector") return null;
                    return (
                      <g
                        key={e.id}
                        data-testid={"wb-el-" + e.id}
                        className={
                          (e.kind === "shape" ? "wb-shape" : "wb-note") +
                          (sel === e.id ? " wb-sel" : "") +
                          (drag?.id === e.id ? " wb-dragging" : "")
                        }
                        tabIndex={0}
                        role="button"
                        aria-label={
                          (e.text ? e.text + " — " : "") + e.kind + ", double-click to edit text"
                        }
                        onPointerDown={(ev) => startDrag(ev, e.id, "move")}
                        onDoubleClick={() => setEditingId(e.id)}
                      >
                        <rect x={e.x} y={e.y} width={e.w} height={e.h} rx={e.kind === "shape" ? 4 : 8} />
                        {e.text ? <text x={e.x + 12} y={e.y + 26}>{e.text}</text> : null}
                        {sel === e.id ? (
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
              <div className="wb-toolbar" data-testid="wb-toolbar" role="toolbar" aria-label="Whiteboard tools">
                <button type="button" className="btn" data-testid="wb-add-note" onClick={() => add("note")}>
                  ＋ note
                </button>
                <button type="button" className="btn" data-testid="wb-add-shape" onClick={() => add("shape")}>
                  ＋ shape
                </button>
                <button type="button" className="btn" data-testid="wb-del" disabled={!sel} onClick={delSel}>
                  ⌫ delete
                </button>
                <span className="wb-sep" aria-hidden />
                <button type="button" className="btn" data-testid="wb-undo" disabled={past.length === 0} aria-label="Undo" onClick={undo}>
                  ↶
                </button>
                <button type="button" className="btn" data-testid="wb-redo" disabled={future.length === 0} aria-label="Redo" onClick={redo}>
                  ↷
                </button>
                <span className="wb-sep" aria-hidden />
                <button type="button" className="btn" data-testid="wb-zoom-out" aria-label="Zoom out" onClick={() => zoomBy(-0.25)}>
                  −
                </button>
                <span className="wb-zoom" data-testid="wb-zoom" aria-live="polite">
                  {Math.round(zoom * 100)}%
                </span>
                <button type="button" className="btn" data-testid="wb-zoom-in" aria-label="Zoom in" onClick={() => zoomBy(0.25)}>
                  ＋
                </button>
              </div>
              <div className="wb-help-wrap">
                {help ? (
                  <div className="wb-help" data-testid="wb-help" role="note">
                    <strong>Whiteboard help</strong>
                    <p>
                      Drag an element to move it, its corner handle to resize. Double-click
                      edits text. Delete removes, arrows nudge, ⌘Z undoes. Esc or ⌘W closes —
                      every edit is saved to the block.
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