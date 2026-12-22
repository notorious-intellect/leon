/** SCR-07 — the export panel: idea's format list as a modal.
 *
 *  idea's Share ▸ Export lists PDF, Markdown, Print, Image, MS Word, E-mail,
 *  Duplicate, Link… and Advanced as icon+label rows (live-verified 2026-12-20,
 *  f29317e), with the Export tab carrying sync-target chips (a642057). Leon's
 *  previous surface was a single "Export markdown" button opening a read-only
 *  textarea — this closes the design/appearance gap without a pdf/docx
 *  dependency: every row does something real.
 *
 *  - PDF / Print ride the browser print dialog (honest: "save as PDF" is the
 *    browser's job). Markdown reuses the serializer panel (App's io-export,
 *    testid unchanged). Image exports the doc's whiteboard as SVG built from
 *    the block's own element data. MS Word downloads an HTML .doc
 *    (application/msword — Word opens it natively). E-mail opens a mailto
 *    draft. Duplicate clones the doc into the vault. Link… copies the
 *    leon.pub URL. Advanced reveals the scope selector (document / collection
 *    / space — the review note's missing scope), a CSV row (the review note's
 *    missing format) and the four sync chips (markdown to clipboard).
 *
 *  Motion rides the house language: the modal enters on the io-panel popover
 *  curve (0.16s y-8, literal EASE); rows reveal with @keyframes wb-ctx-in at
 *  160ms staggered 12ms each; hover/press transitions run 140ms; and
 *  prefers-reduced-motion kills the row reveal.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { serializeMarkdown, type Block, type WbElement, type WhiteboardBlock } from "@leon/core";
import { EASE } from "./panels.tsx";

export type ExportScope = "document" | "collection" | "space";

export interface ExportPanelProps {
  open: boolean;
  onClose: () => void;
  docTitle: string;
  /** The open document's live blocks — the "document" scope and the Image row. */
  blocks: Block[];
  /** Scoped content for a scope; null when the doc belongs to no collection. */
  scopeBlocks: (scope: ExportScope) => Block[] | null;
  /** Hand the serialized markdown to App (opens the io-export panel). */
  onExportMarkdown: (md: string) => void;
  /** Clone the open doc into the vault (App owns DOCS/bumpVault). */
  onDuplicate: () => void;
}

const slugOf = (title: string) =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** House download pattern (WhiteboardEditor's saveBlob). */
const saveBlob = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

/** Markdown → HTML for the .doc download: headings, lists, paragraphs. */
const mdToHtml = (md: string, title: string): string => {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const out: string[] = [`<h1>${esc(title)}</h1>`];
  let list = false;
  const closeList = () => { if (list) { out.push("</ul>"); list = false; } };
  for (const line of md.split("\n")) {
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { closeList(); out.push(`<h${h[1].length}>${esc(h[2] ?? "")}</h${h[1].length}>`); continue; }
    const li = /^\s*[-*]\s+(.*)$/.exec(line);
    if (li) { if (!list) { out.push("<ul>"); list = true; } out.push(`<li>${esc(li[1] ?? "")}</li>`); continue; }
    closeList();
    if (line.trim() !== "") out.push(`<p>${esc(line)}</p>`);
  }
  closeList();
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title></head><body>${out.join("\n")}</body></html>`;
};

/** Table blocks → CSV rows; null when the scope holds no tables. */
const tablesCsv = (blocks: Block[]): string | null => {
  const rows: string[] = [];
  for (const b of blocks) {
    if (b.type !== "table") continue;
    for (const line of b.markdown.split("\n")) {
      if (!line.includes("|")) continue;
      if (/^[\s|:-]+$/.test(line)) continue; // separator row
      const cells = line.split("|");
      cells.pop(); // trailing empty cell after the last pipe
      if (cells.at(0)?.trim() === "") cells.shift(); // leading empty cell
      rows.push(cells.map((c) => {
        const t = c.trim();
        return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
      }).join(","));
    }
  }
  return rows.length > 0 ? rows.join("\n") : null;
};

/** The whiteboard block's own elements → a standalone SVG (Image row). */
const wbSvg = (els: WbElement[]): string => {
  const byId = new Map(els.map((e) => [e.id, e]));
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const parts: string[] = [];
  for (const e of els) {
    const stroke = e.stroke ?? "#b29a78";
    const sw = e.strokeWidth ?? 2;
    if (e.kind === "connector") {
      const a = e.from ? byId.get(e.from) : undefined;
      const b = e.to ? byId.get(e.to) : undefined;
      const x1 = a ? a.x + a.w / 2 : e.x;
      const y1 = a ? a.y + a.h / 2 : e.y;
      const x2 = e.x2 ?? (b ? b.x + b.w / 2 : e.x + 120);
      const y2 = e.y2 ?? (b ? b.y + b.h / 2 : e.y + 120);
      parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}"/>`);
      continue;
    }
    if (e.kind === "draw" && e.points && e.points.length >= 4) {
      let d = "";
      for (let i = 0; i + 1 < e.points.length; i += 2) {
        d += (i === 0 ? "M" : "L") + e.points[i] + " " + e.points[i + 1] + " ";
      }
      parts.push(`<path d="${d.trim()}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`);
      continue;
    }
    const fill = e.fill ?? "#ffe9a8";
    if (e.kind === "shape" && e.shape === "ellipse") {
      parts.push(`<ellipse cx="${e.x + e.w / 2}" cy="${e.y + e.h / 2}" rx="${e.w / 2}" ry="${e.h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
    } else if (e.kind === "shape" && e.shape === "diamond") {
      const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
      parts.push(`<polygon points="${cx},${e.y} ${e.x + e.w},${cy} ${cx},${e.y + e.h} ${e.x},${cy}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
    } else {
      parts.push(`<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" rx="6" fill="${e.kind === "frame" ? "none" : fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
    }
    if (e.text) {
      parts.push(`<text x="${e.x + 12}" y="${e.y + 24}" font-family="monospace" font-size="14" fill="#2a2118">${esc(e.text.slice(0, 80))}</text>`);
    }
    if (e.kind === "image" && e.src) {
      parts.push(`<image href="${e.src}" x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}"/>`);
    }
  }
  const xs = els.flatMap((e) => [e.x, e.x + e.w]);
  const ys = els.flatMap((e) => [e.y, e.y + e.h]);
  const minX = Math.min(...xs) - 24, minY = Math.min(...ys) - 24;
  const w = Math.max(...xs) - minX + 24, h = Math.max(...ys) - minY + 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${w} ${h}" width="${w}" height="${h}"><rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="#fffdf8"/>${parts.join("")}</svg>`;
};

