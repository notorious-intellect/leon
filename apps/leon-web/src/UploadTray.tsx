/**
 * FEAT-45 — the upload tray: the queue made visible.
 *
 * idea's appFileUpload is a scheduler, and a scheduler the user cannot see is
 * not a feature. This is the queue's surface: one row per file with its state,
 * its size and how far it has got, a Cancel while it is in flight, and a Retry
 * once it has failed. It returns null when nothing is in flight, so the empty
 * state is the tray's absence rather than a bar of nothing.
 *
 * Emil: the tray enters once, on the house 160 ms transform/opacity curve that
 * every other overlay in the app already rides; the progress bar is a
 * transform (scaleX), never a width, so a 3 MB file does not reflow the tray
 * on every chunk. Nothing loops, nothing competes with the document, and
 * prefers-reduced-motion takes the motion out while leaving the state intact.
 */
import { counts, inFlight, type UploadState, type UploadTask } from "./uploadQueue.ts";

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const STATE_LABEL: Record<UploadState, string> = {
  queued: "Waiting",
  uploading: "Uploading",
  done: "Uploaded",
  error: "Failed",
  cancelled: "Cancelled",
};

/** A glyph per state — the tray is read at a glance, not only by its label. */
const STATE_GLYPH: Record<UploadState, string> = {
  queued: "⏳",
  uploading: "↥",
  done: "✓",
  error: "!",
  cancelled: "–",
};

export function UploadTray(p: {
  uploads: UploadTask[];
  online: boolean;
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
  onCancel: (id: string) => void;
  onClearFinished: () => void;
}) {
  const rows = inFlight(p.uploads);
  if (rows.length === 0) return null;
  const c = counts(p.uploads);
  const finished = rows.filter((t) => t.state === "done" || t.state === "error").length;

  return (
    <div
      className="up-tray"
      data-testid="upload-tray"
      role="status"
      aria-live="polite"
      aria-label="Uploads"
    >
      <div className="up-head">
        <span className="up-title" data-testid="upload-count">
          {c.uploading + c.queued > 0
            ? `Uploading ${c.uploading + c.queued} of ${rows.length}`
            : `${rows.length} upload${rows.length === 1 ? "" : "s"}`}
        </span>
        {/* Offline is why the queue exists: say so, so a waiting row reads as
            deferred rather than stuck. */}
        {!p.online && c.queued > 0 ? (
          <span className="up-offline" data-testid="upload-offline">
            Offline — queued
          </span>
        ) : null}
        {finished > 0 ? (
          <button
            type="button"
            className="up-clear"
            data-testid="upload-clear"
            onClick={p.onClearFinished}
          >
            Clear finished
          </button>
        ) : null}
      </div>

      <ul className="up-rows">
        {rows.map((t) => (
          <li key={t.id} className={"up-row up-" + t.state} data-testid={"upload-" + t.id}>
            <span className="up-glyph" aria-hidden="true">
              {STATE_GLYPH[t.state]}
            </span>
            <span className="up-body">
              <span className="up-name">{t.name}</span>
              <span className="up-meta">
                {fmtBytes(t.size)} · {STATE_LABEL[t.state]}
                {t.state === "error" && t.error !== undefined ? ` — ${t.error}` : ""}
                {t.progress > 0 && t.state !== "done"
                  ? ` · ${Math.round(t.progress * 100)}%`
                  : ""}
              </span>
              {/* scaleX, not width: the bar animates a transform only. */}
              <span className="up-track" aria-hidden="true">
                <span className="up-bar" style={{ transform: `scaleX(${t.progress})` }} />
              </span>
            </span>
            {t.state === "error" ? (
              <button
                type="button"
                className="up-btn"
                data-testid={"upload-retry-" + t.id}
                onClick={() => p.onRetry(t.id)}
              >
                Retry
              </button>
            ) : null}
            {t.state === "queued" || t.state === "uploading" ? (
              <button
                type="button"
                className="up-btn"
                data-testid={"upload-cancel-" + t.id}
                onClick={() => p.onCancel(t.id)}
              >
                Cancel
              </button>
            ) : null}
            {t.state === "done" || t.state === "error" ? (
              <button
                type="button"
                className="up-btn"
                data-testid={"upload-dismiss-" + t.id}
                onClick={() => p.onDismiss(t.id)}
                aria-label={`Dismiss ${t.name}`}
              >
                ✕
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}