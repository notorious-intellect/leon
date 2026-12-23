// BlockView.tsx — render one LEON block per type. Text blocks are
// click-to-edit (inline textarea, commit on blur, Escape cancels); nested
// containers (accordion, page) render their children recursively, read-only.
// Text DISPLAY runs idea markdown fragments through leon-md.ts (callouts,
// highlights, headings, lists, quotes, inline marks) — matching the idea
// app, which renders its own docs' wire markup.

import { type CSSProperties, memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { drawingViewBox, strokeToPath, type AudioBlock, type Block, type DrawingBlock, type DrawingStroke, evalCell, setTableCell, tableGrid, type TableBlock, type TextBlock } from "@leon/core";
import { inlineMarkdown, renderLeonFragment, serializeEdited } from "./leon-md.ts";
import { mermaidLayout, NODE_H, NODE_W } from "./mermaid.ts";
import { highlightCode } from "./highlight.ts";
import { EmojiGrid, EmojiSuggest, type PopAnchor } from "./EmojiPicker.tsx";
import { mapsEmbedSrc } from "./maps.ts";
import { elBody } from "./wb-shapes.tsx";

interface Props {
  block: Block;
  /** Text blocks only: true while the inline editor is open. */
  editing?: boolean;
  /** Spell check (FEAT-46): settings-driven squiggles + language on the editor. */
  spellcheck?: boolean;
  spellLang?: string;
  /** Commit handler (inline editor blur). */
  onCommit?: (markdown: string) => void;
  onCancel?: () => void;
  /** Drawing blocks: open the ink editor modal (FEAT-54). */
  onEdit?: () => void;
  onToggle?: (checked: boolean) => void;
  /** Table blocks: commit a rewritten markdown grid (FEAT-47 cell edit). */
  onMarkdown?: (markdown: string) => void;
}

function indent(block: Block): CSSProperties | undefined {
  return block.indentationLevel && block.indentationLevel > 0
    ? { marginLeft: block.indentationLevel * 24 }
    : undefined;
}

function fmtSize(n: number): string {
  return n >= 1024 * 1024
    ? (n / 1024 / 1024).toFixed(1) + " MB"
    : n >= 1024
      ? Math.round(n / 1024) + " KB"
      : n + " B";
}

/** dangerouslySetInnerHTML with the block's inline style carried through. */
const html = (s: string) => ({ __html: s });

/** fxtwitter payload subset a tweet card renders. */
interface TweetData {
  url?: string;
  text?: string;
  author?: { name?: string; screen_name?: string; avatar_url?: string };
}

/**
 * Tweet card for x.com / twitter.com status embeds: fetches fxtwitter
 * (no auth, CORS-open) and renders author + text; offline or non-tweet
 * URLs degrade to the plain link the embed block already had.
 */
function TweetCard({ id, href, fallback, style }: {
  id: string; href: string; fallback: string; style?: CSSProperties;
}) {
  const [tw, setTw] = useState<TweetData | null>(null);
  useEffect(() => {
    let on = true;
    fetch(`https://api.fxtwitter.com/2/status/${id}`)
      .then((r) => r.json())
      .then((j: { status?: TweetData }) => { if (on && j.status) setTw(j.status); })
      .catch(() => { /* offline: keep the link fallback */ });
    return () => { on = false; };
  }, [id]);
  if (!tw) {
    return (
      <a className="embed" href={href} style={style}>
        {fallback}
      </a>
    );
  }
  return (
    <a className="tweet" data-testid="tweet-card" href={tw.url ?? href} style={style}>
      {tw.author?.avatar_url ? (
        <img className="tweet-avatar" src={tw.author.avatar_url} alt="" />
      ) : null}
      <span className="tweet-body">
        <span className="tweet-name">
          {tw.author?.name ?? tw.author?.screen_name ?? "post"}
          {tw.author?.screen_name ? ` · @${tw.author.screen_name}` : ""}
        </span>
        <span className="tweet-text">{tw.text}</span>
      </span>
    </a>
  );
}

/**
 * Maps embed (CMP-64): the keyless iframe map keeps the map's own controls
 * (pan, zoom, a single pin at the pasted place); a dead host degrades to
 * the same link card the embed block had. A DNS-dead iframe fires `load`
 * (its chrome error page) and every DOM-level signal — origin, href,
 * contentDocument — reads identical to a live cross-origin frame, so the
 * reachability fetch is the real failure signal (probe-maps, 2026-12-22);
 * `onError` stays as a belt-and-braces for engines that fire it (WebKit).
 */
function MapsEmbed({ src, href, fallback, style }: {
  src: string; href: string; fallback: string; style?: CSSProperties;
}) {
  const [failed, setFailed] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  // One reachability probe per src change, generation-guarded: the DOM src
  // attribute is the single source of truth (React prop changes and
  // journey/test mutations both land there), and only the newest fetch may
  // move `failed` — a slow live fetch resolving after a fast dead-host one
  // used to flip the card back before the anchor could stick.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    let gen = 0;
    const probe = () => {
      const s = el.getAttribute("src");
      if (!s) return;
      const g = ++gen;
      fetch(s, { mode: "no-cors" }).then(
        () => { if (g === gen) setFailed(false); },
        () => { if (g === gen) setFailed(true); },
      );
    };
    probe();
    const mo = new MutationObserver(probe);
    mo.observe(el, { attributes: true, attributeFilter: ["src"] });
    return () => { gen++; mo.disconnect(); };
  }, []);
  if (failed) {
    return (
      <a className="embed" href={href} style={style}>
        {fallback}
      </a>
    );
  }
  return (
    <iframe
      ref={frameRef}
      className="embed-map"
      data-testid="embed-map"
      style={style}
      src={src}
      title={fallback}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
      allowFullScreen
      onError={() => setFailed(true)}
    />
  );
}

