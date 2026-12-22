/**
 * FEAT-64 — the share sheet: leon's share-target surface. Other apps post
 * text, links, photos and files into the inbox (the web target rides the
 * ?share= query param; the Tauri shell can post the same payloads through
 * the existing leon://menu route), and every received item can be inserted
 * into the open document as markdown.
 *
 * House modal pattern: .modal-scrim + .modal, conditional render, and the
 * scrim / × / Escape all close it. The enter is a 160 ms transform/opacity
 * keyframe on the literal house curve; prefers-reduced-motion kills it (see
 * styles.css). Focus lands on the close button one frame after open so the
 * keyboard path is Tab → row Insert buttons → Escape, without stealing the
 * pointerdown that opened it.
 */
import { useEffect, useRef } from "react";
import type { ShareItem } from "./shareSheet.ts";
import { SHARE_KIND_GLYPH } from "./shareSheet.ts";
import { BrandMark } from "./BrandMark.tsx";

interface Props {
  open: boolean;
  items: ShareItem[];
  error: string | null;
  onInsert(item: ShareItem): void;
  onClose(): void;
}

export function ShareSheet({ open, items, error, onInsert, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => closeRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-scrim share-scrim" data-testid="share-scrim" onClick={onClose}>
      <div
        className="modal share-sheet"
        data-testid="share-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Share inbox"
      >
        <div className="share-head">
          {/* CMP-20 — the share surface carries the mark. .share-head is
              space-between, so the mark and the title share one group. */}
          <span className="share-id">
            <BrandMark size={16} />
            <h2>Share</h2>
          </span>
          <button ref={closeRef} data-testid="share-close" onClick={onClose} aria-label="Close share sheet">
            ✕
          </button>
        </div>

        {error !== null && (
          <p className="share-error" data-testid="share-error" role="alert">
            Could not read that share — &ldquo;{error}&rdquo;
          </p>
        )}

        {items.length === 0 && error === null && (
          <p className="share-empty" data-testid="share-empty">
            Nothing shared yet. Send a link, text, photo or file into leon from any app.
          </p>
        )}

        {items.length > 0 && (
          <div className="share-list" data-testid="share-list">
            {items.map((it) => (
              <div className="share-row" data-testid={"share-row-" + it.id} key={it.id}>
                <span className="share-glyph" aria-hidden="true">{SHARE_KIND_GLYPH[it.kind]}</span>
                <span className="share-value" title={it.kind}>{it.value}</span>
                <button
                  className="share-insert"
                  data-testid={"share-insert-" + it.id}
                  onClick={() => onInsert(it)}
                >
                  Insert
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}