export function ExportPanel({ open, onClose, docTitle, blocks, scopeBlocks, onExportMarkdown, onDuplicate }: ExportPanelProps) {
  const [status, setStatus] = useState("");
  const [scope, setScope] = useState<ExportScope>("document");
  const [adv, setAdv] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const slug = slugOf(docTitle);

  // FEAT-37 precedent — Escape closes from anywhere. onClose goes through a
  // ref and the effect depends only on `open`: the App's global keydown
  // handler runs FIRST and sync-flushes a re-render (setSel([]) — fresh array
  // identity every time), which tears this listener down and re-adds it
  // mid-dispatch. With `onClose` in the deps the press never reached it.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); closeRef.current(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Keyboard path (house rule): focus the modal itself, rAF-deferred, so Tab
  // walks the format rows from the first one. Closing resets the panel state.
  useEffect(() => {
    if (!open) { setStatus(""); setAdv(false); setScope("document"); return; }
    const id = requestAnimationFrame(() => panelRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const scopedMd = (): string | null => {
    const bs = scopeBlocks(scope);
    return bs === null ? null : serializeMarkdown(bs);
  };

  const noCollection = () => setStatus("This document is not in a collection — pick a scope under Advanced.");

  const doPdf = () => { window.print(); setStatus("PDF — print dialog open; choose “Save as PDF”."); };
  const doMarkdown = () => {
    const md = scopedMd();
    if (md === null) { noCollection(); return; }
    onExportMarkdown(md);
  };
  const doPrint = () => { window.print(); setStatus("Print — sent to the printer."); };
  const doImage = () => {
    const wb = blocks.find((b): b is WhiteboardBlock => b.type === "whiteboard");
    if (!wb || wb.elements.length === 0) { setStatus("No image content in this document."); return; }
    saveBlob(new Blob([wbSvg(wb.elements)], { type: "image/svg+xml" }), slug + ".svg");
    setStatus(`Image — ${slug}.svg downloaded.`);
  };
  const doWord = () => {
    const md = scopedMd();
    if (md === null) { noCollection(); return; }
    saveBlob(new Blob([mdToHtml(md, docTitle)], { type: "application/msword" }), slug + ".doc");
    setStatus(`Word — ${slug}.doc downloaded.`);
  };
  const doMail = () => {
    const md = scopedMd();
    const body = (md === null ? "" : md.slice(0, 800)) + `\n\nleon.pub/${slug}`;
    const a = document.createElement("a");
    a.href = "mailto:?subject=" + encodeURIComponent(docTitle) + "&body=" + encodeURIComponent(body);
    a.click();
    setStatus(`E-mail — draft opened for “${docTitle}”.`);
  };
  const doDup = () => { onDuplicate(); setStatus(`Duplicate — “${docTitle} (copy)” added to the vault.`); };
  const doLink = () => {
    const url = `leon.pub/${slug}`;
    navigator.clipboard.writeText("https://" + url)
      .then(() => setStatus(`Link copied — ${url}`))
      .catch(() => setStatus(`Copy blocked — the link is ${url}`));
  };
  const doCsv = () => {
    const bs = scopeBlocks(scope);
    if (bs === null) { noCollection(); return; }
    const csv = tablesCsv(bs);
    if (csv === null) { setStatus("No tables to export."); return; }
    saveBlob(new Blob([csv], { type: "text/csv" }), slug + ".csv");
    setStatus(`CSV — ${slug}.csv downloaded.`);
  };
  const doSync = (target: string) => {
    const md = scopedMd();
    if (md === null) { noCollection(); return; }
    navigator.clipboard.writeText(md)
      .then(() => setStatus(`Markdown copied — paste into ${target}.`))
      .catch(() => setStatus("Copy blocked — the markdown is ready to select."));
  };

  const ROWS: { id: string; ico: string; label: string; hint: string; run: () => void }[] = [
    { id: "pdf", ico: "▤", label: "PDF", hint: "print → save as PDF", run: doPdf },
    { id: "md", ico: "Ⓜ", label: "Markdown", hint: "matches the serializer", run: doMarkdown },
    { id: "print", ico: "⎙", label: "Print", hint: "send to printer", run: doPrint },
    { id: "img", ico: "▣", label: "Image", hint: "whiteboard as SVG", run: doImage },
    { id: "word", ico: "▦", label: "MS Word", hint: ".doc download", run: doWord },
    { id: "mail", ico: "✉", label: "E-mail", hint: "draft in mail client", run: doMail },
    { id: "dup", ico: "⊕", label: "Duplicate", hint: "copy in the vault", run: doDup },
    { id: "link", ico: "↗", label: "Link…", hint: "copy leon.pub URL", run: doLink },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-scrim exp-scrim" data-testid="export-scrim"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.1, ease: EASE } }}
          transition={{ duration: 0.14, ease: EASE }}
          onClick={onClose}>
          <motion.div ref={panelRef} tabIndex={-1} className="modal exp-modal" data-testid="export-panel"
            role="dialog" aria-modal="true" aria-label="Export"
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6, transition: { duration: 0.1, ease: EASE } }}
            transition={{ duration: 0.16, ease: EASE }}
            onClick={(e) => e.stopPropagation()}>
            <div className="exp-head">
              <h2>Export</h2>
              <button data-testid="export-close" onClick={onClose} aria-label="Close export" title="Close (Esc)">✕</button>
            </div>
            <p className="exp-sub">Exports the open document — change what is exported under Advanced.</p>
            {ROWS.map((r, i) => (
              <button key={r.id} className="exp-row" data-testid={"export-" + r.id}
                style={{ animationDelay: `${i * 12}ms` }}
                onClick={r.run} title={r.hint}>
                <span className="exp-ico" aria-hidden="true">{r.ico}</span>
                <span className="exp-label">{r.label}</span>
                <span className="exp-hint">{r.hint}</span>
              </button>
            ))}
            <button className="exp-row" data-testid="export-adv" aria-expanded={adv}
              style={{ animationDelay: `${ROWS.length * 12}ms` }}
              onClick={() => setAdv((v) => !v)} title="Scope, CSV and sync targets">
              <span className="exp-ico" aria-hidden="true">⋯</span>
              <span className="exp-label">Advanced</span>
              <span className="exp-hint">{adv ? "hide" : "scope · CSV · sync"}</span>
            </button>
            <AnimatePresence>
              {adv && (
                <motion.div className="exp-adv" data-testid="export-advpanel"
                  initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: { duration: 0.08, ease: EASE } }}
                  transition={{ duration: 0.14, ease: EASE }}>
                  <label className="exp-scope">
                    Scope
                    <select data-testid="export-scope" value={scope}
                      onChange={(e) => setScope(e.target.value as ExportScope)}>
                      <option value="document">This document</option>
                      <option value="collection">Collection</option>
                      <option value="space">Space</option>
                    </select>
                  </label>
                  <button className="exp-row exp-row-sub" data-testid="export-csv" onClick={doCsv} title="Tables as CSV">
                    <span className="exp-ico" aria-hidden="true">▦</span>
                    <span className="exp-label">CSV</span>
                    <span className="exp-hint">tables download</span>
                  </button>
                  <div className="exp-syncs">
                    {([["notion", "Notion"], ["obsidian", "Obsidian"], ["gdocs", "Google Docs"], ["word", "Microsoft Word"]] as const).map(([id, label]) => (
                      <button key={id} className="exp-chip" data-testid={"export-sync-" + id}
                        onClick={() => doSync(label)} title={"Copy the markdown — paste into " + label}>
                        {label}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <p className="exp-status" data-testid="export-status" role="status">{status}</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}