/**
 * Audio block (FEAT-55): an inline player — play/pause, a progress bar
 * and a time readout over a hidden <audio> element. An empty url is the
 * voice-memo card: MediaRecorder records a memo (session-local blob) or
 * the mic-error state shows. A load error degrades to the link card.
 */
function AudioBlockView({ block, style }: { block: AudioBlock; style?: CSSProperties }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const [memoUrl, setMemoUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [micError, setMicError] = useState(false);

  const src = memoUrl ?? block.url;

  function startRecord() {
    if (recording) { recRef.current?.stop(); return; }
    // a machine with no mic device can leave getUserMedia pending forever:
    // fail fast to the mic-error state after 3 s.
    const timer = setTimeout(() => setMicError(true), 3000);
    navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
      clearTimeout(timer);
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      rec.onstop = () => {
        setMemoUrl(URL.createObjectURL(new Blob(chunks)));
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
      setMicError(false);
    }).catch(() => { clearTimeout(timer); setMicError(true); });
  }

  function toggle() {
    const a = audioRef.current;
    if (!a) return;
    if (playing) a.pause();
    else void a.play();
  }

  if (!src) {
    return (
      <div className="audio-empty" data-testid="audio-empty" style={style}>
        <button className="audio-record" data-testid="audio-record" onClick={startRecord}>
          {recording ? "⏹ Stop" : "🎙 Record memo"}
        </button>
        <span className="audio-hint">
          {recording ? "Recording…" : micError ? "Microphone unavailable" : "Record a voice memo"}
        </span>
      </div>
    );
  }

  if (failed) {
    return (
      <a className="embed" href={src} style={style} data-testid="audio-error">
        {block.title ?? src}
      </a>
    );
  }

  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  return (
    <div className="audio" data-testid="audio" style={style}>
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onError={() => setFailed(true)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setProgress(0); }}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          setProgress(a.duration > 0 ? a.currentTime / a.duration : 0);
        }}
      />
      <button
        className="audio-play"
        data-testid="audio-play"
        aria-label={playing ? "Pause" : "Play"}
        onClick={toggle}
      >
        {playing ? "⏸" : "▶"}
      </button>
      <div className="audio-progress" data-testid="audio-progress">
        <div className="audio-progress-fill" data-testid="audio-progress-fill" style={{ width: `${progress * 100}%` }} />
      </div>
      <span className="audio-time" data-testid="audio-time">
        {mmss(progress * duration)} / {mmss(duration)}
      </span>
    </div>
  );
}

