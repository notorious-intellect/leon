// panels.tsx — the right-hand inspector tabs (Insert · Format · Style · Info),
// the toolbar popovers (Share/publish, Assistant), the find & replace bar, the
// quick-open palette, settings, templates, the collections view and the mini
// calendar. Everything here is presentational: the App
// owns state and passes stable callbacks.
//
// Sources: idea capture 2026-12-18 (right panel tab strip, Style tab
// rows, info panel segments, toolbar pills) + docs.example.com.

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { drawingViewBox, recognizeShape, REGISTRY, menuLabel, type Block, type Doc, type DrawingBlock, type TextBlock } from "@leon/core";
import { BACKDROPS, CARD_ASSETS, COVERS, DOC_COLORS, STYLES, TEXT_COLORS, WASHIS } from "./style-assets.ts";
import { DrawingStrokeShape } from "./BlockView.tsx";
import { textOf } from "./SettingsView";

// Shared easing — one curve for every overlay so motion reads as one system.
export const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

// --- tab strip ---------------------------------------------------------------

export function TabStrip({ tabs, active, onPick, onClose, showPills, sideOpen, onToggleSide, sideDot, onHome, muted, onToggleMute, infoOpen, onToggleInfo, onNewTab, onCreateReminder, onLearnReminders }: {
  tabs: { id: string; title: string }[];
  active: string;
  onPick: (id: string) => void;
  onClose: (id: string) => void;
  showPills: boolean;
  sideOpen: boolean;
  onToggleSide: () => void;
  sideDot: boolean;
  onHome: () => void;
  muted: boolean;
  onToggleMute: () => void;
  infoOpen: boolean;
  onToggleInfo: () => void;
  onNewTab: () => void;
  onCreateReminder: () => void;
  onLearnReminders: () => void;
}) {
  // SCR-17 — macOS-style tab bar: window chrome flanks the document pills
  // (sidebar toggle + notification dot · Home · pills · mute bell · info
  // toggle). The ✕ rides hover on inactive pills and stays visible on the
  // active one; View ▸ Tab Bar (Settings ▸ Appearance) hides the pills,
  // the chrome remains.
  // CMP-52 — the bell is the notification centre's trigger: it opens the
  // popover; the slash carries the muted state (the mute row lives inside).
  const [notifOpen, setNotifOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement | null>(null);
  return (
    <div className="tabbar" data-testid="tab-bar">
      <div className="tabbar-side">
        <button
          className="tabbar-btn"
          data-testid="tabbar-side"
          title="Toggle sidebar"
          aria-pressed={sideOpen}
          onClick={onToggleSide}
        >
          ☰<span className="tabbar-chev" aria-hidden>▾</span>
          {sideDot && <span className="tabbar-dot" data-testid="tabbar-side-dot" />}
        </button>
        <button className="tabbar-btn" data-testid="tabbar-home" title="Home" onClick={onHome}>
          ⌂
        </button>
      </div>
      {showPills && (
        <div
          className="tabstrip"
          data-testid="tab-strip"
          role="tablist"
          onKeyDown={(e) => {
            // FEAT-40 — the strip's keyboard path: arrows move focus between
            // tabs (wrapping at both ends), Enter/Space activate the focused
            // tab (native buttons), Delete/Backspace close it.
            const pickers = Array.from(
              e.currentTarget.querySelectorAll<HTMLButtonElement>(
                'button[data-testid^="tab-"]:not([data-testid^="tab-close-"])',
              ),
            );
            const idx = pickers.findIndex((b) => b === document.activeElement);
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              if (pickers.length === 0) return;
              e.preventDefault();
              const dir = e.key === "ArrowRight" ? 1 : -1;
              const next = idx < 0 ? pickers[0] : pickers[(idx + dir + pickers.length) % pickers.length];
              next?.focus();
            } else if ((e.key === "Delete" || e.key === "Backspace") && idx >= 0) {
              e.preventDefault();
              const id = pickers[idx]?.getAttribute("data-testid")?.slice("tab-".length);
              if (id) onClose(id);
            }
          }}
        >
          {tabs.map((t) => (
            <div key={t.id} className={"tab" + (t.id === active ? " on" : "")} role="tab">
              <button data-testid={"tab-" + t.id} onClick={() => onPick(t.id)}>
                <span className="trunc">{t.title}</span>
              </button>
              <button
                className="tab-close"
                data-testid={"tab-close-" + t.id}
                title="Close tab"
                onClick={() => onClose(t.id)}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="tabbar-right">
        <button className="tabbar-btn" data-testid="tabbar-plus" title="New tab" onClick={onNewTab}>
          ＋
        </button>
        <button
          className="tabbar-btn"
          data-testid="tabbar-bell"
          ref={bellRef}
          title={muted ? "Notification centre (muted)" : "Notification centre"}
          aria-pressed={muted}
          onClick={() => setNotifOpen((v) => !v)}
        >
          {muted ? "🔕" : "🔔"}
        </button>
        <button
          className="tabbar-btn"
          data-testid="tabbar-info"
          title="Toggle info panel"
          aria-pressed={infoOpen}
          onClick={onToggleInfo}
        >
          ▥<span className="tabbar-chev" aria-hidden>▾</span>
        </button>
        {notifOpen && (
          <NotifCentre
            muted={muted}
            onToggleMute={onToggleMute}
            onCreateReminder={onCreateReminder}
            onLearnReminders={onLearnReminders}
            onClose={() => setNotifOpen(false)}
            ignoreRef={bellRef}
          />
        )}
      </div>
    </div>
  );
}

// --- notification centre (CMP-52) ----------------------------------------------
// The tab-strip bell is the centre's trigger: it opens a "Notifications"
// popover with Activity / Reminders segmented tabs, placeholder rows, centred
// empty copy and one accent pill action per tab (idea capture 2026-12-21).
// Leon is local-first — the activity feed has no transport yet, so the empty
// state IS the honest state, and "Enable Push Notifications" is a device
// preference flag. Mute moved inside: the bell's slash carries the state.
export function NotifCentre({ muted, onToggleMute, onCreateReminder, onLearnReminders, onClose, ignoreRef }: {
  muted: boolean;
  onToggleMute: () => void;
  onCreateReminder: () => void;
  onLearnReminders: () => void;
  onClose: () => void;
  /** the bell button — a pointerdown on it must not close before its click toggles */
  ignoreRef: { current: HTMLButtonElement | null };
}) {
  const [tab, setTab] = useState<"activity" | "reminders">("activity");
  const [pushOn, setPushOn] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t === null) return;
      if (ref.current !== null && ref.current.contains(t)) return;
      if (ignoreRef.current !== null && ignoreRef.current.contains(t)) return;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <div className="notif-pop" data-testid="notif-pop" ref={ref} role="dialog" aria-label="Notifications">
      <div className="notif-head">
        <strong>Notifications</strong>
        <span className="notif-head-btns">
          <button className="notif-hbtn" data-testid="notif-add" title="New notification" aria-label="New notification">＋</button>
          <button className="notif-hbtn" data-testid="notif-more" title="More options" aria-label="More options">…</button>
          <button className="notif-hbtn" data-testid="notif-info" title="About notifications" aria-label="About notifications">ℹ</button>
        </span>
      </div>
      <div className="notif-seg" role="tablist" aria-label="Notification sections">
        <button
          role="tab"
          aria-selected={tab === "activity"}
          className={"notif-tab" + (tab === "activity" ? " on" : "")}
          data-testid="notif-tab-activity"
          onClick={() => setTab("activity")}
        >
          Activity
        </button>
        <button
          role="tab"
          aria-selected={tab === "reminders"}
          className={"notif-tab" + (tab === "reminders" ? " on" : "")}
          data-testid="notif-tab-reminders"
          onClick={() => setTab("reminders")}
        >
          Reminders
        </button>
      </div>
      {tab === "activity" ? (
        <div className="notif-body">
          <div className="notif-skel" aria-hidden />
          <div className="notif-skel" aria-hidden />
          <div className="notif-skel" aria-hidden />
          <p className="notif-empty" data-testid="notif-activity-empty">
            No notifications yet — You&apos;ll be notified here when someone mentions you, writes a comment on your document or replies to your comments
          </p>
          <button className="notif-pill" data-testid="notif-push" onClick={() => setPushOn(true)}>
            {pushOn ? "Push Notifications Enabled" : "Enable Push Notifications"}
          </button>
        </div>
      ) : (
        <div className="notif-body">
          <div className="notif-skel" aria-hidden />
          <div className="notif-skel" aria-hidden />
          <p className="notif-empty" data-testid="notif-reminders-empty">
            Create a reminder to never forget tasks or ideas
          </p>
          <button className="notif-pill" data-testid="notif-create" onClick={() => { onCreateReminder(); onClose(); }}>
            Create Reminder
          </button>
          <button className="notif-link" data-testid="notif-learn" onClick={() => { onLearnReminders(); onClose(); }}>
            Learn More About Reminders
          </button>
        </div>
      )}
      <div className="notif-foot">
        <button
          className="notif-mute"
          data-testid="notif-mute"
          aria-pressed={muted}
          title={muted ? "Unmute notifications" : "Mute notifications"}
          onClick={onToggleMute}
        >
          {muted ? "🔕 Notifications muted" : "🔔 Notifications on"}
        </button>
      </div>
    </div>
  );
}

// --- style tab ----------------------------------------------------------------

export function StyleTab({ styling, themeId, patch }: {
  styling: Record<string, unknown>;
  themeId: string;
  patch: (p: Record<string, unknown>) => void;
}) {
  const backdrop = typeof styling.backdrop === "string" ? styling.backdrop : "";
  const cover = typeof styling.coverImage === "string" ? styling.coverImage : "";
  const sep = typeof styling.separatorStyle === "string" ? styling.separatorStyle : "";
  const font = typeof styling.fontFamily === "string" ? styling.fontFamily : "system";
  const wide = styling.pageWidthType === "full";
  return (
    <div className="style-tab" data-testid="style-tab">
      <div className="style-cover" data-testid="style-cover" style={cover ? { backgroundImage: `url("${cover}")` } : undefined}>
        <span className="style-cover-name">{themeId}</span>
      </div>
      <div className="row">
        <button data-testid="styles-all" onClick={() => patch({ __openLibrary: true })}>All Styles</button>
        <button data-testid="styles-tailored" className={themeId === "Tailored Style" ? "on" : ""}>Tailored Style</button>
      </div>
      {styling.__openLibrary === true && (
        <div className="style-library" data-testid="style-library">
          {STYLES.map((s) => (
            <button
              key={s.name}
              data-testid={"style-" + s.name}
              className="style-card"
              style={{ backgroundImage: `url("${s.backdrop}")` }}
              onClick={() => patch({
                backdrop: `image("${s.backdrop}", "leon")`,
                fontFamily: s.fontFamily,
                coverImage: s.cover ?? "",
                __library: s.name,
                __openLibrary: false,
              })}
            >
              <span>{s.name}</span>
            </button>
          ))}
        </div>
      )}

      <span className="info-sep">Color</span>
      <div className="style-row" data-testid="style-backdrops">
        {BACKDROPS.map((b) => (
          <button
            key={b}
            className={"swatch" + (backdrop.includes(b) ? " on" : "")}
            style={{ backgroundImage: `url("${b}")` }}
            title={b.split("/").pop()}
            data-testid={"backdrop-" + b.split("/").pop()}
            onClick={() => patch({ backdrop: `image("${b}", "leon")`, __library: "Tailored Style" })}
          />
        ))}
      </div>
      <div className="style-row">
        {DOC_COLORS.map((c) => (
          <button
            key={c}
            className={"swatch pair" + (styling.backgroundColor === c ? " on" : "")}
            style={{ background: `linear-gradient(135deg, ${c.split(" ")[0]} 50%, ${c.split(" ")[1]} 50%)` }}
            data-testid={"doccolor-" + c.split(" ")[0]}
            onClick={() => patch({ backgroundColor: c, __library: "Tailored Style" })}
          />
        ))}
      </div>
      <div className="style-row">
        {TEXT_COLORS.map((c) => (
          <button
            key={c}
            className={"swatch pair" + (styling.color === c ? " on" : "")}
            style={{ background: `linear-gradient(135deg, ${c.split(" ")[0]} 50%, ${c.split(" ")[1]} 50%)` }}
            data-testid={"textcolor-" + c.split(" ")[0]}
            onClick={() => patch({ color: c, __library: "Tailored Style" })}
          />
        ))}
      </div>

      <span className="info-sep">Cover</span>
      <div className="style-row">
        {COVERS.map((c) => (
          <button
            key={c}
            className={"swatch" + (cover === c ? " on" : "")}
            style={{ backgroundImage: `url("${c}")` }}
            data-testid={"cover-" + c.split("/").pop()}
            onClick={() => patch({ coverImage: cover === c ? "" : c, __library: "Tailored Style" })}
          />
        ))}
      </div>

      <span className="info-sep">Separator Style</span>
      <div className="style-row">
        <button
          className={"swatch-line" + (sep === "line" || sep === "" ? " on" : "")}
          data-testid="sep-line"
          onClick={() => patch({ separatorStyle: "line" })}
        >
          —
        </button>
        {WASHIS.map((w) => (
          <button
            key={w}
            className={"swatch" + (sep.includes(w) ? " on" : "")}
            style={{ backgroundImage: `url("${w}")` }}
            data-testid={"sep-" + w.split("/").pop()}
            onClick={() => patch({ separatorStyle: `washi(image, "${w}", "leon")` })}
          />
        ))}
      </div>

      <span className="info-sep">Font</span>
      <div className="style-row fonts">
        {([["system", "Aa"], ["system-serif", "Ss"], ["system-mono", "00"], ["system-rounded", "Rr"]] as const).map(([f, label]) => (
          <button
            key={f}
            className={"fontbtn" + (font === f ? " on" : "")}
            data-testid={"font-" + f}
            style={{ fontFamily: f === "system" ? undefined : f === "system-serif" ? "Georgia, serif" : f === "system-mono" ? "ui-monospace, monospace" : "ui-rounded, sans-serif" }}
            onClick={() => patch({ fontFamily: f, __library: "Tailored Style" })}
          >
            {label}
          </button>
        ))}
      </div>

      <span className="info-sep">Advanced</span>
      <label className="toggle-row">
        <span>Wide page</span>
        <input
          type="checkbox"
          data-testid="wide-page"
          checked={wide}
          onChange={(e) => patch({ pageWidthType: e.target.checked ? "full" : "narrow" })}
        />
      </label>
    </div>
  );
}

// --- info tab -----------------------------------------------------------------

export interface HistoryEntry { at: number; label: string; blocks: Block[] }
/** FEAT-08 — `blockId` anchors a comment to a block so the author's presence
 *  caret can sit where the comment does; comments raised before the layer
 *  carry none and place no caret. */
export interface Comment { id: string; author: string; text: string; at: number; blockId?: string }

export function InfoTab({ doc, location, backlinks, comments, history, starred, author, collections,
  onAddComment, onRestore, onStar, onDelete, onPresent, onMove }: {
  doc: Doc;
  location: string;
  backlinks: { id: string; title: string }[];
  comments: Comment[];
  history: HistoryEntry[];
  starred: boolean;
  author: string;
  collections: { id: string; name: string }[];
  onAddComment: (text: string) => void;
  onRestore: (h: HistoryEntry) => void;
  onStar: () => void;
  onDelete: () => void;
  onPresent: () => void;
  onMove: (colId: string) => void;
}) {
  const [segment, setSegment] = useState<"page" | "actions">("page");
  const [comment, setComment] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [review, setReview] = useState<Set<string>>(new Set());
  const [moveOpen, setMoveOpen] = useState(false);
  // idea's `stamp` is a sync token ("stamp-demo-0001"), not a date — V8's
  // lenient parser turns even that into 1/1/2001. Trust it only when it looks
  // like a date; the one real date in the model is `modified`.
  const stampDate = doc.stamp && /^\d/.test(doc.stamp) ? new Date(doc.stamp) : null;
  const created = stampDate && !isNaN(stampDate.getTime()) && stampDate.getFullYear() > 1900
    ? stampDate.toLocaleDateString()
    : doc.modified ? doc.modified.toLocaleDateString() : "—";
  return (
    <div className="info-tab" data-testid="info-tab">
      <div className="row segments">
        <button className={segment === "page" ? "on" : ""} data-testid="seg-page" onClick={() => setSegment("page")}>Page Info</button>
        <button className={segment === "actions" ? "on" : ""} data-testid="seg-actions" onClick={() => setSegment("actions")}>Actions</button>
      </div>
      {segment === "page" ? (
        <>
          <section>
            <span className="info-sep">Properties</span>
            <span className="info-row" data-testid="info-created">Created · {created}</span>
            <span className="info-row">Updated · {doc.modified ? doc.modified.toLocaleDateString() : "—"}</span>
            <span className="info-row" data-testid="info-author">Author · {author}</span>
            <span className="info-row">Type · {doc.isDailyNote ? "Daily note" : "Document"}</span>
          </section>
          <section>
            <span className="info-sep">Document review</span>
            {([["grammar", "Check grammar and spelling"], ["feedback", "Get feedback on structure"],
               ["tone", "Check tone of voice"], ["clarity", "Ensure clarity"]] as const).map(([key, label]) => (
              <button
                key={key}
                className="info-btn review"
                data-testid={"review-" + key}
                aria-pressed={review.has(key)}
                onClick={() => setReview((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; })}
              >
                {review.has(key) ? "◼" : "◻"} {label}
              </button>
            ))}
          </section>
          <section>
            <span className="info-sep">Location</span>
            <span className="info-row" data-testid="info-location">📁 {location}</span>
          </section>
          <section>
            <span className="info-sep">Backlinks · {backlinks.length}</span>
            {backlinks.length === 0 ? (
              <span className="info-row muted">No documents link here yet.</span>
            ) : backlinks.map((b) => (
              <span key={b.id} className="info-row">🔗 {b.title}</span>
            ))}
          </section>
          <section>
            <span className="info-sep">Comments · {comments.length}</span>
            {comments.map((c) => (
              <span key={c.id} className="info-row">💬 {c.author}: {c.text}</span>
            ))}
            <div className="row">
              <input
                data-testid="comment-input"
                value={comment}
                placeholder="Add a comment…"
                onChange={(e) => setComment(e.target.value)}
              />
              <button
                data-testid="comment-add"
                onClick={() => { if (comment.trim()) { onAddComment(comment.trim()); setComment(""); } }}
              >
                Add
              </button>
            </div>
          </section>
        </>
      ) : (
        <>
          <section>
            <span className="info-sep">Actions</span>
            <button className="info-btn" data-testid="act-present" onClick={onPresent}>▶ Present</button>
            <button className="info-btn" data-testid="act-move" aria-expanded={moveOpen} onClick={() => setMoveOpen((v) => !v)}>⤷ Move to…</button>
            {moveOpen && (
              <div className="move-pop" data-testid="move-pop">
                {collections.length === 0 ? (
                  <span className="info-row muted">No collections yet — create one in the sidebar.</span>
                ) : collections.map((c) => (
                  <button key={c.id} className="info-btn" data-testid={"move-to-" + c.id} onClick={() => { onMove(c.id); setMoveOpen(false); }}>
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            <button className="info-btn" data-testid="act-star" onClick={onStar}>{starred ? "★ Unstar" : "☆ Star document"}</button>
            <button className="info-btn" data-testid="act-backups" onClick={() => setShowHistory((v) => !v)}>
              🕘 View backups
            </button>
            <button className="info-btn danger" data-testid="act-delete" onClick={onDelete}>🗑 Delete</button>
          </section>
          {showHistory && (
            <section data-testid="history-list">
              <span className="info-sep">Version history · {history.length}</span>
              {history.length === 0 ? (
                <span className="info-row muted">No backups yet — edit a block to create one.</span>
              ) : history.map((h, i) => (
                <button key={i} className="info-btn" data-testid={"history-" + i} onClick={() => onRestore(h)}>
                  ⟲ {new Date(h.at).toLocaleTimeString()} · {h.label}
                </button>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}

// --- insert / format tabs -----------------------------------------------------

// idea's Insert taxonomy (captured 2026-12-19): a searchable, grouped palette.
// Every item inserts a fresh block, optionally pre-styled — a Card is a page
// block with textStyle "card", a Task list is a text block with listStyle
// "task". `key` doubles as the testid suffix, so items that repeat across
// groups (Table appears in Suggested, Rich blocks, Collections) stay unique.
export interface InsertItem {
  key: string;
  label: string;
  icon: string;
  type: Block["type"];
  init?: Record<string, unknown>;
  exclusive?: boolean;
}
export interface InsertGroup { id: string; label: string; items: InsertItem[] }

const mkItem = (key: string, label: string, type: Block["type"], init?: Record<string, unknown>, icon?: string): InsertItem => ({
  key, label, type, init,
  icon: icon ?? REGISTRY[type].icon,
  exclusive: REGISTRY[type].exclusive,
});

export const INSERT_GROUPS: InsertGroup[] = [
  { id: "suggested", label: "Suggested", items: [
    mkItem("page", "Page", "page"),
    mkItem("card", "Card", "page", { textStyle: "card" }),
    mkItem("task-list", "Task list", "text", { listStyle: "task" }, "☑"),
    mkItem("table", "Table", "table"),
    mkItem("whiteboard", "Whiteboard", "whiteboard"),
    mkItem("image", "Image", "image"),
    mkItem("file", "File", "file"),
    mkItem("page-break", "Page break", "line", { lineStyle: "pageBreak" }, "␌"),
  ]},
  { id: "rich", label: "Rich blocks", items: [
    mkItem("rich-table", "Table", "table"),
    mkItem("smart-link", "Smart link", "richUrl"),
    mkItem("rich-whiteboard", "Whiteboard", "whiteboard"),
    mkItem("drawing", "Drawing", "drawing"),
    mkItem("code", "Code block", "code"),
    mkItem("math", "Formula", "math"),
    mkItem("mermaid", "Mermaid", "diagram"),
    mkItem("embed", "Embed", "embed"),
    mkItem("diff", "Diff", "diff"),
  ]},
  { id: "collections", label: "Collections", items: [
    mkItem("collection", "Collection", "collection"),
    mkItem("collections-table", "Table", "table"),
  ]},
  { id: "nested", label: "Nested content", items: [
    mkItem("nested-page", "Page", "page"),
    mkItem("nested-card", "Card", "page", { textStyle: "card" }),
  ]},
  { id: "separators", label: "Separators", items: [
    mkItem("sep-light", "Light", "line", { lineStyle: "light" }, "─"),
    mkItem("sep-regular", "Regular", "line", { lineStyle: "regular" }, "━"),
    mkItem("sep-strong", "Strong", "line", { lineStyle: "strong" }, "▬"),
    mkItem("sep-page-break", "Page break", "line", { lineStyle: "pageBreak" }, "␌"),
  ]},
  { id: "media", label: "Media", items: [
    mkItem("media-image", "Image", "image"),
    mkItem("media-file", "File", "file"),
    mkItem("video", "Video", "video"),
    mkItem("audio", "Audio", "audio"),
  ]},
  { id: "lists", label: "Lists", items: [
    mkItem("list-bullet", "Bulleted list", "text", { listStyle: "bullet" }, "•"),
    mkItem("list-task", "Task list", "text", { listStyle: "task" }, "☑"),
    mkItem("list-toggle", "Toggle list", "text", { listStyle: "toggle" }, "▸"),
    mkItem("list-numbered", "Numbered list", "text", { listStyle: "numbered" }, "1."),
  ]},
  { id: "styles", label: "Text styles", items: [
    mkItem("style-title", "Title", "text", { textStyle: "h1" }, "T"),
    mkItem("style-subtitle", "Subtitle", "text", { textStyle: "h2" }, "T"),
    mkItem("style-heading", "Heading", "text", { textStyle: "h3" }, "T"),
    mkItem("style-strong", "Strong", "text", { markdown: "**Strong**" }, "B"),
    mkItem("style-body", "Body", "text", undefined, "¶"),
    mkItem("style-caption", "Caption", "text", { textStyle: "caption" }, "a"),
  ]},
  { id: "components", label: "Components", items: [
    mkItem("toc", "Table of contents", "toc"),
    mkItem("status", "Status", "status"),
    mkItem("progress", "Progress", "progress"),
    mkItem("accordion", "Accordion", "accordion"),
    mkItem("unknown", "Raw payload", "unknown", undefined, "❓"),
  ]},
];

export function InsertTab({ onInsert }: { onInsert: (t: Block["type"], init?: Record<string, unknown>) => void }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const groups: InsertGroup[] = needle
    ? INSERT_GROUPS
        .map((g) => ({ ...g, items: g.items.filter((i) => i.label.toLowerCase().includes(needle)) }))
        .filter((g) => g.items.length > 0)
    : INSERT_GROUPS;
  return (
    <div className="insert-tab" data-testid="insert-tab">
      <p className="insert-hint">Drag and drop any item to the document</p>
      <input
        className="insert-search"
        data-testid="insert-search"
        placeholder="Search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {groups.map((g) => (
        <div className="insert-group" key={g.id} data-testid={"insert-group-" + g.id}>
          <span className="info-sep">{g.label}</span>
          {g.items.map((i) => (
            <button key={i.key} data-testid={"insert-" + i.key} onClick={() => onInsert(i.type, i.init)}>
              <span className="insert-icon" aria-hidden>{i.icon}</span>
              <span className="trunc">{i.label}</span>
              {i.exclusive && <span className="insert-excl" title="LEON-exclusive">✦</span>}
            </button>
          ))}
          {g.id === "collections" && !needle && (
            <span className="insert-note">Gallery and kanban live in the sidebar Collections section.</span>
          )}
        </div>
      ))}
      {groups.length === 0 && (
        <span className="insert-note" data-testid="insert-empty">No items match “{q.trim()}”.</span>
      )}
    </div>
  );
}

// idea's Format panel (captured 2026-12-19): TITLES / CONTENT / GROUPS /
// inline grid / DECORATIONS / COLOR / FONT. Text blocks get the full stack;
// page blocks get the Groups switch (Page ↔ Card); anything else says so.
export function FormatTab({ block, onFormat, onPatch }: {
  block: Block | undefined;
  onFormat: (patch: Partial<TextBlock>) => void;
  onPatch?: (patch: Record<string, unknown>) => void;
}) {
  if (!block) return <div className="info-tab muted" data-testid="format-tab">Select a text block to format it.</div>;
  if (block.type !== "text") {
    return (
      <div className="info-tab format-tab" data-testid="format-tab">
        {block.type === "page" ? (
          <section>
            <span className="info-sep">Groups</span>
            <div className="row">
              <button
                className={((block as { textStyle?: string }).textStyle ?? "page") === "page" ? "on" : ""}
                data-testid="fmt-group-page"
                onClick={() => onPatch?.({ textStyle: "page" })}
              >
                Page
              </button>
              <button
                className={(block as { textStyle?: string }).textStyle === "card" ? "on" : ""}
                data-testid="fmt-group-card"
                onClick={() => onPatch?.({ textStyle: "card" })}
              >
                Card
              </button>
            </div>
          </section>
        ) : (
          <span className="info-row muted">{menuLabel(block.type)} has no format controls — select a text block.</span>
        )}
        {block.type === "page" && (
          <section>
            <span className="info-sep">Background</span>
            <div className="row">
              {(["plain", "lined", "grid"] as const).map((bg) => (
                <button key={bg} className={((block as { bg?: string }).bg ?? "plain") === bg ? "on" : ""} data-testid={"fmt-bg-" + bg} onClick={() => onPatch?.({ bg })}>
                  {bg[0].toUpperCase() + bg.slice(1)}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }
  const b = block as TextBlock;
  const wrap = (pre: string, post: string) => {
    const md = b.markdown ?? "";
    onFormat({
      markdown: md.startsWith(pre) && md.endsWith(post) && md.length >= pre.length + post.length
        ? md.slice(pre.length, md.length - post.length)
        : pre + md + post,
    });
  };
  const toggleDeco = (d: "callout" | "quote") => {
    const cur = b.decorations ?? [];
    onFormat({ decorations: cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d] });
  };
  return (
    <div className="info-tab format-tab" data-testid="format-tab">
      <section>
        <span className="info-sep">Titles</span>
        <div className="row">
          {([["h1", "Title"], ["h2", "Subtitle"], ["h3", "Heading"]] as const).map(([s, label]) => (
            <button
              key={s}
              className={(b.textStyle === s) ? "on" : ""}
              data-testid={"textstyle-" + s}
              onClick={() => onFormat({ textStyle: b.textStyle === s ? undefined : s })}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
      <section>
        <span className="info-sep">Turn into</span>
        <div className="row">
          <button className={!b.textStyle && !b.listStyle ? "on" : ""} data-testid="fmt-turn-text" onClick={() => onFormat({ textStyle: undefined, listStyle: undefined })}>Text</button>
          <button className={b.listStyle === "bullet" ? "on" : ""} data-testid="fmt-turn-bullet" onClick={() => onFormat({ textStyle: undefined, listStyle: "bullet" })}>Bullet</button>
          <button className={b.listStyle === "numbered" ? "on" : ""} data-testid="fmt-turn-numbered" onClick={() => onFormat({ textStyle: undefined, listStyle: "numbered" })}>Numbered</button>
          <button className={b.listStyle === "task" ? "on" : ""} data-testid="fmt-turn-task" onClick={() => onFormat({ textStyle: undefined, listStyle: "task" })}>Task</button>
          <button className={b.listStyle === "toggle" ? "on" : ""} data-testid="fmt-turn-toggle" onClick={() => onFormat({ textStyle: undefined, listStyle: "toggle" })}>Toggle</button>
        </div>
      </section>
      <section>
        <span className="info-sep">Content</span>
        <div className="row">
          <button
            className={/^\*\*.*\*\*$/.test(b.markdown ?? "") ? "on" : ""}
            data-testid="fmt-strong"
            onClick={() => wrap("**", "**")}
          >
            Strong
          </button>
          <button className={b.textStyle === undefined ? "on" : ""} data-testid="textstyle-text" onClick={() => onFormat({ textStyle: undefined })}>
            Body
          </button>
          <button
            className={b.textStyle === "caption" ? "on" : ""}
            data-testid="textstyle-caption"
            onClick={() => onFormat({ textStyle: "caption" })}
          >
            Caption
          </button>
        </div>
      </section>
      <section>
        <span className="info-sep">Inline</span>
        <div className="fmt-grid">
          <button data-testid="fmt-bold" title="Bold" onClick={() => wrap("**", "**")}>B</button>
          <button data-testid="fmt-italic" title="Italic" onClick={() => wrap("*", "*")}>I</button>
          <button data-testid="fmt-strike" title="Strikethrough" onClick={() => wrap("~~", "~~")}><s>S</s></button>
          <button data-testid="fmt-code" title="Code" onClick={() => wrap("`", "`")}><code>`x`</code></button>
          <button data-testid="fmt-sub" title="Subscript" onClick={() => wrap("$$_", "$$")}>x₂</button>
          <button data-testid="fmt-sup" title="Superscript" onClick={() => wrap("$$^", "$$")}>x²</button>
          {([["task", "☑", "Checklist"], ["bullet", "•", "Bulleted list"], ["numbered", "1.", "Numbered list"], ["toggle", "▸", "Toggle list"]] as const).map(([s, glyph, title]) => (
            <button
              key={s}
              title={title}
              className={b.listStyle === s ? "on" : ""}
              data-testid={"liststyle-" + s}
              onClick={() => onFormat({ listStyle: b.listStyle === s ? undefined : s })}
            >
              {glyph}
            </button>
          ))}
        </div>
      </section>
      <section>
        <span className="info-sep">Decorations</span>
        <div className="row">
          <button
            className={(b.decorations ?? []).includes("callout") ? "on" : ""}
            data-testid="fmt-deco-callout"
            onClick={() => toggleDeco("callout")}
          >
            Callout
          </button>
          <button
            className={(b.decorations ?? []).includes("quote") ? "on" : ""}
            data-testid="fmt-deco-quote"
            onClick={() => toggleDeco("quote")}
          >
            Quote
          </button>
        </div>
      </section>
      <section>
        <span className="info-sep">Color</span>
        <div className="style-row">
          {TEXT_COLORS.map((c) => (
            <button
              key={c}
              className={"swatch pair" + (b.color === c ? " on" : "")}
              style={{ background: `linear-gradient(135deg, ${c.split(" ")[0]} 50%, ${c.split(" ")[1]} 50%)` }}
              data-testid={"fmt-color-" + c.split(" ")[0]}
              onClick={() => onFormat({ color: b.color === c ? undefined : c })}
            />
          ))}
        </div>
      </section>
      <section>
        <span className="info-sep">Font</span>
        <div className="style-row fonts">
          {([["system", "Aa"], ["serif", "Ss"], ["mono", "00"], ["rounded", "Rr"]] as const).map(([f, label]) => (
            <button
              key={f}
              className={"fontbtn" + ((b.font ?? "system") === f ? " on" : "")}
              data-testid={"fmt-font-" + f}
              style={{ fontFamily: f === "system" ? undefined : f === "serif" ? "Georgia, serif" : f === "mono" ? "ui-monospace, monospace" : "ui-rounded, sans-serif" }}
              onClick={() => onFormat({ font: f })}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

// --- find & replace -----------------------------------------------------------

// --- floating edit bar (idea form) ----------------------------------------
// idea parks block actions in a bar at the bottom of the document pane while a
// block is focused — format buttons for text, and the page/card switch for
// subpages. LEON keeps the same job over the main pane, on the shared EASE.
// --- outline navigation (feature: idea's sidebar Table of Contents) ---------------

/** Strip inline markdown so outline labels read as plain text. */
function outlinePlain(s: string): string {
  return s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function OutlineNav({ blocks, editing, onJump }: {
  blocks: Block[];
  editing: number | null;
  onJump: (i: number) => void;
}) {
  const rows: { i: number; level: number; label: string; task?: boolean; checked?: boolean }[] = [];
  blocks.forEach((b, i) => {
    const ind = b.indentationLevel ?? 0;
    if (b.type === "text") {
      const lvl = b.textStyle === "h1" ? 0 : b.textStyle === "h2" ? 1 : b.textStyle === "h3" ? 2 : b.textStyle === "h4" ? 3 : -1;
      if (lvl >= 0) rows.push({ i, level: lvl + ind, label: outlinePlain(b.markdown) || "Untitled heading" });
      else if (b.listStyle === "task") rows.push({ i, level: ind + 1, label: outlinePlain(b.markdown) || "Task", task: true, checked: b.checked });
    } else if (b.type === "page") {
      rows.push({ i, level: ind, label: b.title || "Untitled page" });
    }
  });
  if (rows.length === 0) return <div className="outline-empty muted">No headings yet</div>;
  return (
    <div className="outline-nav" data-testid="outline-nav">
      {rows.map((r) => (
        <button
          key={r.i}
          className={"outline-row" + (editing === r.i ? " on" : "")}
          data-testid={"outline-" + r.i}
          style={{ paddingLeft: 9 + r.level * 14 }}
          onClick={() => onJump(r.i)}
        >
          {r.task ? <span className="outline-tick" aria-hidden>{r.checked ? "☑" : "☐"}</span> : null}
          <span className="trunc">{r.label}</span>
        </button>
      ))}
    </div>
  );
}

export function EditBar({ block, onFormat, onPageCard, onMove, pos }: {
  pos?: { top: number; left: number };
  block: Block | undefined;
  onFormat: (patch: Partial<TextBlock>) => void;
  onPageCard: (card: boolean) => void;
  onMove: (dir: -1 | 1) => void;
}) {
  if (!block) return null;
  const isText = block.type === "text";
  const isPage = block.type === "page";
  const tb = block as TextBlock;
  const moveBtns = (
    <>
      <span className="bar-sep" />
      <span className="bar-label">Move</span>
      <button data-testid="ebar-move-up" onClick={() => onMove(-1)} aria-label="Move block up">↑</button>
      <button data-testid="ebar-move-down" onClick={() => onMove(1)} aria-label="Move block down">↓</button>
    </>
  );
  return (
    <motion.div className="edit-bar" data-testid="edit-bar" style={pos ? { top: pos.top, left: pos.left, bottom: "auto", transform: "translateX(-50%)" } : undefined}
      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6, transition: { duration: 0.1, ease: EASE }}}
      transition={{ duration: 0.15, ease: EASE }}>
      {isText ? (
        <>
          {( [["", "Aa" ], ["h1", "H1"], ["h2", "H2"], ["h3", "H3"]] as const).map(([s, label]) => (
            <button key={s} className={(tb.textStyle ?? "") === s ? "on" : ""} data-testid={"ebar-ts-" + (s || "text")}
              onClick={() => onFormat({ textStyle: s === "" ? undefined : s })}>{label}</button>
          ))}
          <span className="bar-sep" />
          <button data-testid="ebar-bold" onClick={() => onFormat({ markdown: `**${tb.markdown}**` })}>B</button>
          <button data-testid="ebar-italic" onClick={() => onFormat({ markdown: `*${tb.markdown}*` })}>I</button>
          <button data-testid="ebar-sub" title="Subscript" onClick={() => onFormat({ markdown: `$$_${tb.markdown}$$` })}>x₂</button>
          <button data-testid="ebar-sup" title="Superscript" onClick={() => onFormat({ markdown: `$$^${tb.markdown}$$` })}>x²</button>
          <span className="bar-sep" />
          {(["bullet", "numbered", "task"] as const).map((s) => (
            <button key={s} className={tb.listStyle === s ? "on" : ""} data-testid={"ebar-list-" + s}
              onClick={() => onFormat({ listStyle: s })}>{s === "bullet" ? "•" : s === "numbered" ? "1." : "☐"}</button>
          ))}
        </>
      ) : isPage ? (
        <>
          <span className="bar-label">Page type</span>
          <button className={block.textStyle !== "card" ? "on" : ""} data-testid="ebar-page" onClick={() => onPageCard(false)}>Page</button>
          <button className={block.textStyle === "card" ? "on" : ""} data-testid="ebar-card" onClick={() => onPageCard(true)}>Card</button>
          {moveBtns}
        </>
      ) : (
        <>{moveBtns}</>
      )}
    </motion.div>
  );
}

export function FindBar({ onClose, blocks, onReplaceAll, onHit }: {
  onClose: () => void;
  blocks: Block[];
  onReplaceAll: (find: string, repl: string) => void;
  onHit: (i: number | null) => void;
}) {
  const [find, setFind] = useState("");
  const [repl, setRepl] = useState("");
  const [sel, setSel] = useState(0);
  // SCR-12 — recursive scan: every match in document order across the whole
  // block tree (subpages are nested children), each tagged with the top-level
  // row it tints and scrolls into view.
  const hits = useMemo(() => {
    if (!find) return [] as number[];
    const q = find.toLowerCase();
    const out: number[] = [];
    const visit = (b: Block, row: number) => {
      const md = b.type === "text" || b.type === "table" || b.type === "code"
        ? String((b as { markdown?: string }).markdown ?? "") : "";
      if (md) { const n = md.toLowerCase().split(q).length - 1; for (let k = 0; k < n; k++) out.push(row); }
      const kids = (b as { children?: Block[] }).children;
      if (Array.isArray(kids)) for (const c of kids) visit(c, row);
    };
    blocks.forEach((b, i) => visit(b, i));
    return out;
  }, [find, blocks]);
  const count = hits.length;
  useEffect(() => {
    const row = hits[sel];
    onHit(row ?? null);
    if (row !== undefined) document.querySelector('[data-testid="block-' + row + '"]')?.scrollIntoView({ block: "center" });
  }, [hits, sel, onHit]);
  const step = (dir: number) => setSel((s) => (count ? (s + dir + count) % count : 0));
  return (
    <motion.div className="findbar" data-testid="find-bar"
      initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6, transition: { duration: 0.1, ease: EASE }}}
      transition={{ duration: 0.15, ease: EASE }}>
      <input
        data-testid="find-input"
        autoFocus
        value={find}
        placeholder="Find"
        onChange={(e) => { setFind(e.target.value); setSel(0); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); step(e.shiftKey ? -1 : 1); } }}
      />
      <span className="muted" data-testid="find-count">
        {count === 0 ? "0 matches" : `${sel + 1} of ${count} match${count === 1 ? "" : "es"}`}
      </span>
      <button data-testid="find-prev" aria-label="Previous match" onClick={() => step(-1)}>↑</button>
      <button data-testid="find-next" aria-label="Next match" onClick={() => step(1)}>↓</button>
      <input
        data-testid="replace-input"
        value={repl}
        placeholder="Replace"
        onChange={(e) => setRepl(e.target.value)}
      />
      <button data-testid="replace-all" onClick={() => onReplaceAll(find, repl)}>Replace all</button>
      <button onClick={() => { onHit(null); onClose(); }}>✕</button>
    </motion.div>
  );
}

// AttachmentsNav — the document's media and links index (feature
// X-sidebar-switcher: idea's Attachments view lists the doc's images, files
// and videos under MEDIA and its smart links under LINKS). Rows jump to their
// block exactly like outline rows; the grouping is idea's, the chrome is
// LEON's — a persistent section instead of a switcher view.
export interface AttRow {
  i: number;
  kind: "media" | "link";
  glyph: string;
  label: string;
}

/** Every attachment-family block in document order, with a display label. */
export function attachmentRows(blocks: Block[]): AttRow[] {
  const rows: AttRow[] = [];
  blocks.forEach((b, i) => {
    if (b.type === "image") rows.push({ i, kind: "media", glyph: "◫", label: b.caption || b.altText || "Image" });
    else if (b.type === "file") rows.push({ i, kind: "media", glyph: "▤", label: b.fileName });
    else if (b.type === "video") rows.push({ i, kind: "media", glyph: "▶", label: b.url });
    else if (b.type === "richUrl") rows.push({ i, kind: "link", glyph: "↗", label: b.title || b.url });
    else if (b.type === "embed") rows.push({ i, kind: "link", glyph: "↗", label: b.title || b.url });
  });
  return rows;
}

export function AttachmentsNav({ blocks, editing, onJump }: {
  blocks: Block[];
  editing: number | null;
  onJump: (i: number) => void;
}) {
  const rows = attachmentRows(blocks);
  if (rows.length === 0)
    return <p className="muted attachments-empty" data-testid="attachments-empty">No attachments yet.</p>;
  const media = rows.filter((r) => r.kind === "media");
  const links = rows.filter((r) => r.kind === "link");
  const group = (title: string, list: AttRow[]) => (
    <>
      <div className="att-group">{title}</div>
      {list.map((r) => (
        <button
          key={r.i}
          className={"outline-row att-row" + (editing === r.i ? " on" : "")}
          data-testid={"att-row-" + r.i}
          title={r.label}
          onClick={() => onJump(r.i)}
        >
          <span className="att-glyph" aria-hidden>{r.glyph}</span>
          <span className="trunc">{r.label}</span>
        </button>
      ))}
    </>
  );
  return (
    <div className="attachments-nav" data-testid="attachments-nav">
      {media.length > 0 && group("Media", media)}
      {links.length > 0 && group("Links", links)}
    </div>
  );
}

// --- quick open ----------------------------------------------------------------

/** Fuzzy ranker: substring wins (word-start bonus); otherwise a subsequence
 *  match with a consecutive-run bonus. Higher is better; -1 = no match. */
function fuzzyScore(q: string, text: string): number {
  const ql = q.toLowerCase(), tl = text.toLowerCase();
  const idx = tl.indexOf(ql);
  if (idx >= 0) return 1000 - idx + ((idx === 0 || /[\s\-/([{"']/.test(tl[idx - 1] ?? "")) ? 100 : 0);
  let ti = 0, score = 0, run = 0;
  for (const ch of ql) {
    const found = tl.indexOf(ch, ti);
    if (found < 0) return -1;
    run = found === ti ? run + 1 : 0;
    score += 1 + run;
    ti = found + 1;
  }
  return score;
}

const DAILY_TITLE = /^(\d{4})\.(\d{2})\.(\d{2})$/;

/** Daily-note titles (YYYY.MM.DD) become idea-style date group headers. */
function dateHeader(title: string): string | null {
  const m = DAILY_TITLE.exec(title.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

interface QuickRow { id: string; openId: string; title: string; subtitle?: string; snippet?: string; header?: string; idx: number; }
interface QuickSec { key: string; label: string; rows: QuickRow[]; }
type QuickDoc = { id: string; title: string; folderName?: string | undefined; text?: string | undefined };
type QuickTask = { id: string; title: string; docId: string; docTitle: string };

export function QuickOpen({ open, docs, tasks, space, onOpen, onClose }: {
  open: boolean;
  docs: QuickDoc[];
  tasks: QuickTask[];
  space: string;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);

  // SCR-10 — the row model. An empty query lists recents grouped like idea's
  // palette: daily notes under date headers (newest first), foldered docs
  // under their folder head, everything else under the space head — each row
  // carrying its space/folder subtitle. A query ranks fuzzy title matches
  // (DOCUMENTS) and adds PAGES (content matches with snippet previews) and
  // TASKS (with their source document) sections.
  const { sections, flat } = useMemo(() => {
    const flat: QuickRow[] = [];
    const sections: QuickSec[] = [];
    const add = (key: string, label: string, rows: Omit<QuickRow, "idx">[]) => {
      const sec: QuickSec = { key, label, rows: [] };
      for (const r of rows) {
        const idx = flat.length;
        flat.push({ ...r, idx });
        sec.rows.push({ ...r, idx });
      }
      sections.push(sec);
    };
    const ql = q.trim();
    if (!ql) {
      const daily: { row: Omit<QuickRow, "idx">; head: string }[] = [];
      const foldered = new Map<string, Omit<QuickRow, "idx">[]>();
      const loose: Omit<QuickRow, "idx">[] = [];
      for (const d of docs) {
        const row: Omit<QuickRow, "idx"> = { id: d.id, openId: d.id, title: d.title, subtitle: d.folderName ?? space };
        const dh = dateHeader(d.title);
        if (dh) daily.push({ row, head: dh });
        else if (d.folderName) { const g = foldered.get(d.folderName) ?? []; g.push(row); foldered.set(d.folderName, g); }
        else loose.push(row);
      }
      daily.sort((a, b) => b.row.title.localeCompare(a.row.title)); // YYYY.MM.DD sorts newest-first
      const rows: Omit<QuickRow, "idx">[] = [];
      for (const { row, head } of daily) rows.push({ ...row, header: head });
      for (const [name, g] of foldered) for (const row of g) rows.push({ ...row, header: name });
      for (const row of loose) rows.push({ ...row, header: space });
      add("docs", "DOCUMENTS", rows);
      return { sections, flat };
    }
    const docHits = docs
      .map((d) => ({ d, s: fuzzyScore(ql, d.title) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s || a.d.title.localeCompare(b.d.title))
      .slice(0, 8);
    const pageHits = docs
      .map((d) => ({ d, i: (d.text ?? "").toLowerCase().indexOf(ql.toLowerCase()) }))
      .filter((x) => x.i >= 0)
      .sort((a, b) => a.i - b.i)
      .slice(0, 8);
    const taskHits = tasks
      .map((t) => ({ t, s: fuzzyScore(ql, t.title) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 8);
    const snip = (text: string, i: number) => {
      const s = Math.max(0, i - 30);
      return (s > 0 ? "…" : "") + text.slice(s, i + ql.length + 50).trim() + "…";
    };
    add("docs", "DOCUMENTS", docHits.map((x) => ({ id: x.d.id, openId: x.d.id, title: x.d.title, subtitle: x.d.folderName ?? space })));
    add("pages", `PAGES (from ${space})`, pageHits.map((x) => ({ id: "pg-" + x.d.id, openId: x.d.id, title: x.d.title, subtitle: x.d.folderName ?? space, snippet: snip(x.d.text ?? "", x.i) })));
    add("tasks", "TASKS", taskHits.map((x) => ({ id: "tk-" + x.t.id, openId: x.t.docId, title: x.t.title, subtitle: x.t.docTitle })));
    return { sections, flat };
  }, [q, docs, tasks, space]);

  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => {
    const r = flat[sel];
    if (r) document.querySelector(`[data-testid="quick-${r.id}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel, flat]);

  const go = (row: QuickRow | undefined) => {
    if (!row) return;
    setQ(""); setSel(0);
    if (row.openId) onOpen(row.openId);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-scrim" data-testid="quick-scrim" onClick={onClose}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1, ease: EASE }}}
          transition={{ duration: 0.15, ease: EASE }}>
          <motion.div className="modal quick-open" data-testid="quick-open" onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 10, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.985, transition: { duration: 0.12, ease: EASE }}} transition={{ duration: 0.18, ease: EASE }}>
        <input
          data-testid="quick-input"
          autoFocus
          value={q}
          placeholder="Jump to a document or task…"
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); go(flat[sel]); }
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, flat.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === "Escape") { e.preventDefault(); onClose(); }
          }}
        />
        <div className="quick-hint">↑↓ move · ↵ open · esc close</div>
        <div className="quick-list" data-testid="quick-list">
          {sections.map((s) => s.rows.length > 0 && (
            <div className="quick-secgroup" key={s.key}>
              <div className="quick-sec" data-testid={"quick-sec-" + s.key}>{s.label}</div>
              {s.rows.map((r, i) => (
                <Fragment key={r.id}>
                  {r.header && (i === 0 || s.rows[i - 1]?.header !== r.header) && (
                    <div className="quick-date">{r.header}</div>
                  )}
                  <button data-testid={"quick-" + r.id} className={r.idx === sel ? "on" : ""}
                    onMouseEnter={() => setSel(r.idx)} onClick={() => go(flat[r.idx])}>
                    <span className="quick-rowtext">
                      <span className="trunc">{r.title}</span>
                      {r.subtitle && <span className="quick-sub">{r.subtitle}</span>}
                      {r.snippet && <span className="quick-snip trunc">{r.snippet}</span>}
                    </span>
                  </button>
                </Fragment>
              ))}
            </div>
          ))}
          {flat.length === 0 && <span className="muted" data-testid="quick-empty">No matches.</span>}
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// --- settings ------------------------------------------------------------------
// SCR-13 moved Settings out of a modal into its own full-canvas two-column
// view: src/SettingsView.tsx (nav groups + nine preference panes).

// --- drawing editor modal (FEAT-54) --------------------------------------------
// The ink edit surface. Every stroke the editor adds runs through
// recognizeShape, so the wire payload always carries the snapped primitive.
// Keys 1–9 switch pen weight; Escape closes; the live stroke count is the
// feedback loop. `block` may be undefined while a delete races an open modal.

export function DrawingModal({ open, block, onPatch, onClose }: {
  open: boolean;
  block: DrawingBlock | undefined;
  onPatch: (patch: Record<string, unknown>) => void;
  onClose: () => void;
}) {
  const [pen, setPen] = useState(false);
  const [note, setNote] = useState("");
  const strokes = block?.strokes ?? [];
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      else if (/^[1-9]$/.test(e.key)) { setPen(e.key === "1"); setNote("Pen weight " + e.key); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && block ? (
        <motion.div className="modal-scrim" data-testid="drawing-scrim" onClick={onClose}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15, ease: EASE }}>
          <motion.div className="modal drawing-modal" data-testid="drawing-modal" role="dialog" aria-label="Drawing editor"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }} transition={{ duration: 0.18, ease: EASE }}>
            <h2>✏️ Drawing</h2>
            <p className="drawing-modal-note" data-testid="drawing-modal-note">
              {note || "Keys 1–9 set pen weight · the editor adds recognized strokes"}
            </p>
            <svg className="drawing-svg drawing-modal-canvas" viewBox={drawingViewBox(strokes)} role="img"
              aria-label="Drawing canvas" data-testid="drawing-modal-canvas">
              {strokes.map((s, i) => <DrawingStrokeShape key={i} s={s} />)}
            </svg>
            <div className="drawing-modal-row">
              <button className="btn" data-testid="drawing-modal-stroke" onClick={() => {
                // a straight horizontal gesture — the recognizer snaps it to a line
                const pts: number[][] = [[40, 60], [120, 60], [220, 60], [320, 60], [420, 60], [520, 60]];
                const shape = recognizeShape(pts);
                onPatch({ strokes: [...strokes, { points: pts, ...(shape ? { shape } : {}), pen }] });
                setNote("Stroke added — shape: " + (shape ?? "freehand"));
              }}>＋ line stroke</button>
              <button className="btn" data-testid="drawing-modal-pen" aria-pressed={pen}
                onClick={() => { setPen(!pen); setNote(pen ? "Mouse pen off" : "Pen weight on"); }}>
                {pen ? "✒️ pen" : "🖊 mouse"}
              </button>
              <span className="drawing-modal-count" data-testid="drawing-modal-count">
                {strokes.length === 1 ? "1 stroke" : strokes.length + " strokes"}
              </span>
              <button className="btn" data-testid="drawing-modal-close" onClick={onClose}>Done</button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

// --- share / publish -----------------------------------------------------------

export function PublishPopover({ open, docTitle, onClose, onPublished }: { open: boolean; docTitle: string; onClose: () => void; onPublished?: () => void }) {
  const [web, setWeb] = useState(true);
  const [password, setPassword] = useState("");
  const slug = docTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="publish" data-testid="publish-popover"
          initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6, transition: { duration: 0.1, ease: EASE }}}
          transition={{ duration: 0.15, ease: EASE }}>
      <h3>Share</h3>
      <label className="toggle-row">
        <span>Publish to web</span>
        <input type="checkbox" data-testid="publish-web" checked={web} onChange={(e) => setWeb(e.target.checked)} />
      </label>
      <span className="info-row" data-testid="publish-url">🌐 leon.pub/{slug}</span>
      <span className="info-row">Custom domain · —</span>
      <input
        data-testid="publish-password"
        value={password}
        placeholder="Password (optional)"
        onChange={(e) => setPassword(e.target.value)}
      />
      {/* SCR-20 — Done is the publish act: it marks the doc visible so the
          toolbar Share lock opens for the session. */}
      <button className="done" data-testid="publish-done" onClick={() => { onPublished?.(); onClose(); }}>Done</button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// --- assistant -----------------------------------------------------------------

export function AssistantPanel({ open, blocks, onClose }: { open: boolean; blocks: Block[]; onClose: () => void }) {
  const [out, setOut] = useState("");
  const text = useMemo(() => blocks
    .filter((b) => b.type === "text")
    .map((b) => (b as TextBlock).markdown)
    .join(" "), [blocks]);
  const summarize = () => {
    const clean = text.replace(/[*_`#\[\]]/g, "").trim();
    const first = clean.split(/(?<=[.!?])\s+/)[0] ?? clean;
    setOut(first.slice(0, 140));
  };
  const translate = () => setOut(text.slice(0, 140).replace(/\bthe\b/gi, "le").replace(/\band\b/gi, "et"));
  const spell = () => {
    const dbl = text.match(/ {2,}/g)?.length ?? 0;
    setOut(dbl === 0 ? "No spacing issues found." : `${dbl} double-space${dbl === 1 ? "" : "s"} found.`);
  };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="assistant" data-testid="assistant-panel"
          initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6, transition: { duration: 0.1, ease: EASE }}}
          transition={{ duration: 0.15, ease: EASE }}>
      <h3>Assistant</h3>
      <div className="row">
        <button data-testid="ai-summarize" onClick={summarize}>Summarize</button>
        <button data-testid="ai-translate" onClick={translate}>Translate</button>
        <button data-testid="ai-spell" onClick={spell}>Check spelling</button>
      </div>
      <p className="assistant-out" data-testid="assistant-out">{out || "Pick an action."}</p>
      <button onClick={onClose}>Close</button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// --- collections view ----------------------------------------------------------

// SCR-22 — snapshot docs carry no plainTextContent; textOf walks the block
// tree, so word counts and excerpts work for imported docs too.
const docText = (m: Doc) => (m.plainTextContent ?? "").trim() || textOf(m.blocks).trim();
// SCR-03 — member word count for the length sorts (the gallery meta reuses it).
const docWords = (m: Doc) => docText(m).split(/\s+/).filter(Boolean).length;
// SCR-22 — preview length scales with content: longer docs get more excerpt
// lines, which is what makes the masonry grid's columns stagger.
const cardClamp = (m: Doc) => { const w = docWords(m); return w >= 300 ? 5 : w >= 120 ? 4 : w >= 40 ? 3 : 2; };

export function CollectionView({ name, docIds, docs, onOpenDoc, onRemove, folderOf, collections, onMoveTo }: {
  name: string;
  docIds: string[];
  docs: Doc[];
  onOpenDoc: (id: string) => void;
  onRemove: () => void;
  folderOf: (id: string) => string | undefined;
  collections: { id: string; name: string }[];
  onMoveTo: (docId: string, colId: string) => void;
}) {
  const [mode, setMode] = useState<"table" | "gallery" | "kanban">("table");
  const [q, setQ] = useState("");
  // SCR-22 — per-card Move… popover (idea's card hover actions).
  const [moveMenu, setMoveMenu] = useState<string | null>(null);
  // CMP-06 — idea's view-tab "+": the add-view control's popover.
  const [addViewOpen, setAddViewOpen] = useState(false);
  // SCR-03 — idea's collections are database-style views over the same
  // items: sort and group controls reorder/bucket members without leaving
  // the view; the search field stays the text filter.
  const [sort, setSort] = useState<"manual" | "title-asc" | "title-desc" | "long" | "short">("manual");
  const [group, setGroup] = useState<"none" | "folder">("none");
  const members = docIds.map((id) => docs.find((d) => d.id === id)).filter((d): d is Doc => Boolean(d));
  // idea's Drive header carries a search control; LEON filters by title
  // across every view mode (feature X-collection-search).
  const shown = q.trim()
    ? members.filter((m) => m.title.toLowerCase().includes(q.trim().toLowerCase()))
    : members;
  const sorted = useMemo(() => {
    const arr = [...shown];
    if (sort === "title-asc") arr.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === "title-desc") arr.sort((a, b) => b.title.localeCompare(a.title));
    else if (sort === "long") arr.sort((a, b) => docWords(b) - docWords(a));
    else if (sort === "short") arr.sort((a, b) => docWords(a) - docWords(b));
    return arr;
  }, [shown, sort]);
  // Kanban columns follow the group control — real buckets, not i % 3.
  const columns = useMemo(() => {
    if (group === "folder") {
      const names = [...new Set(sorted.map((m) => folderOf(m.id) ?? "Uncategorized"))];
      return names.sort((a, b) => a.localeCompare(b));
    }
    return ["All"];
  }, [group, sorted, folderOf]);
  const groupKey = (m: Doc) => (group === "folder" ? folderOf(m.id) ?? "Uncategorized" : "All");
  const [sel, setSel] = useState<string | null>(null);
  // idea rims every drive card with its document's own colour; LEON derives a
  // stable per-document accent (idea styling colour when present, else a hash
  // over the id into the same six-hue family).
  const RIM = ["#d99427", "#7a9e7e", "#8a7bb8", "#5f8f8a", "#b0705a", "#7d8fa3"];
  const cardAccent = (m: Doc) => {
    const c = (m.styling as Record<string, unknown> | undefined)?.color;
    // idea styling colours can be ink/paper pairs — the rim takes the side that
    // contrasts with the current surface (dark surfaces read the paper token,
    // light surfaces the ink token).
    if (typeof c === "string" && c !== "") {
      const toks = c.trim().split(/\s+/);
      if (toks.length > 1) {
        return document.documentElement.classList.contains("light") ? toks[0]! : toks[1]!;
      }
      return toks[0]!;
    }
    let h = 0; for (const ch of m.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return RIM[h % RIM.length]!;
  };
  const excerpt = (m: Doc) => docText(m).replace(/\s+/g, " ").slice(0, cardClamp(m) * 52);
  return (
    <div className="collection-view" data-testid="collection-view">
      <div className="row">
        <strong>{name}</strong>
        <input
          className="search col-search"
          data-testid="col-search"
          placeholder="Filter…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={"Filter " + name}
        />
        <select
          data-testid="col-sort"
          value={sort}
          aria-label="Sort members"
          onChange={(e) => setSort(e.target.value as typeof sort)}
        >
          <option value="manual">Manual</option>
          <option value="title-asc">Title A→Z</option>
          <option value="title-desc">Title Z→A</option>
          <option value="long">Longest first</option>
          <option value="short">Shortest first</option>
        </select>
        <select
          data-testid="col-group"
          value={group}
          aria-label="Group members"
          onChange={(e) => setGroup(e.target.value as typeof group)}
        >
          <option value="none">No grouping</option>
          <option value="folder">Folder</option>
        </select>
        {(["table", "gallery", "kanban"] as const).map((m) => (
          <button key={m} className={mode === m ? "on" : ""} data-testid={"colmode-" + m} onClick={() => setMode(m)}>{m}</button>
        ))}
        {/* CMP-06 — idea's view-tab "+". Leon's views are fixed modes rather than
            user-created ones, so the menu offers the three and jumps to one
            through the very same setMode seam the mode buttons use. */}
        <span className="col-addview-wrap">
          <button
            className="col-addview"
            data-testid="colview-add"
            title="Add view"
            aria-haspopup="menu"
            aria-expanded={addViewOpen}
            onClick={() => setAddViewOpen((v) => !v)}
          >
            ＋
          </button>
          {addViewOpen ? (
            <div className="colview-add-menu" role="menu" data-testid="colview-add-menu">
              {(["table", "gallery", "kanban"] as const).map((m) => (
                <button
                  key={m}
                  role="menuitem"
                  data-testid={"colview-add-" + m}
                  onClick={() => { setMode(m); setAddViewOpen(false); }}
                >
                  {m[0]!.toUpperCase() + m.slice(1)} View
                </button>
              ))}
            </div>
          ) : null}
        </span>
        <button data-testid="col-remove" onClick={onRemove}>Remove collection</button>
      </div>
      {members.length === 0 && <p className="muted">Empty collection — add documents from the sidebar.</p>}
      {members.length > 0 && shown.length === 0 && (
        <p className="muted" data-testid="col-nomatch">No documents match “{q}”.</p>
      )}
      {/* SCR-03 — one enter animation per control change (mode/sort/group):
          the key remounts the list so the animation replays; typing in the
          filter does not re-key it. */}
      <div className="col-anim" key={mode + sort + group} data-testid="col-body">
        {mode === "table" && (
          <table data-testid="col-table">
            <tbody>
              {sorted.map((m, i) => (
                <tr key={m.id}>
                  <td>{i + 1}</td>
                  <td><button data-testid={"colrow-" + m.id} onClick={() => onOpenDoc(m.id)}>{m.title}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {mode === "gallery" && (
          <div className="template-grid">
            {sorted.map((m, i) => (
              <div key={m.id} className="card-wrap">
                <button
                  className={"style-card" + (sel === m.id ? " sel" : "")}
                  data-testid={"colcard-" + m.id}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData("text/leon-doc", m.id); e.dataTransfer.effectAllowed = "copy"; }}
                  style={{ backgroundImage: `url("${CARD_ASSETS[i % CARD_ASSETS.length]}")`, "--card-accent": cardAccent(m), "--clamp": cardClamp(m) } as CSSProperties}
                  onClick={() => setSel(m.id)}
                  onDoubleClick={() => onOpenDoc(m.id)}
                >
                  <span className="card-body">
                    <span className="card-title">{m.title}</span>
                    <span className="card-excerpt">{excerpt(m)}</span>
                    <span className="card-meta">{docWords(m)} words</span>
                  </span>
                </button>
                {/* SCR-22 — hover actions: Open and a Move… popover. */}
                <span className="card-hovers">
                  <button data-testid={"card-open-" + m.id} onClick={() => onOpenDoc(m.id)}>Open</button>
                  <button data-testid={"card-move-" + m.id} onClick={() => setMoveMenu(moveMenu === m.id ? null : m.id)}>Move…</button>
                </span>
                {moveMenu === m.id && (
                  <span className="card-move-pop" data-testid={"card-movepop-" + m.id}>
                    {collections.map((c) => (
                      <button key={c.id} data-testid={"move-to-" + m.id + "-" + c.id} onClick={() => { onMoveTo(m.id, c.id); setMoveMenu(null); }}>{c.name}</button>
                    ))}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
        {mode === "kanban" && (
          <div className="kanban">
            {columns.map((g) => (
              <div key={g} className="kanban-col">
                <span className="nav-sep" data-testid={"kanbanhead-" + g}>{g}</span>
                {sorted.filter((m) => groupKey(m) === g).map((m) => (
                  <button key={m.id} className="kanban-card" data-testid={"kanban-" + g + "-" + m.id} onClick={() => onOpenDoc(m.id)}>{m.title}</button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// --- calendar ------------------------------------------------------------------

export function CalendarMini({ days, dues, onPickDay }: {
  days: string[];
  dues: { day: string; label: string }[];
  onPickDay: (iso: string) => void;
}) {
  const today = new Date();
  const y = today.getFullYear();
  const m = today.getMonth();
  const first = new Date(y, m, 1);
  const lead = first.getDay();
  const nDays = new Date(y, m + 1, 0).getDate();
  const dots = useMemo(() => {
    const s = new Set<string>();
    for (const d of days) s.add(d.replace(/\./g, "-"));
    for (const d of dues) s.add(d.day);
    return s;
  }, [days, dues]);
  const cells: (number | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: nDays }, (_, i) => i + 1),
  ];
  const iso = (d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return (
    <div className="cal-mini" data-testid="calendar-mini">
      <div className="cal-grid">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="cal-dow">{d}</span>)}
        {cells.map((d, i) => (
          d === null ? <span key={"e" + i} /> : (
            <button
              key={d}
              className={"cal-day" + (iso(d) === today.toISOString().slice(0, 10) ? " today" : "")}
              data-testid={"cal-" + iso(d)}
              onClick={() => onPickDay(iso(d))}
            >
              {d}
              {dots.has(iso(d)) && <span className="cal-dot" />}
            </button>
          )
        ))}
      </div>
    </div>
  );
}
