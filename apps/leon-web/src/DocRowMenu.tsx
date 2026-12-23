/**
 * CMP-13 — the document row menu (idea's sidebar-row ⋯ / right-click menu).
 *
 * idea docks a row menu on right-click and on a row's ⋯ control: Open in
 * New Tab / Open in New Window / Star / Copy / Copy Link / Copy As ▸ /
 * Duplicate / Move to… ▸ / Export As ▸ / Delete. LEON's shell is web-first,
 * so the menu is an in-app popover anchored at the row it came from; submenus
 * expand in place (accordion) exactly like the workspace menu, which keeps the
 * whole surface keyboard- and playwright-testable.
 *
 * Every row rides a seam the shell already had — openDocById for the tab, the
 * localStars toggle the info panel owns, moveDocToCollection, duplicateDoc,
 * deleteDoc, serializeMarkdown + downloadText for the exports, and the
 * clipboard for the copy rows. Only window.open is new: leon's first real
 * second window.
 *
 * Motion: one wb-ctx-in reveal for the popover and the house 140ms row-hover
 * transition on the literal curve — the same vocabulary as the whiteboard's
 * context menu and the workspace menu, so the artifact keeps ONE motion
 * language. prefers-reduced-motion kills both.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export type DocRowMenuProps = {
  title: string;
  starred: boolean;
  pos: { x: number; y: number };
  collections: { id: string; name: string }[];
  onClose: () => void;
  onOpenTab: () => void;
  onOpenWindow: () => void;
  onStar: () => void;
  onCopy: (as: "md" | "text") => void;
  onCopyLink: () => void;
  onDuplicate: () => void;
  onMove: (collectionId: string) => void;
  onExport: (fmt: "md" | "textbundle" | "pdf") => void;
  onPermissions: () => void;
  onDelete: () => void;
};

type Sub = "copyas" | "move" | "export" | null;

export function DocRowMenu(p: DocRowMenuProps) {
  const [sub, setSub] = useState<Sub>(null);
  const ref = useRef<HTMLDivElement>(null);
  // The popover is anchored at the row it came from, and a row near the bottom
  // or right edge of the window would push the menu's last rows out of the
  // viewport. Measure once it is in the DOM and clamp it back inside — a
  // LAYOUT effect, so the corrected anchor lands before the first paint and
  // never flashes at the raw one.
  const [pos, setPos] = useState(p.pos);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    setPos({
      x: Math.max(8, Math.min(p.pos.x, window.innerWidth - el.offsetWidth - 8)),
      y: Math.max(8, Math.min(p.pos.y, window.innerHeight - el.offsetHeight - 8)),
    });
  }, [p.pos.x, p.pos.y]);
  const closeRef = useRef(p.onClose);
  closeRef.current = p.onClose;

  // Escape closes the menu. The deps stay [] so a parent re-render handing us
  // a fresh onClose never re-subscribes (WorkspaceMenu's pattern).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); closeRef.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Outside click closes it — but never the ⋯ trigger, or toggling the same
  // row would close and immediately reopen. Capture phase: the block rows stop
  // pointerdown propagation, which would swallow a bubble-phase listener.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t !== null && t.closest("[data-docrow-trigger]") !== null) return;
      if (ref.current !== null && !ref.current.contains(t)) closeRef.current();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, []);

  const toggleSub = (k: Exclude<Sub, null>) => setSub((s) => (s === k ? null : k));
  // An action both runs and closes — the reference menu closes on pick.
  const run = (fn: () => void) => { fn(); p.onClose(); };

  return (
    <div
      className="docrow-menu"
      ref={ref}
      role="menu"
      aria-label={p.title}
      data-testid="docrow-menu"
      style={{ left: pos.x, top: pos.y }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Which row this menu belongs to — the popover is anchored at the row,
          not parented to it, so the title is the only disambiguator. */}
      <div className="docrow-menu-head" data-testid="docrow-menu-head">
        <span className="trunc">{p.title}</span>
      </div>

      <button type="button" className="wb-menu-row" role="menuitem" data-testid="docrow-open-tab" onClick={() => run(p.onOpenTab)}>
        Open in New Tab
      </button>
      <button type="button" className="wb-menu-row" role="menuitem" data-testid="docrow-open-window" onClick={() => run(p.onOpenWindow)}>
        Open in New Window
      </button>
      <button type="button" className="wb-menu-row" role="menuitem" aria-pressed={p.starred} data-testid="docrow-star" onClick={() => run(p.onStar)}>
        {p.starred ? "Unstar" : "Star"}
      </button>

      <div className="wb-ctx-div" />

      <button type="button" className="wb-menu-row" role="menuitem" data-testid="docrow-copy" onClick={() => run(() => p.onCopy("md"))}>
        Copy
      </button>
      <button type="button" className="wb-menu-row" role="menuitem" data-testid="docrow-copylink" onClick={() => run(p.onCopyLink)}>
        Copy Link
      </button>
      <button type="button" className="wb-menu-row" role="menuitem" aria-haspopup="menu" aria-expanded={sub === "copyas"} data-testid="docrow-copyas" onClick={() => toggleSub("copyas")}>
        Copy As<span className="docrow-caret">▸</span>
      </button>
      {sub === "copyas" ? (
        <>
          <button type="button" className="wb-menu-row docrow-sub" role="menuitem" data-testid="docrow-copyas-md" onClick={() => run(() => p.onCopy("md"))}>
            Markdown
          </button>
          <button type="button" className="wb-menu-row docrow-sub" role="menuitem" data-testid="docrow-copyas-text" onClick={() => run(() => p.onCopy("text"))}>
            Plain text
          </button>
        </>
      ) : null}

      <div className="wb-ctx-div" />

      <button type="button" className="wb-menu-row" role="menuitem" data-testid="docrow-dup" onClick={() => run(p.onDuplicate)}>
        Duplicate
      </button>
      <button type="button" className="wb-menu-row" role="menuitem" aria-haspopup="menu" aria-expanded={sub === "move"} data-testid="docrow-move" onClick={() => toggleSub("move")}>
        Move to…<span className="docrow-caret">▸</span>
      </button>
      {sub === "move" ? (
        p.collections.length === 0 ? (
          <div className="docrow-empty" data-testid="docrow-move-empty">No collections yet</div>
        ) : (
          p.collections.map((c) => (
            <button
              key={c.id}
              type="button"
              className="wb-menu-row docrow-sub"
              role="menuitem"
              data-testid={"docrow-move-col-" + c.id}
              onClick={() => run(() => p.onMove(c.id))}
            >
              {c.name}
            </button>
          ))
        )
      ) : null}

      <button type="button" className="wb-menu-row" role="menuitem" aria-haspopup="menu" aria-expanded={sub === "export"} data-testid="docrow-export" onClick={() => toggleSub("export")}>
        Export As<span className="docrow-caret">▸</span>
      </button>
      {sub === "export" ? (
        <>
          <button type="button" className="wb-menu-row docrow-sub" role="menuitem" data-testid="docrow-export-md" onClick={() => run(() => p.onExport("md"))}>
            Markdown (.md)
          </button>
          <button type="button" className="wb-menu-row docrow-sub" role="menuitem" data-testid="docrow-export-text" onClick={() => run(() => p.onExport("textbundle"))}>
            Textbundle
          </button>
          <button type="button" className="wb-menu-row docrow-sub" role="menuitem" data-testid="docrow-export-pdf" onClick={() => run(() => p.onExport("pdf"))}>
            PDF (print)
          </button>
        </>
      ) : null}

      <button type="button" className="wb-menu-row" role="menuitem" data-testid="docrow-perm" onClick={() => run(p.onPermissions)}>
        Permissions…
      </button>

      <div className="wb-ctx-div" />

      <button type="button" className="wb-menu-row" role="menuitem" data-testid="docrow-del" onClick={() => run(p.onDelete)}>
        Delete
      </button>
    </div>
  );
}