function TextView({ block, onToggle }: { block: TextBlock; onToggle?: (checked: boolean) => void }) {
  const style: CSSProperties = { ...indent(block) };
  if (block.color) style.color = block.color;
  if (block.font) {
    style.fontFamily =
      block.font === "serif" ? "Georgia, serif"
      : block.font === "mono" ? "ui-monospace, monospace"
      : block.font === "rounded" ? "ui-rounded, system-ui, sans-serif"
      : "system-ui, sans-serif";
  }
  const md = block.markdown;
  const tagged = md.trimStart();
  const calloutTagged = tagged.startsWith("<callout>");

  if (block.decorations?.includes("callout") && !calloutTagged)
    return <div className="callout" style={style} dangerouslySetInnerHTML={html(renderLeonFragment(md))} />;
  if (block.decorations?.includes("quote") && !tagged.startsWith(">"))
    return <blockquote style={style} dangerouslySetInnerHTML={html(renderLeonFragment(md))} />;
  // Wire callouts (<callout>…</callout> inside the markdown) always go through
  // the fragment renderer — the card comes from the fragment, not the
  // decorations, and textStyle/listStyle must not steal them first.
  if (calloutTagged)
    return <div className="leon-md" style={style} dangerouslySetInnerHTML={html(renderLeonFragment(md))} />;

  switch (block.textStyle) {
    // Heading/list chrome may already be on the block — strip wire markers so
    // idea docs don't render "### Title" or "• - item" twice.
    case "h1": return <h1 style={style} dangerouslySetInnerHTML={html(inlineMarkdown(md.replace(/^#{1,6}\s+/, "")))} />;
    case "h2": return <h2 style={style} dangerouslySetInnerHTML={html(inlineMarkdown(md.replace(/^#{1,6}\s+/, "")))} />;
    case "h3": return <h3 style={style} dangerouslySetInnerHTML={html(inlineMarkdown(md.replace(/^#{1,6}\s+/, "")))} />;
    case "h4": return <h4 style={style} dangerouslySetInnerHTML={html(inlineMarkdown(md.replace(/^#{1,6}\s+/, "")))} />;
    case "caption": return <p className="caption" style={style} dangerouslySetInnerHTML={html(inlineMarkdown(md))} />;
    default: break;
  }
  switch (block.listStyle) {
    // The block chrome supplies the bullet/number — drop the wire marker so
    // idea docs don't render "• - item".
    case "bullet": return <div className="li" style={style} dangerouslySetInnerHTML={html(inlineMarkdown(md.replace(/^[-*]\s+/, "")))} />;
    case "numbered": return <div className="li numbered" style={style} dangerouslySetInnerHTML={html(inlineMarkdown(md.replace(/^\d+[.)]\s+/, "")))} />;
    case "task":
      return (
        <label className="task" style={style}>
          <input type="checkbox" checked={block.checked === true} onChange={(e) => onToggle?.(e.target.checked)} />
          <span dangerouslySetInnerHTML={html(inlineMarkdown(md))} />
        </label>
      );
    case "toggle": return <div className="toggle" style={style} dangerouslySetInnerHTML={html(inlineMarkdown(md))} />;
    default: return <div className="leon-md" style={style} dangerouslySetInnerHTML={html(renderLeonFragment(md))} />;
  }
}

/** Blocks are memoised: a 1 000-block stress doc only re-renders the rows
 *  whose block object or editing flag actually changed. */
export const BlockView = memo(BlockViewInner);

/** Code card (CMP-05): the lazy shiki engine highlights over leon's warm-dark
 *  panel. The plain <pre> stays until the engine resolves — and forever for
 *  empty or unknown-language code: highlighting is enhancement, never a gate.
 *  The language chip and the copy button own the figure's top corners; the
 *  button reveals on hover or keyboard focus. */
function CodeBlock({ block }: { block: Extract<Block, { type: "code" }> }) {
  const [marked, setMarked] = useState<{ html: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let on = true;
    highlightCode(block.rawCode, block.language).then((markedHtml) => {
      if (on) setMarked({ html: markedHtml });
    });
    return () => { on = false; };
  }, [block.rawCode, block.language]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(block.rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // file:// clipboard can reject — the button degrades to a no-op, never an error
    }
  };
  const state = marked === null ? "code" : marked.html !== null ? "code highlighted" : "code plain";
  return (
    <figure className={state} style={indent(block)}>
      <figcaption>{block.language || "code"}</figcaption>
      <button
        type="button"
        className="code-copy"
        data-testid="code-copy"
        aria-label={copied ? "Copied" : "Copy code"}
        onClick={copy}
      >
        {copied ? "✓" : "⧉"}
      </button>
      {marked?.html != null ? (
        <div dangerouslySetInnerHTML={html(marked.html)} />
      ) : (
        <pre>{block.rawCode}</pre>
      )}
    </figure>
  );
}

// --- drawing (ink) surface (FEAT-54) ------------------------------------------
// Recognized primitives render as crisp shapes (line/rect/ellipse); everything
// else is smoothed freehand ink. The pencil button opens the block panel's
// edit modal (DrawingModal, panels.tsx); `onEdit` is wired by App per row.

export function DrawingStrokeShape({ s }: { s: DrawingStroke }) {
  const cls = s.pen === true ? "ink-pen" : "ink";
  const pts = s.points;
  if (pts.length < 2) return null;
  if (s.shape === "line") {
    const a = pts[0] as number[];
    const b = pts[pts.length - 1] as number[];
    return <line className={cls} data-testid="drawing-stroke" x1={a[0] ?? 0} y1={a[1] ?? 0} x2={b[0] ?? 0} y2={b[1] ?? 0} />;
  }
  if (s.shape === "rect") {
    const xs = pts.map((p) => p[0] ?? 0);
    const ys = pts.map((p) => p[1] ?? 0);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return <rect className={cls} data-testid="drawing-stroke" x={x} y={y} width={Math.max(...xs) - x} height={Math.max(...ys) - y} rx={8} />;
  }
  if (s.shape === "ellipse") {
    let cx = 0;
    let cy = 0;
    for (const p of pts) { cx += p[0] ?? 0; cy += p[1] ?? 0; }
    cx /= pts.length;
    cy /= pts.length;
    const r = pts.reduce((acc, p) => acc + Math.hypot((p[0] ?? 0) - cx, (p[1] ?? 0) - cy), 0) / pts.length;
    return <ellipse className={cls} data-testid="drawing-stroke" cx={cx} cy={cy} rx={r} ry={r} />;
  }
  return <path className={cls} data-testid="drawing-stroke" d={strokeToPath(pts)} />;
}

function DrawingView({ block, style, onEdit }: { block: DrawingBlock; style?: CSSProperties; onEdit?: () => void }) {
  const n = block.strokes.length;
  return (
    <div className="drawing" data-testid="drawing" style={style}>
      <svg className="drawing-svg" viewBox={drawingViewBox(block.strokes)} role="img"
        aria-label={"Drawing, " + n + (n === 1 ? " stroke" : " strokes")} data-testid="drawing-svg">
        {block.strokes.map((s, i) => <DrawingStrokeShape key={i} s={s} />)}
      </svg>
      {n === 0 && !block.broken ? (
        <div className="drawing-empty" data-testid="drawing-empty">
          <span className="drawing-empty-text">Empty canvas</span>
          {onEdit ? <button className="drawing-edit" data-testid="drawing-edit" onClick={onEdit}>✏️ Draw</button> : null}
        </div>
      ) : null}
      {block.broken ? <span className="drawing-broken" data-testid="drawing-broken">⚠ drawing data unreadable</span> : null}
      {n > 0 && onEdit ? (
        <button className="drawing-pencil" data-testid="drawing-pencil" aria-label="Edit drawing" onClick={onEdit}>✏️</button>
      ) : null}
    </div>
  );
}

/**
 * Table view (FEAT-47): a pipe-table block renders as a grid whose "=" cells
 * are formulas evaluated live against the table's own cell pool (formula.ts)
 * — results swap instantly (data surface, no spring, catalog motion field);
 * a bad formula degrades to its marker, never a crash. Cells are
 * keyboard-editable: focus a cell and press Enter to open the cell editor,
 * Enter commits (rewriting the block's markdown, so the wire format and the
 * leon round-trip stay verbatim), Escape cancels. The empty-table state is
 * unchanged.
 */
function TableView({ block, onMarkdown, style }: {
  block: TableBlock; onMarkdown?: (markdown: string) => void; style?: CSSProperties;
}) {
  const grid = tableGrid(block.markdown);
  const [editing, setEditing] = useState<{ r: number; c: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // autoFocus never fires inside the row tree (FEAT-46 lesson): focus on open.
  useEffect(() => {
    if (editing && inputRef.current) { inputRef.current.focus(); inputRef.current.select(); }
  }, [editing]);
  if (grid.length === 0) return <p className="unknown" style={style}>empty table</p>;
  const commit = (r: number, c: number, value: string) => {
    setEditing(null);
    onMarkdown?.(setTableCell(block.markdown, r, c, value));
  };
  const openEditor = (r: number, c: number) => setEditing({ r, c });
  const cell = (raw: string, r: number, c: number, tag: "th" | "td") => {
    const Cell = tag;
    if (editing && editing.r === r && editing.c === c) {
      return (
        <Cell key={c} className="cell-editing">
          <input
            ref={inputRef}
            className="table-cell-input"
            data-testid="table-cell-input"
            defaultValue={raw}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); commit(r, c, (e.target as HTMLInputElement).value); }
              else if (e.key === "Escape") { e.stopPropagation(); setEditing(null); }
            }}
            onBlur={(e) => commit(r, c, e.target.value)}
          />
        </Cell>
      );
    }
    const formula = raw.startsWith("=");
    const res = formula ? evalCell(raw, grid) : null;
    const cls = res ? (res.kind === "error" ? "formula-error" : "formula-cell") : undefined;
    return (
      <Cell
        key={c}
        className={cls}
        title={formula ? raw : undefined}
        data-formula={formula ? raw : undefined}
        data-testid={res ? (res.kind === "error" ? "formula-error" : "formula-cell") : undefined}
        tabIndex={0}
        onClick={() => openEditor(r, c)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); openEditor(r, c); } }}
      >
        {res ? res.text : raw}
      </Cell>
    );
  };
  const [head, ...body] = grid;
  return (
    <table className="table" style={style}>
      <thead>
        <tr>{head.map((c, i) => cell(c, 0, i, "th"))}</tr>
      </thead>
      <tbody>
        {body.map((row, r) => (
          <tr key={r}>{row.map((c, i) => cell(c, r + 1, i, "td"))}</tr>
        ))}
      </tbody>
    </table>
  );
}

function BlockViewInner({ block, editing = false, spellcheck, spellLang, onCommit, onCancel, onEdit, onMarkdown, onToggle }: Props) {
  // Focus-on-open: React's autoFocus is mount-only, and the display↔edit swap
  // reuses the row's DOM node, so it never fires. An effect on the editing flag
  // focuses the editor and parks the caret at the end (typing appends); the
  // journey's reopen→blur round-trip depends on focus landing.
  const editRef = useRef<HTMLDivElement | null>(null);
  const textEditing = block.type === "text" && editing === true && onCommit != null;
  useEffect(() => {
    const el = editRef.current;
    if (!textEditing || !el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }, [textEditing]);
  // CMP-63 emoji surface: a `:query` token autocompletes to a dropdown, the
  // browse footer opens an 8-column grid popover. Both anchor at the caret and
  // render through a portal to body; both swap the token for the emoji via
  // insertEmoji (execCommand keeps the contentEditable's undo history intact).
  const [emojiQ, setEmojiQ] = useState<string | null>(null);
  const [emojiGrid, setEmojiGrid] = useState(false);
  const [emojiAnchor, setEmojiAnchor] = useState<PopAnchor | null>(null);
  const tokenRange = useRef<Range | null>(null);
  const caretAnchor = (): PopAnchor => {
    const sel = window.getSelection();
    let r: DOMRect | null = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).getBoundingClientRect() : null;
    if (!r || (r.left === 0 && r.top === 0 && r.right === 0 && r.bottom === 0)) {
      r = editRef.current?.getBoundingClientRect() ?? null;
    }
    if (!r) return { left: 24, top: 240, below: true };
    const below = r.top < 340; // the grid (~320px tall) would clip above — flip
    return {
      left: Math.max(8, Math.min(r.left, window.innerWidth - 360)),
      top: below ? r.bottom + 8 : r.top - 8,
      below,
    };
  };
  const detectEmoji = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) { setEmojiQ(null); return; }
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE) { setEmojiQ(null); return; }
    const before = (node.textContent ?? "").slice(0, range.startOffset);
    // Any ":word" token opens the dropdown (Slack/Craft semantics) — an
    // unmatched query shows the empty state rather than hiding the popover.
    const m = /:(\w+)$/.exec(before);
    if (m) {
      tokenRange.current = range.cloneRange();
      setEmojiQ((m[1] ?? "").toLowerCase());
      setEmojiAnchor(caretAnchor());
    } else {
      tokenRange.current = null;
      setEmojiQ(null);
    }
  };
  const insertEmoji = (char: string) => {
    const el = editRef.current;
    if (!el) return;
    el.focus(); // popover buttons blurred the editor; focus restores the caret
    const sel = window.getSelection();
    let range: Range | null = null;
    const saved = tokenRange.current;
    if (saved && saved.startContainer.isConnected) range = saved;
    else if (sel && sel.rangeCount > 0) range = sel.getRangeAt(0);
    if (range && sel) {
      sel.removeAllRanges();
      sel.addRange(range);
      const node = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE) {
        const off = range.startOffset;
        const m = /:(\w+)$/.exec((node.textContent ?? "").slice(0, off));
        const tok = m?.[0];
        if (tok) { range.setStart(node, off - tok.length); range.deleteContents(); }
      }
    }
    document.execCommand("insertText", false, char);
    tokenRange.current = null;
    setEmojiQ(null);
    setEmojiGrid(false);
  };
  switch (block.type) {
    case "text": {
      const cancelled = { current: false };
      return editing && onCommit ? (
        <>
          {(() => {
            const tb = block as TextBlock;
            const st: CSSProperties = { ...indent(tb) };
            if (tb.color) st.color = tb.color;
            const raw = tb.markdown;
            const stripped = raw.replace(/^#{1,6}\s+/, "").replace(/^[-*]\s+/, "").replace(/^\d+[.)]\s+/, "");
            const common = {
              contentEditable: true, spellCheck: spellcheck !== false, lang: spellLang ?? "en",
              suppressContentEditableWarning: true, ref: editRef,
              dangerouslySetInnerHTML: html(inlineMarkdown(stripped)),
              onBlur: (e: { relatedTarget: unknown; currentTarget: HTMLElement }) => {
                const to = e.relatedTarget as Element | null;
                if (to?.closest(".edit-bar, .slash, .info, .emoji-pop")) return;
                if (!cancelled.current) onCommit(serializeEdited(e.currentTarget));
              },
              onInput: () => detectEmoji(),
              onKeyDown: (e: { key: string; preventDefault: () => void; stopPropagation: () => void }) => {
                if (e.key === "Escape") {
                  if (emojiGrid) { e.preventDefault(); e.stopPropagation(); setEmojiGrid(false); return; }
                  if (emojiQ !== null) { e.preventDefault(); e.stopPropagation(); setEmojiQ(null); return; }
                  if (onCancel) { e.preventDefault(); cancelled.current = true; onCancel(); }
                }
              },
            } as const;
            if (tb.textStyle === "h1" || tb.textStyle === "h2" || tb.textStyle === "h3") {
              const Tag = tb.textStyle as "h1" | "h2" | "h3";
              return <Tag data-testid="edit-area" style={st} {...common} />;
            }
            if (tb.textStyle === "caption") return <p data-testid="edit-area" className="caption" style={st} {...common} />;
            if (tb.listStyle === "bullet") return <div data-testid="edit-area" className="li" style={st} {...common} />;
            if (tb.listStyle === "numbered") return <div data-testid="edit-area" className="li numbered" style={st} {...common} />;
            if (tb.listStyle === "task") return <label className="task" style={st}><input type="checkbox" checked={tb.checked === true} onChange={(e) => onToggle?.(e.target.checked)} /><span data-testid="edit-area" {...common} /></label>;
            return <div data-testid="edit-area" className="leon-md" style={st} {...common} />;
          })()}
          {emojiQ !== null && emojiAnchor !== null && !emojiGrid
            ? createPortal(
                <EmojiSuggest
                  query={emojiQ}
                  anchor={emojiAnchor}
                  onPick={insertEmoji}
                  onBrowse={() => setEmojiGrid(true)}
                />,
                document.body,
              )
            : null}
          {emojiGrid && emojiAnchor !== null
            ? createPortal(
                <EmojiGrid anchor={emojiAnchor} onPick={insertEmoji} onClose={() => setEmojiGrid(false)} />,
                document.body,
              )
            : null}
        </>
      ) : (
        <TextView block={block} onToggle={onToggle} />
      );
    }

    case "line": {
      const special: Record<string, string> = { strong: "strong", light: "light", pageBreak: "page-break" };
      const cls = special[block.lineStyle];
      return <div className={cls ? "line " + cls : "line"} style={indent(block)} />;
    }

    case "code":
      return <CodeBlock block={block} />;

    case "table":
      return <TableView block={block} onMarkdown={onMarkdown} style={indent(block)} />;

    case "collection": {
      const propKeys = Array.from(new Set(block.items.flatMap((it) => Object.keys(it.properties))));
      const head = ["Title", ...propKeys];
      return (
        <div className="collection" style={indent(block)}>
          {block.title ? <div className="collection-name">{block.title}</div> : null}
          <table className="table">
            <thead>
              <tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {block.items.length === 0 ? (
                <tr><td className="collection-empty" colSpan={head.length}>No items</td></tr>
              ) : (
                block.items.map((it) => (
                  <tr key={it.id}>
                    <td>{it.title}</td>
                    {propKeys.map((k) => <td key={k}>{it.properties[k] ?? ""}</td>)}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      );
    }

    case "math":
      return <div className="math" style={indent(block)}>{block.latex}</div>;

    case "richUrl":
      return (
        <a className="richurl" href={block.url} style={indent(block)}>
          {block.image ? <img src={block.image} alt="" /> : null}
          <span>
            <strong>{block.title ?? block.url}</strong>
            {block.description ? <><br />{block.description}</> : null}
          </span>
        </a>
      );

    case "image":
      return (
        <figure className="image" style={indent(block)}>
          <img src={block.url} alt={block.altText ?? ""} />
          {block.caption ? <figcaption>{block.caption}</figcaption> : null}
        </figure>
      );

    case "file":
      return (
        <div className="file" style={indent(block)}>
          📎 {block.url ? <a href={block.url}>{block.fileName}</a> : block.fileName}
          <span>
            {[block.mimeType, block.fileSize !== undefined ? fmtSize(block.fileSize) : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
      );

    case "video":
      return (
        <div className="video" style={indent(block)}>
          🎬 <a href={block.url}>{block.url}</a>
        </div>
      );

    case "diagram": {
      const m = mermaidLayout(block.mermaid);
      const pos = new Map(m.nodes.map((n) => [n.id, n]));
      return (
        <figure className="diagram" style={indent(block)}>
          <figcaption>📈 diagram</figcaption>
          <svg
            data-testid="mermaid-svg"
            viewBox={`0 0 ${m.width} ${m.height}`}
            width={Math.min(m.width, 700)}
            height={m.height}
            role="img"
            aria-label={`mermaid ${m.dir} graph`}
          >
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
              </marker>
            </defs>
            {m.edges.map((e, i) => {
              const a = pos.get(e.from);
              const b = pos.get(e.to);
              if (!a || !b) return null;
              const ax = a.x + NODE_W / 2, ay = a.y + NODE_H / 2;
              const bx = b.x + NODE_W / 2, by = b.y + NODE_H / 2;
              return <line key={i} x1={ax} y1={ay} x2={bx} y2={by} stroke="currentColor" strokeWidth={1.5} markerEnd="url(#arrow)" opacity={0.7} />;
            })}
            {m.nodes.map((n) => (
              <g key={n.id}>
                <rect x={n.x} y={n.y} width={NODE_W} height={NODE_H} rx={8} className="mermaid-node" />
                <text x={n.x + NODE_W / 2} y={n.y + NODE_H / 2 + 4} textAnchor="middle" className="mermaid-label">{n.label}</text>
              </g>
            ))}
          </svg>
        </figure>
      );
    }

    case "diff":
      return (
        <pre className="diff" style={indent(block)}>
          {block.code.split("\n").map((l, i) => (
            <span key={i} className={l.startsWith("+") ? "add" : l.startsWith("-") ? "del" : undefined}>
              {l}{"\n"}
            </span>
          ))}
        </pre>
      );

    case "embed": {
      const tw = /(?:x|twitter|fxtwitter)\.com\/\w+\/status\/(\d+)/i.exec(block.url);
      if (tw) {
        return (
          <TweetCard id={tw[1] ?? ""} href={block.url} fallback={block.title ?? block.url} style={indent(block)} />
        );
      }
      if (!block.url) {
        return (
          <div className="embed-empty" data-testid="embed-empty" style={indent(block)}>
            🧩 Paste a link to embed
          </div>
        );
      }
      const mapSrc = mapsEmbedSrc(block.url);
      if (mapSrc) {
        return (
          <MapsEmbed src={mapSrc} href={block.url} fallback={block.title ?? block.url} style={indent(block)} />
        );
      }
      return (
        <a className="embed" href={block.url} style={indent(block)}>
          {block.title ?? block.url}
        </a>
      );
    }

    case "audio": {
      return <AudioBlockView block={block} style={indent(block)} />;
    }

    case "drawing":
      return <DrawingView block={block} style={indent(block)} onEdit={onEdit} />;
    case "whiteboard": {
      // SCR-21: an empty whiteboard block is a tap-to-start frame in the
      // document — the editor owns the drawing surface, the block only
      // promises the canvas and opens it on double-click or Enter/Space.
      if (block.elements.length === 0) {
        const empty = (
          <div
            className="wb wb-empty-block"
            style={indent(block)}
            data-testid="wb-preview-empty"
            role="img"
            tabIndex={0}
            aria-label="Whiteboard, empty — tap to start"
            onDoubleClick={onEdit}
            onKeyDown={onEdit ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onEdit(); } } : undefined}
          >
            <p>Tap to start whiteboard</p>
            <span>Double-click or press Enter to open the editor</span>
          </div>
        );
        // FEAT-37 — legacy boards wear the Update Needed label in the
        // document; the label wrapper keeps the preview itself untouched.
        return block.legacy === true ? (
          <div className="wb-legacy-wrap" data-testid="wb-legacy">
            {empty}
            <span className="wb-legacy-badge" data-testid="wb-legacy-badge">Update Needed</span>
          </div>
        ) : empty;
      }
      const byId = new Map(block.elements.map((e) => [e.id, e]));
      const cx = (e: (typeof block.elements)[number]) => e.x + e.w / 2;
      const cy = (e: (typeof block.elements)[number]) => e.y + e.h / 2;
      const preview = (
        <svg
          className="wb"
          style={indent(block)}
          viewBox="0 0 800 400"
          role="img"
          tabIndex={0}
          data-testid="wb-preview"
          aria-label={"Whiteboard, " + block.elements.length + " elements"}
          onDoubleClick={onEdit}
          onKeyDown={
            onEdit
              ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onEdit();
                  }
                }
              : undefined
          }
        >
          <defs>
            {/* SCR-21: the preview mirrors the editor canvas — same dot grid. */}
            <pattern id="wb-dots-p" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle className="wb-dot" cx="2" cy="2" r="1.5" />
            </pattern>
            <marker
              id="wb-arrow-p"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" className="wb-arrowhead" />
            </marker>
          </defs>
          <rect width="800" height="400" fill="url(#wb-dots-p)" />
          {block.elements
            .filter((e) => e.kind === "connector")
            .map((e) => {
              const a = byId.get(e.from ?? "");
              const b = byId.get(e.to ?? "");
              // Anchored connectors follow their endpoints; free connectors
              // (x2/y2) and legacy dangling lines render their own stroke —
              // same fallback order as the editor.
              let x1: number; let y1: number; let x2: number; let y2: number;
              if (a && b) {
                x1 = cx(a); y1 = cy(a); x2 = cx(b); y2 = cy(b);
              } else if (e.x2 !== undefined && e.y2 !== undefined) {
                x1 = e.x; y1 = e.y; x2 = e.x2; y2 = e.y2;
              } else {
                x1 = e.x; y1 = e.y;
                x2 = e.x + (e.w > 0 ? e.w : 120);
                y2 = e.y + (e.h > 0 ? e.h : 60);
              }
              return (
                <line
                  key={e.id}
                  className="wb-link"
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  markerEnd={e.arrow ? "url(#wb-arrow-p)" : undefined}
                />
              );
            })}
          {block.elements
            .filter((e) => e.kind !== "connector")
            .map((e) => (
              <g
                key={e.id}
                className={
                  e.kind === "shape" ? "wb-shape"
                    : e.kind === "note" ? "wb-note"
                      : e.kind === "frame" ? "wb-frame-g"
                        : e.kind === "draw" ? "wb-draw"
                          : e.kind === "text" ? "wb-text"
                            : "wb-image"
                }
              >
                {elBody(e)}
              </g>
            ))}
        </svg>
      );
      // FEAT-37 — legacy boards wear the Update Needed label in the
      // document; the label wrapper keeps the preview itself untouched.
      return block.legacy === true ? (
        <div className="wb-legacy-wrap" data-testid="wb-legacy">
          {preview}
          <span className="wb-legacy-badge" data-testid="wb-legacy-badge">Update Needed</span>
        </div>
      ) : preview;
    }

    case "toc":
      return (
        <div className="toc" style={indent(block)}>
          🗂️ Table of contents{block.maxLevel !== undefined ? ` — max level ${block.maxLevel}` : ""}
        </div>
      );

    case "status":
      return (
        <div className="status" style={indent(block)}>
          <span className={"badge " + block.status}>{block.status}</span>
          {block.label ? <span>{block.label}</span> : null}
        </div>
      );

    case "progress": {
      const v = Math.max(0, Math.min(100, block.value));
      return (
        <div className="progress" style={indent(block)}>
          <div className="bar">
            <div className="fill" style={{ width: v + "%" }} />
          </div>
          <span>{v}%</span>
        </div>
      );
    }

    case "accordion":
      return (
        <details className="accordion" open={block.open === true} style={indent(block)}>
          <summary>🪗 {block.title}</summary>
          <div className="children">
            {block.children.map((c) => <BlockView key={c.id} block={c} />)}
          </div>
        </details>
      );

    case "page":
      return (
        <div className={"page" + (block.textStyle === "card" ? " card" : "") + (block.bg === "lined" ? " bg-lined" : block.bg === "grid" ? " bg-grid" : "")}
          style={{ ...indent(block), ...(block.bgImage ? { "--page-img": `url("${block.bgImage}")` } as React.CSSProperties : {}) }}>
          <div className="page-title">📄 {block.title}</div>
          <div className="children">
            {block.content.map((c) => <BlockView key={c.id} block={c} />)}
          </div>
        </div>
      );

    case "unknown":
      return (
        <pre className="unknown" style={indent(block)}>
          ❓ {JSON.stringify(block.raw, null, 2)}
        </pre>
      );
  }
}