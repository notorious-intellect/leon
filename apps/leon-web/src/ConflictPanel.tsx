/**
 * FEAT-42 — the conflict surface: where a three-way merge is decided in the
 * open. Leon is local-first, so the vault is the truth while you type and the
 * idea space is a REST snapshot you reconcile against. When a resync brings a
 * document the space has moved on since you last saw it, every block both
 * sides touched lands here — with the two candidate versions side by side and
 * a real button for each side.
 *
 * House modal pattern (ShareSheet.tsx): .modal-scrim + .modal, conditional
 * render, scrim / × / Escape all close it, focus lands on the close button one
 * frame after open so the keyboard path is Tab → row buttons → Escape without
 * stealing the pointerdown that opened it.
 *
 * Motion: the catalogue records this entry as `n/a — data surface; merge
 * results swap without animation`, so the MERGE itself is instant. The only
 * animation is the panel's own 160 ms transform/opacity enter on the literal
 * house curve, killed by prefers-reduced-motion (styles.css). Emil: one
 * motion language, no spring, no matched geometry.
 */
import { useEffect, useRef } from "react";
import type { BlockConflict, ConflictSide } from "./conflictResolver.ts";

interface Props {
  open: boolean;
  conflicts: BlockConflict[];
  /** blocks the table merge could not align — the error state */
  errors: string[];
  onResolve(blockId: string, side: ConflictSide): void;
  onResolveAll(side: ConflictSide): void;
  onClose(): void;
}

export function ConflictPanel({ open, conflicts, errors, onResolve, onResolveAll, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => closeRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="modal-scrim conflict-scrim"
      data-testid="conflict-scrim"
      // Only a click on the scrim ITSELF closes. A pick button's click
      // bubbles up here, and closing on it would unmount the panel before
      // the row it just settled could drop off the list.
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="modal conflict-panel"
        data-testid="conflict-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Block conflicts"
      >
        <div className="conflict-head">
          <h2>Conflicts</h2>
          <button ref={closeRef} data-testid="conflict-close" onClick={onClose} aria-label="Close conflicts">
            ✕
          </button>
        </div>

        {errors.length > 0 && (
          <ul className="conflict-errors" data-testid="conflict-error" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        {conflicts.length === 0 && errors.length === 0 && (
          <p className="conflict-empty" data-testid="conflict-empty">
            No conflicts — every block agreed.
          </p>
        )}

        {conflicts.length > 0 && (
          <>
            <div className="conflict-list" data-testid="conflict-list">
              {conflicts.map((c) => (
                <div className="conflict-row" data-testid={"conflict-row-" + c.blockId} key={c.blockId}>
                  <div className="conflict-body">
                    <span className="conflict-label" title={c.label}>{c.label}</span>
                    <span className="conflict-versions">
                      {/* The two candidates, side by side. A table merged cell
                          by cell names the cells both sides changed — that is
                          the part a whole-block merge would have lost. */}
                      <span className="conflict-mine" title={c.local}>mine · {c.local}</span>
                      <span className="conflict-theirs" title={c.remote}>theirs · {c.remote}</span>
                      {c.table && c.contested.length > 0 && (
                        <span className="conflict-cells" data-testid={"conflict-cells-" + c.blockId}>
                          {c.contested.length} cell{c.contested.length === 1 ? "" : "s"} changed on both sides
                        </span>
                      )}
                    </span>
                  </div>
                  <button
                    className="conflict-pick"
                    data-testid={"conflict-mine-" + c.blockId}
                    onClick={() => onResolve(c.blockId, "local")}
                  >
                    Keep mine
                  </button>
                  <button
                    className="conflict-pick"
                    data-testid={"conflict-theirs-" + c.blockId}
                    onClick={() => onResolve(c.blockId, "remote")}
                  >
                    Take theirs
                  </button>
                </div>
              ))}
            </div>
            <div className="conflict-all">
              <button className="conflict-pick" data-testid="conflict-all-mine" onClick={() => onResolveAll("local")}>
                Resolve all — keep mine
              </button>
              <button className="conflict-pick" data-testid="conflict-all-theirs" onClick={() => onResolveAll("remote")}>
                Resolve all — take theirs
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}