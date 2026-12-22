/**
 * CMP-47 — the workspace menu (idea's header ⋯ NSMenu dropdown).
 *
 * idea docks a menu-bar-style dropdown under its header ⋯ control: plain
 * text rows, ▸ submenu markers, a Stats row. LEON's shell is web-first, so
 * the dropdown is an in-app popover anchored to the brand row; submenus
 * expand in place (accordion) instead of flying out, which keeps the whole
 * surface keyboard- and playwright-testable.
 *
 * Every row rides a real seam:
 *  - Show Daily Notes  → openDailyNote()
 *  - Import ▸          → the re-import area, labelled with the picked source
 *  - Export As ▸       → ExportPanel (Markdown) / print (PDF) / blob (Textbundle)
 *  - Export Daily ▸    → concatenate every isDailyNote doc (All or a date range)
 *  - Stats             → live counts from the open document + the vault
 *
 * Motion: one wb-ctx-in reveal for the menu, tasks-in per row with a 16ms
 * stagger (12ms inside submenus), 140ms row-hover transitions on the
 * literal house curve; prefers-reduced-motion kills every animation.
 */
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "./BrandMark.tsx";

export type WorkspaceStats = {
  docs: number;
  blocks: number;
  words: number;
  dailies: number;
};

type Sub = "import" | "export" | "daily" | null;

const IMPORT_SOURCES = ["Markdown", "Textbundle", "Notion", "Evernote", "Google Docs", "Readwise"] as const;

type Props = {
  open: boolean;
  onClose: () => void;
  onDaily: () => void;
  onImportSource: (format: string) => void;
  onExportMarkdown: () => void;
  onExportPdf: () => void;
  onExportTextbundle: () => void;
  onDailyAll: () => void;
  onDailyRange: (from: string, to: string) => void;
  dailyCount: number;
  stats: WorkspaceStats;
};

export function WorkspaceMenu({
  open, onClose, onDaily, onImportSource,
  onExportMarkdown, onExportPdf, onExportTextbundle,
  onDailyAll, onDailyRange, dailyCount, stats,
}: Props) {
  const [sub, setSub] = useState<Sub>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Escape closes the menu; the deps stay [open] so a parent re-render that
  // hands us a fresh onClose never re-subscribes (ExportPanel pattern).
  useEffect(() => {
    if (!open) { setSub(null); setStatsOpen(false); setFrom(""); setTo(""); return; }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); closeRef.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Outside click closes it — but never the trigger button itself. Capture
  // phase: the editor's block rows stop pointerdown propagation (BEH-08's
  // marquee), which would otherwise swallow a bubble-phase window listener.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t !== null && t.closest("[data-ws-trigger]") !== null) return;
      if (ref.current !== null && !ref.current.contains(t)) closeRef.current();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [open]);

  if (!open) return null;

  const toggleSub = (k: Exclude<Sub, null>) => setSub((s) => (s === k ? null : k));
  const rangeBad = from !== "" && to !== "" && from > to;
  const rangeReady = from !== "" && to !== "" && !rangeBad;

  return (
    <div className="ws-menu" ref={ref} data-testid="workspace-menu" role="menu" aria-label="Workspace">
      {/* CMP-20 — the mark is leon's identity here too: this menu is the
          closest surface leon has to the reference app's About pane. */}
      <div className="ws-brand">
        <BrandMark size={18} />
        <span className="ws-brandname">Notorious Intellect</span>
      </div>
      <button
        role="menuitem" data-testid="ws-daily"
        style={{ animationDelay: "0ms" }}
        onClick={onDaily}
      >
        Show Daily Notes
      </button>
      <button
        role="menuitem" aria-haspopup="true" aria-expanded={sub === "import"}
        className={sub === "import" ? "open" : ""} data-testid="ws-import"
        style={{ animationDelay: "16ms" }}
        onClick={() => toggleSub("import")}
      >
        Import<span className="ws-chev" aria-hidden>▸</span>
      </button>
      {sub === "import" && (
        <div className="ws-sub" data-testid="ws-import-sub">
          {IMPORT_SOURCES.map((f, i) => (
            <button
              key={f} role="menuitem"
              data-testid={"ws-import-" + f.toLowerCase().replace(/\s+/g, "-")}
              style={{ animationDelay: `${i * 12}ms` }}
              onClick={() => onImportSource(f)}
            >
              {f}
            </button>
          ))}
        </div>
      )}
      <button
        role="menuitem" aria-haspopup="true" aria-expanded={sub === "export"}
        className={sub === "export" ? "open" : ""} data-testid="ws-export"
        style={{ animationDelay: "32ms" }}
        onClick={() => toggleSub("export")}
      >
        Export As<span className="ws-chev" aria-hidden>▸</span>
      </button>
      {sub === "export" && (
        <div className="ws-sub" data-testid="ws-export-sub">
          <button role="menuitem" data-testid="ws-export-md" onClick={onExportMarkdown}>Markdown</button>
          <button role="menuitem" data-testid="ws-export-pdf" onClick={onExportPdf}>PDF</button>
          <button role="menuitem" data-testid="ws-export-textbundle" onClick={onExportTextbundle}>Textbundle</button>
        </div>
      )}
      <button
        role="menuitem" aria-haspopup="true" aria-expanded={sub === "daily"}
        className={sub === "daily" ? "open" : ""} data-testid="ws-daily-notes"
        style={{ animationDelay: "48ms" }}
        onClick={() => toggleSub("daily")}
      >
        Export Daily Notes<span className="ws-chev" aria-hidden>▸</span>
      </button>
      {sub === "daily" && (
        <div className="ws-sub" data-testid="ws-daily-sub">
          <button role="menuitem" data-testid="ws-daily-all" onClick={onDailyAll}>All</button>
          <p className="ws-sublabel">Select dates…</p>
          <div className="ws-range">
            <input type="date" data-testid="ws-range-from" value={from} aria-label="From date"
              onChange={(e) => setFrom(e.target.value)} />
            <input type="date" data-testid="ws-range-to" value={to} aria-label="To date"
              onChange={(e) => setTo(e.target.value)} />
            <button data-testid="ws-range-go" disabled={!rangeReady} onClick={() => onDailyRange(from, to)}>
              Download
            </button>
          </div>
          {rangeBad && <p className="ws-err" data-testid="ws-range-err">From is after to.</p>}
          {dailyCount === 0 && <p className="ws-empty" data-testid="ws-daily-empty">No daily notes yet.</p>}
        </div>
      )}
      <button
        role="menuitem" aria-expanded={statsOpen}
        className={statsOpen ? "open" : ""} data-testid="ws-stats"
        style={{ animationDelay: "64ms" }}
        onClick={() => setStatsOpen((v) => !v)}
      >
        Stats
      </button>
      {statsOpen && (
        <dl className="ws-stats" data-testid="ws-stats-pop">
          <div><dt>Documents</dt><dd data-testid="ws-stat-docs">{stats.docs}</dd></div>
          <div><dt>Blocks</dt><dd data-testid="ws-stat-blocks">{stats.blocks}</dd></div>
          <div><dt>Words</dt><dd data-testid="ws-stat-words">{stats.words}</dd></div>
          <div><dt>Daily notes</dt><dd data-testid="ws-stat-dailies">{stats.dailies}</dd></div>
        </dl>
      )}
    </div>
  );
}