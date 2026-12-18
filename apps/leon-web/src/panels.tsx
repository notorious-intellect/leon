// panels.tsx — the right-hand inspector tabs (Insert · Format · Style · Info),
// the toolbar popovers (Share/publish, Assistant), the find & replace bar, the
// quick-open palette, settings, templates, the collections view, the mini
// calendar and the widget rail. Everything here is presentational: the App
// owns state and passes stable callbacks.
//
// Sources: my app idea capture 2026-12-18 (right panel tab strip, Style tab
// rows, info panel segments, toolbar pills) + docs.example.com.

import { useMemo, useState } from "react";
import { ALL_TYPES, REGISTRY, type Block, type Doc, type TextBlock } from "@leon/core";
import { BACKDROPS, CARD_ASSETS, COVERS, DOC_COLORS, STYLES, TEXT_COLORS, WASHIS } from "./style-assets.ts";

// --- tab strip ---------------------------------------------------------------

export function TabStrip({ tabs, active, onPick, onClose }: {
  tabs: { id: string; title: string }[];
  active: string;
  onPick: (id: string) => void;
  onClose: (id: string) => void;
}) {
  return (
    <div className="tabstrip" data-testid="tab-strip" role="tablist">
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
export interface Comment { id: string; author: string; text: string; at: number }

export function InfoTab({ doc, location, backlinks, comments, history, starred,
  onAddComment, onRestore, onStar, onDelete, onPresent }: {
  doc: Doc;
  location: string;
  backlinks: { id: string; title: string }[];
  comments: Comment[];
  history: HistoryEntry[];
  starred: boolean;
  onAddComment: (text: string) => void;
  onRestore: (h: HistoryEntry) => void;
  onStar: () => void;
  onDelete: () => void;
  onPresent: () => void;
}) {
  const [segment, setSegment] = useState<"page" | "actions">("page");
  const [comment, setComment] = useState("");
  const [showHistory, setShowHistory] = useState(false);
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
            <span className="info-row">Updated · {doc.modified ? doc.modified.toLocaleDateString() : "—"}</span>
            <span className="info-row">Type · {doc.isDailyNote ? "Daily note" : "Document"}</span>
          </section>
          <section>
            <span className="info-sep">Document review</span>
            {["Needs review", "Approved", "Style pass", "Fact check"].map((r) => (
              <button key={r} className="info-btn review" data-testid={"review-" + r.replace(/\s/g, "-")} onClick={() => undefined}>
                ◻ {r}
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
            <button className="info-btn" data-testid="act-move" onClick={() => undefined}> Move to…</button>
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

export function InsertTab({ onInsert }: { onInsert: (t: Block["type"]) => void }) {
  return (
    <div className="insert-tab" data-testid="insert-tab">
      {ALL_TYPES.map((t) => (
        <button key={t} data-testid={"insert-" + t} onClick={() => onInsert(t)}>
          {REGISTRY[t].icon} {REGISTRY[t].label}
        </button>
      ))}
    </div>
  );
}

export function FormatTab({ block, onFormat }: {
  block: TextBlock | undefined;
  onFormat: (patch: Partial<TextBlock>) => void;
}) {
  if (!block) return <div className="info-tab muted" data-testid="format-tab">Select a text block to format it.</div>;
  return (
    <div className="info-tab format-tab" data-testid="format-tab">
      <span className="info-sep">Text style</span>
      <div className="row">
        {([["", "Aa"], ["h1", "H1"], ["h2", "H2"], ["h3", "H3"]] as const).map(([s, label]) => (
          <button
            key={s}
            className={((block.textStyle ?? "") === s) ? "on" : ""}
            data-testid={"textstyle-" + (s || "text")}
            onClick={() => onFormat({ textStyle: s === "" ? undefined : s })}
          >
            {label}
          </button>
        ))}
      </div>
      <span className="info-sep">List style</span>
      <div className="row">
        {(["bullet", "numbered", "task"] as const).map((s) => (
          <button key={s} className={block.listStyle === s ? "on" : ""} data-testid={"liststyle-" + s} onClick={() => onFormat({ listStyle: s })}>
            {s === "bullet" ? "•" : s === "numbered" ? "1." : "☐"}
          </button>
        ))}
      </div>
      <span className="info-sep">Inline</span>
      <div className="row">
        <button data-testid="fmt-bold" onClick={() => onFormat({ markdown: `**${block.markdown}**` })}>B</button>
        <button data-testid="fmt-italic" onClick={() => onFormat({ markdown: `*${block.markdown}*` })}>I</button>
        <button data-testid="fmt-code" onClick={() => onFormat({ markdown: `${block.markdown}` })}>`x`</button>
      </div>
    </div>
  );
}

// --- find & replace -----------------------------------------------------------

export function FindBar({ onClose, blocks, onReplaceAll }: {
  onClose: () => void;
  blocks: Block[];
  onReplaceAll: (find: string, repl: string) => void;
}) {
  const [find, setFind] = useState("");
  const [repl, setRepl] = useState("");
  const count = useMemo(() => {
    if (!find) return 0;
    const q = find.toLowerCase();
    return blocks.reduce((n, b) => {
      const md = b.type === "text" || b.type === "table" || b.type === "code" ? String((b as { markdown?: string }).markdown ?? "") : "";
      return n + md.toLowerCase().split(q).length - 1;
    }, 0);
  }, [find, blocks]);
  return (
    <div className="findbar" data-testid="find-bar">
      <input
        data-testid="find-input"
        autoFocus
        value={find}
        placeholder="Find"
        onChange={(e) => setFind(e.target.value)}
      />
      <span className="muted" data-testid="find-count">{count} match{count === 1 ? "" : "es"}</span>
      <input
        data-testid="replace-input"
        value={repl}
        placeholder="Replace"
        onChange={(e) => setRepl(e.target.value)}
      />
      <button data-testid="replace-all" onClick={() => onReplaceAll(find, repl)}>Replace all</button>
      <button onClick={onClose}>✕</button>
    </div>
  );
}

// --- quick open ----------------------------------------------------------------

export function QuickOpen({ open, docs, onOpen, onClose }: {
  open: boolean;
  docs: { id: string; title: string }[];
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  if (!open) return null;
  const hits = docs.filter((d) => d.title.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal quick-open" data-testid="quick-open" onClick={(e) => e.stopPropagation()}>
        <input
          data-testid="quick-input"
          autoFocus
          value={q}
          placeholder="Jump to a document…"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits[0]) { onOpen(hits[0].id); setQ(""); onClose(); }
            if (e.key === "Escape") onClose();
          }}
        />
        <div className="quick-list">
          {hits.map((d) => (
            <button key={d.id} data-testid={"quick-" + d.id} onClick={() => { onOpen(d.id); setQ(""); onClose(); }}>
              <span className="trunc">{d.title}</span>
            </button>
          ))}
          {hits.length === 0 && <span className="muted">No matches.</span>}
        </div>
      </div>
    </div>
  );
}

// --- settings ------------------------------------------------------------------

const SHORTCUTS: [string, string][] = [
  ["⌘K / ⌘⇧O", "Quick open a document"],
  ["⌘F", "Find & replace in the document"],
  ["/", "Insert block menu"],
  ["⌘T", "Open today's daily note"],
  ["Esc", "Close menus and editors"],
  ["Enter", "Commit a block edit"],
];

export function SettingsModal({ open, darkMode, setDarkMode, onClose }: {
  open: boolean;
  darkMode: boolean | null;
  setDarkMode: (v: boolean | null) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal settings" data-testid="settings-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Settings</h2>
        <section>
          <span className="info-sep">Account</span>
          <span className="info-row">👤 Tim · Notorious Intellect space</span>
        </section>
        <section>
          <span className="info-sep">Appearance</span>
          <div className="row">
            <button data-testid="appearance-system" className={darkMode === null ? "on" : ""} onClick={() => setDarkMode(null)}>System</button>
            <button data-testid="appearance-light" className={darkMode === false ? "on" : ""} onClick={() => setDarkMode(false)}>Light</button>
            <button data-testid="appearance-dark" className={darkMode === true ? "on" : ""} onClick={() => setDarkMode(true)}>Dark</button>
          </div>
        </section>
        <section>
          <span className="info-sep">On-device folders</span>
          <span className="info-row">📁 /Users/tim/Repos · 2.2 MB</span>
        </section>
        <section>
          <span className="info-sep">Keyboard shortcuts</span>
          {SHORTCUTS.map(([k, v]) => (
            <span key={k} className="info-row shortcut"><kbd>{k}</kbd> {v}</span>
          ))}
        </section>
        <button data-testid="settings-close" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

// --- templates -----------------------------------------------------------------

export const TEMPLATES: { name: string; title: string; markdown: string }[] = [
  { name: "Gratitude Journal", title: "Gratitude Journal", markdown: "# Gratitude\n\n- Today I am grateful for\n" },
  { name: "Weekly Review", title: "Weekly Review", markdown: "# Weekly Review\n\n## Wins\n\n- \n\n## Open loops\n\n- [ ] \n\n## Next week\n\n- \n" },
  { name: "Meeting Notes", title: "Meeting Notes", markdown: "# Meeting Notes\n\n**Attendees:** \n\n## Decisions\n\n- \n\n## Actions\n\n- [ ] \n" },
];

export function TemplatesModal({ open, onCreate, onClose }: {
  open: boolean;
  onCreate: (title: string, markdown: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal templates" data-testid="templates-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Templates</h2>
        <div className="template-grid">
          {TEMPLATES.map((t) => (
            <button key={t.name} className="style-card" data-testid={"template-" + t.name.replace(/\s/g, "-")} onClick={() => { onCreate(t.title, t.markdown); onClose(); }}>
              <span>{t.name}</span>
            </button>
          ))}
        </div>
        <button data-testid="templates-close" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

// --- share / publish -----------------------------------------------------------

export function PublishPopover({ open, docTitle, onClose }: { open: boolean; docTitle: string; onClose: () => void }) {
  const [web, setWeb] = useState(true);
  const [password, setPassword] = useState("");
  if (!open) return null;
  const slug = docTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (
    <div className="publish" data-testid="publish-popover">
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
      <button data-testid="publish-done" onClick={onClose}>Done</button>
    </div>
  );
}

// --- assistant -----------------------------------------------------------------

export function AssistantPanel({ open, blocks, onClose }: { open: boolean; blocks: Block[]; onClose: () => void }) {
  const [out, setOut] = useState("");
  const text = useMemo(() => blocks
    .filter((b) => b.type === "text")
    .map((b) => (b as TextBlock).markdown)
    .join(" "), [blocks]);
  if (!open) return null;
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
    <div className="assistant" data-testid="assistant-panel">
      <h3>Assistant</h3>
      <div className="row">
        <button data-testid="ai-summarize" onClick={summarize}>Summarize</button>
        <button data-testid="ai-translate" onClick={translate}>Translate</button>
        <button data-testid="ai-spell" onClick={spell}>Check spelling</button>
      </div>
      <p className="assistant-out" data-testid="assistant-out">{out || "Pick an action."}</p>
      <button onClick={onClose}>Close</button>
    </div>
  );
}

// --- collections view ----------------------------------------------------------

export function CollectionView({ name, docIds, docs, onOpenDoc, onRemove }: {
  name: string;
  docIds: string[];
  docs: Doc[];
  onOpenDoc: (id: string) => void;
  onRemove: () => void;
}) {
  const [mode, setMode] = useState<"table" | "gallery" | "kanban">("table");
  const members = docIds.map((id) => docs.find((d) => d.id === id)).filter((d): d is Doc => Boolean(d));
  return (
    <div className="collection-view" data-testid="collection-view">
      <div className="row">
        <strong>{name}</strong>
        {(["table", "gallery", "kanban"] as const).map((m) => (
          <button key={m} className={mode === m ? "on" : ""} data-testid={"colmode-" + m} onClick={() => setMode(m)}>{m}</button>
        ))}
        <button data-testid="col-remove" onClick={onRemove}>Remove collection</button>
      </div>
      {members.length === 0 && <p className="muted">Empty collection — add documents from the sidebar.</p>}
      {mode === "table" && (
        <table data-testid="col-table">
          <tbody>
            {members.map((m, i) => (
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
          {members.map((m, i) => (
            <button key={m.id} className="style-card" style={{ backgroundImage: `url("${CARD_ASSETS[i % CARD_ASSETS.length]!}")` }} data-testid={"colcard-" + m.id} onClick={() => onOpenDoc(m.id)}>
              <span>{m.title}</span>
            </button>
          ))}
        </div>
      )}
      {mode === "kanban" && (
        <div className="kanban">
          {["todo", "doing", "done"].map((s, si) => (
            <div key={s} className="kanban-col">
              <span className="nav-sep">{s}</span>
              {members.filter((_, i) => i % 3 === si).map((m) => (
                <button key={m.id} className="kanban-card" data-testid={"kanban-" + s + "-" + m.id} onClick={() => onOpenDoc(m.id)}>{m.title}</button>
              ))}
            </div>
          ))}
        </div>
      )}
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
      <span className="nav-sep">{first.toLocaleString(undefined, { month: "long" })} {y}</span>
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
      <div className="cal-sync" data-testid="cal-sync">
        <span className="cal-chip">☁ Apple</span>
        <span className="cal-chip">G</span>
        <span className="cal-chip">⊙ Outlook</span>
      </div>
    </div>
  );
}

// --- widgets -------------------------------------------------------------------

export function WidgetsRow({ todaySnippet, dueLabels, starredCount, onToday, onStarred }: {
  todaySnippet: string;
  dueLabels: string[];
  starredCount: number;
  onToday: () => void;
  onStarred: () => void;
}) {
  return (
    <div className="widgets" data-testid="widgets-row">
      <button className="widget" data-testid="widget-today" onClick={onToday}>
        <span className="nav-sep">Today</span>
        <span className="trunc">{todaySnippet || "Empty note — open it"}</span>
      </button>
      <button className="widget" data-testid="widget-due" onClick={onToday}>
        <span className="nav-sep">Due</span>
        <span className="trunc">{dueLabels[0] ?? (dueLabels.length === 0 ? "Nothing due" : `${dueLabels.length} tasks`)}</span>
      </button>
      <button className="widget" data-testid="widget-starred" onClick={onStarred}>
        <span className="nav-sep">Starred</span>
        <span className="trunc">{starredCount} document{starredCount === 1 ? "" : "s"}</span>
      </button>
    </div>
  );
}