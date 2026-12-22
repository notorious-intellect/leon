// FEAT-56 — trash & recovery: a full-canvas view over the deleted documents.
// Idea's bin keeps a deleted document for 30 days and puts it back in one
// action, so leon's rows carry the deletion moment, count the retention down,
// and offer Restore beside Delete forever. A trashed id the vault no longer
// holds is a stale row: its Restore reports that instead of silently doing
// nothing — the view's error state.
//
// Motion (the catalog's motion gap → feature): rows stagger in on the house
// tasks-in curve (160 ms, literal cubic-bezier, 24 ms per row — a small group
// only); hover lifts and :active presses ride the same literal curve. The
// retention line is derived text, so there is no ticking timer to clean up.
// Reduced motion kills the animation and the transitions.
import { useRef, useState } from "react";
import { BrandMark } from "./BrandMark.tsx";

export const TRASH_RETENTION_DAYS = 30;

/** One deleted document: the id plus the moment it landed in the bin. */
export type TrashEntry = { id: string; at: number };

/** A bin row. `known` is false when the vault no longer holds the document. */
export type TrashRow = { id: string; title: string; at: number; known: boolean };

/** Whole days of retention left — the countdown's unit, never negative. */
export function trashDaysLeft(at: number, now: number): number {
  const spent = Math.floor((now - at) / 86_400_000);
  return Math.max(0, TRASH_RETENTION_DAYS - spent);
}

function retentionLabel(left: number): string {
  if (left <= 0) return "past retention";
  if (left === 1) return "1 day left";
  return `${left} days left`;
}

export function TrashView({ rows, now, onRestore, onPurge, onEmpty, onClose }: {
  rows: TrashRow[];
  now: number;
  onRestore: (id: string) => void;
  onPurge: (id: string) => void;
  onEmpty: () => void;
  onClose: () => void;
}) {
  const [err, setErr] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  /** Arrow keys walk the rows' Restore buttons — the keyboard path. */
  const moveFocus = (dir: 1 | -1) => {
    const btns = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('button[data-testid^="trash-restore-"]') ?? [],
    );
    if (btns.length === 0) return;
    const at = btns.findIndex((b) => b === document.activeElement);
    const next = at === -1
      ? (dir === 1 ? btns[0] : btns.at(-1))
      : btns[(at + (dir === 1 ? 1 : btns.length - 1)) % btns.length];
    next?.focus();
  };

  return (
    <section className="trash-view" data-testid="trash-view">
      <header className="trash-head">
        <h2>Trash</h2>
        <span className="trash-sub">
          Deleted documents stay here for {TRASH_RETENTION_DAYS} days, then clear themselves.
        </span>
        <button className="trash-close" data-testid="trash-close" title="Close trash" onClick={onClose}>✕</button>
      </header>
      {err !== null ? (
        <p className="trash-error" data-testid="trash-error" role="alert">{err}</p>
      ) : null}
      {rows.length === 0 ? (
        <p className="trash-empty" data-testid="trash-empty">
          {/* CMP-20 — the empty state carries the mark, as every other empty
              surface in leon does. */}
          <BrandMark size={16} />
          Trash is empty — deleted documents land here.
        </p>
      ) : (
        <div
          className="trash-list"
          data-testid="trash-list"
          ref={listRef}
          role="list"
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            moveFocus(e.key === "ArrowDown" ? 1 : -1);
          }}
        >
          {rows.map((r, i) => (
            <div
              className="trash-row"
              key={r.id}
              data-testid={"trash-row-" + r.id}
              role="listitem"
              style={{ animationDelay: `${i * 24}ms` }}
            >
              <span className="trash-name" data-testid={"trash-name-" + r.id}>{r.title}</span>
              <span className="trash-when" data-testid={"trash-when-" + r.id}>
                {r.known ? retentionLabel(trashDaysLeft(r.at, now)) : "no longer in the vault"}
              </span>
              <span className="trash-acts">
                <button
                  className="trash-restore"
                  data-testid={"trash-restore-" + r.id}
                  onClick={() => {
                    if (!r.known) { setErr(`“${r.title}” is no longer in the vault — nothing to restore.`); return; }
                    setErr(null);
                    onRestore(r.id);
                  }}
                >
                  Restore
                </button>
                <button
                  className="trash-purge"
                  data-testid={"trash-purge-" + r.id}
                  onClick={() => { setErr(null); onPurge(r.id); }}
                >
                  Delete forever
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="trash-foot">
        <span data-testid="trash-count">
          {rows.length} item{rows.length === 1 ? "" : "s"} in trash
        </span>
        <button className="trash-emptyall" data-testid="trash-empty-all" onClick={onEmpty} disabled={rows.length === 0}>
          Empty trash
        </button>
      </div>
    </section>
  );
}