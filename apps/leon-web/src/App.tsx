// App.tsx — LEON editor shell: idea-style sidebar (vault docs, the live
// idea space grouped by folder, the space's tasks), block canvas with
// click-to-edit text, "/" slash menu for inserting any block type (the 8
// LEON-exclusive types included), markdown export, and re-import.
//
// Feature-first (user directive 2026-12-17): the live idea space is the app's
// primary content. idea docs arrive via the dev-server REST proxy
// (/leon-api → connect.example.com, Bearer key from repo-root .env) with a
// committed-snapshot fallback (public/leon-live.json, refreshed by
// `bun scripts/leon-api.ts`) so offline verifies and production builds still
// render the real space. Per-document idea `styling` (fontFamily,
// backgroundColor pairs, backdrop gradients, themeId) renders through
// leon-style.ts — the only place that interprets it.
//
// The sidebar mirrors my app idea's app: docs grouped per folder (GET /folders +
// /documents?folderId=…) inside collapsible groups, plus a tasks section
// (GET /tasks?scope=all) whose rows open their source document — idea shows
// tasks in the left sidebar too. The editor column is centred like a idea
// page while the styled canvas stays full-bleed.
//
// Journey hooks for scripts/verify.ts (playwright):
//   window.__leonBlocks   — live block list (snapshot comparisons)
//   window.__leonRenderMs — stress-render wall time (in-browser budget)

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_TYPES, importLeonDoc, importPlainTextSearch, newId, parseMarkdown, REGISTRY,
  serializeMarkdown, type Block, type BlockType, type LeonBlockJson, type Doc,
} from "@leon/core";
import demoJson from "../../../packages/leon-core/tests/fixtures/vault/document_doc-demo-0001.json";
import dailyJson from "../../../packages/leon-core/tests/fixtures/vault/document_doc-daily-0002.json";
import plainJson from "../../../packages/leon-core/tests/fixtures/vault/document_doc-plain-0003.json";
import { BlockView } from "./BlockView.tsx";
import { leonSeparatorVars, leonStyle } from "./leon-style.ts";
import { stressBlocks } from "./gen.ts";

declare global {
  interface Window {
    __leonBlocks?: Block[];
    __leonRenderMs?: number;
  }
}

/** The fixture vault is the single source of truth — no duplicated data. */
const DOCS: Doc[] = [
  importPlainTextSearch(demoJson),
  importPlainTextSearch(dailyJson),
  importPlainTextSearch(plainJson),
];

/** idea names daily notes by today's date — mirror that exactly. */
const TODAY = new Date().toISOString().slice(0, 10);

/** idea opens (or creates) today's note on demand — mirror that here. */
function ensureDailyDoc(): void {
  if (!DOCS.some((d) => d.isDailyNote && d.title === TODAY)) {
    DOCS.push({
      id: "daily-" + TODAY, title: TODAY, tags: ["daily"], isDailyNote: true,
      blocks: [{ id: newId(), type: "text", markdown: "" }],
    });
  }
}
ensureDailyDoc();

// --- live idea space -------------------------------------------------------

interface LeonFolder { id: string; name: string }
interface LeonCollection { id: string; name: string; documentIds?: string[] }
interface LeonTask {
  id: string; markdown: string;
  taskInfo?: { state?: string };
  location?: { type?: string; title?: string; documentId?: string };
}
interface LeonReminder {
  id: string; title?: string; text?: string; due?: string;
  location?: { documentId?: string; title?: string };
}
interface LeonSnapshot {
  fetchedAt?: string;
  folders?: LeonFolder[];
  folderDocs?: Record<string, string[]>;
  collections?: LeonCollection[];
  tasks?: LeonTask[];
  reminders?: LeonReminder[];
  contributors?: { name: string; role: string }[];
  starred?: string[];
  docs: { id: string; title: string; block: LeonBlockJson; tags?: string[] }[];
}
interface LeonState {
  docs: Doc[]; note: string;
  folders: LeonFolder[]; folderDocs: Record<string, string[]>;
  collections: LeonCollection[];
  tasks: LeonTask[]; reminders: LeonReminder[];
  contributors: { name: string; role: string }[]; starred: string[];
}

/** Wire reminder shapes vary; normalise to one sidebar-friendly shape. */
function normalizeReminders(items: unknown[]): LeonReminder[] {
  return items.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const info = (o.reminderInfo ?? {}) as Record<string, unknown>;
    const loc = (o.location ?? {}) as Record<string, unknown>;
    return {
      id: String(o.id ?? "reminder-" + i),
      title: o.title === undefined ? undefined : String(o.title),
      text: o.text === undefined ? undefined : String(o.text),
      due: info.dueDate === undefined ? undefined : String(info.dueDate),
      location: loc.documentId === undefined ? undefined : { documentId: String(loc.documentId), title: loc.title === undefined ? undefined : String(loc.title) },
    };
  });
}

function leonDocsFrom(entries: LeonSnapshot["docs"]): Doc[] {
  return entries.map((e) => ({ ...importLeonDoc(e.block), tags: e.tags ?? [] }));
}

/** my app idea's /folders mixes real folders with these special locations. */
const SPECIAL_LOCATIONS = new Set(["unsorted", "daily_notes", "trash", "templates"]);

/** Task markdown carries my app idea's checkbox/quote chrome — sidebar shows text. */
function taskLabel(md: string): string {
  return md.replace(/^\s*>\s?/gm, "").replace(/^\s*[-*]\s?\[[ xX]?\]\s?/, "").trim();
}

/** Live space first (dev proxy), committed snapshot second, offline last. */
function useLeonSpace(): LeonState {
  const [st, setSt] = useState<LeonState>({
    docs: [], note: "idea · …", folders: [], folderDocs: {}, tasks: [], reminders: [],
    contributors: [], starred: [], collections: [],
  });
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/leon-api/documents");
        if (!r.ok) throw new Error(String(r.status));
        const { items } = (await r.json()) as { items: { id: string; title: string }[] };
        const blocks: LeonBlockJson[] = [];
        for (const it of items) {
          const b = await fetch(`/leon-api/blocks?id=${encodeURIComponent(it.id)}`);
          blocks.push((await b.json()) as LeonBlockJson);
        }
        // Folder membership + tasks: my app idea's sidebar groups by folder and
        // lists tasks, so the feature UI needs them from the live proxy too.
        let folders: LeonFolder[] = [];
        const folderDocs: Record<string, string[]> = {};
        let tasks: LeonTask[] = [];
        const fr = await fetch("/leon-api/folders");
        if (fr.ok) {
          const fj = (await fr.json()) as { items: (LeonFolder & { documentCount?: number })[] };
          folders = fj.items
            .filter((f) => !SPECIAL_LOCATIONS.has(f.id))
            .map(({ id, name }) => ({ id, name }));
          for (const f of folders) {
            const mr = await fetch(`/leon-api/documents?folderId=${encodeURIComponent(f.id)}`);
            if (mr.ok) {
              const mj = (await mr.json()) as { items: { id: string }[] };
              folderDocs[f.id] = mj.items.map((i) => i.id);
            }
          }
        }
        const tr = await fetch("/leon-api/tasks?scope=all");
        if (tr.ok) tasks = ((await tr.json()) as { items: LeonTask[] }).items;
        const rr = await fetch("/leon-api/reminders");
        const reminders = rr.ok
          ? normalizeReminders(((await rr.json()) as { items?: unknown[] }).items ?? [])
          : [];
        if (!alive) return;
        setSt({
          docs: leonDocsFrom(items.map((it, i) => ({ id: it.id, title: it.title, block: blocks[i]! }))),
          note: "idea · live", folders, folderDocs, tasks, reminders,
          contributors: [], starred: [], collections: [],
        });
        return;
      } catch { /* no proxy (offline verify) → committed snapshot */ }
      try {
        const r = await fetch("/leon-live.json");
        if (!r.ok) throw new Error(String(r.status));
        const snap = (await r.json()) as LeonSnapshot;
        if (!alive) return;
        setSt({
          docs: leonDocsFrom(snap.docs),
          note: "idea · snapshot " + (snap.fetchedAt?.slice(0, 10) ?? ""),
          folders: snap.folders ?? [], folderDocs: snap.folderDocs ?? {}, tasks: snap.tasks ?? [],
          reminders: snap.reminders ?? [],
          contributors: snap.contributors ?? [], starred: snap.starred ?? [], collections: snap.collections ?? [],
        });
      } catch {
        if (alive) setSt((s) => ({ ...s, note: "idea · offline" }));
      }
    })();
    return () => { alive = false; };
  }, []);
  return st;
}

/** idea styling picks the "light dark" half of each colour pair. */
function useDarkMode(): boolean {
  const [dark, setDark] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  return dark;
}

function freshBlock(t: BlockType): Block {
  const id = newId();
  const kid = newId();
  switch (t) {
    case "text": return { id, type: "text", markdown: "New text" };
    case "line": return { id, type: "line", lineStyle: "regular" };
    case "code": return { id, type: "code", language: "ts", rawCode: "// code" };
    case "table": return { id, type: "table", markdown: "| a | b |\n| --- | --- |\n| 1 | 2 |" };
    case "math": return { id, type: "math", latex: "x^2" };
    case "richUrl": return { id, type: "richUrl", url: "https://example.com", title: "Link" };
    case "image": return { id, type: "image", url: "https://example.com/i.png", altText: "image" };
    case "file": return { id, type: "file", fileName: "file.pdf" };
    case "video": return { id, type: "video", url: "https://example.com/v.mp4" };
    case "diagram": return { id, type: "diagram", mermaid: "graph TD;\n  A --> B" };
    case "diff": return { id, type: "diff", code: "+ added\n- removed" };
    case "embed": return { id, type: "embed", url: "https://example.com", title: "Embed" };
    case "whiteboard": return { id, type: "whiteboard", elements: [{ id: kid, kind: "note", x: 20, y: 20, w: 200, h: 90, text: "New note" }] };
    case "toc": return { id, type: "toc" };
    case "status": return { id, type: "status", status: "todo", label: "New status" };
    case "progress": return { id, type: "progress", value: 50 };
    case "accordion": return { id, type: "accordion", title: "New accordion", open: true, children: [{ id: kid, type: "text", markdown: "Hidden child" }] };
    case "page": return { id, type: "page", title: "New page", textStyle: "page", content: [{ id: kid, type: "text", markdown: "Page body" }] };
    case "unknown": return { id, type: "unknown", raw: { type: "whiteboard" } };
  }
}

export function App() {
  const [docIdx, setDocIdx] = useState(0);
  const [blocks, setBlocks] = useState<Block[]>(() => DOCS[0].blocks.map((b) => ({ ...b })));
  const [editing, setEditing] = useState<number | null>(null);
  const [slash, setSlash] = useState(false);
  const [exportMd, setExportMd] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [stressMs, setStressMs] = useState<number | null>(null);
  const stressT0 = useRef(0);
  const stressPending = useRef(false);
  const dragFrom = useRef<number | null>(null);

  // Tauri desktop shell: the native File menu drives open/save through two
  // events; both are inert in a plain browser (no __TAURI_INTERNALS__).
  const blocksRef = useRef<Block[]>([]);
  useEffect(() => { blocksRef.current = blocks; }, [blocks]);
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let un: (() => void) | undefined;
    (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const { invoke } = await import("@tauri-apps/api/core");
        const u1 = await listen<{ content: string }>("leon://open", (e) => {
          setEditing(null);
          setBlocks(parseMarkdown(e.payload.content));
        });
        const u2 = await listen("leon://save", () => {
          void invoke("save_markdown", { content: serializeMarkdown(blocksRef.current) });
        });
        un = () => { u1(); u2(); };
      } catch { /* not the tauri shell */ }
    })();
    return () => un?.();
  }, []);
  const leon = useLeonSpace();
  const dark = useDarkMode();
  const allDocs = useMemo(() => [...DOCS, ...leon.docs], [leon.docs]);

  // my app idea's Space Settings → Tags lists the space's tags; the sidebar can
  // narrow the doc lists to one tag at a time. Clicking again clears.
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const shown = (d: Doc) => !tagFilter || d.tags.includes(tagFilter);
  const tagAgg = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const d of allDocs) for (const t of d.tags) m.set(t, [...(m.get(t) ?? []), d.id]);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [allDocs]);

  // Sidebar folder groups: each real folder lists its docs; anything left
  // over (a doc in no folder, or a dup) lands in "Unsorted".
  const leonGroups = useMemo(() => {
    const used = new Set<string>();
    const groups: { name: string; ids: string[] }[] = [];
    for (const f of leon.folders) {
      const ids = (leon.folderDocs[f.id] ?? []).filter((id) => {
        if (used.has(id)) return false;
        used.add(id);
        return true;
      });
      if (ids.length) groups.push({ name: f.name, ids });
    }
    const rest = leon.docs.filter((d) => !used.has(d.id)).map((d) => d.id);
    if (rest.length) groups.push({ name: "Unsorted", ids: rest });
    return groups;
  }, [leon]);

  // Journey hooks: expose the live block list + stress render timing.
  useEffect(() => { window.__leonBlocks = blocks; }, [blocks]);
  useEffect(() => {
    if (!stressPending.current) return;
    stressPending.current = false;
    const ms = performance.now() - stressT0.current;
    window.__leonRenderMs = ms;
    setStressMs(ms);
  }, [blocks]);

  // "/" opens the slash menu anywhere outside a text input.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "TEXTAREA" || tag === "INPUT") return;
      if (e.key === "/") {
        e.preventDefault();
        setSlash(true);
      } else if (e.key === "Escape") {
        setSlash(false);
        setEditing(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const openDoc = (i: number) => {
    setDocIdx(i);
    setBlocks(allDocs[i].blocks.map((b) => ({ ...b })));
    setEditing(null);
    setSlash(false);
    setExportMd(null);
    setStressMs(null);
    stressPending.current = false;
  };

  const openDocById = (docId: string | undefined) => {
    const i = allDocs.findIndex((d) => d.id === docId);
    if (i >= 0) openDoc(i);
  };

  /** my app idea's Navigation ▸ Daily Note opens today's note; vault doc wins. */
  const openDailyNote = () => {
    const i = DOCS.findIndex((d) => d.isDailyNote && d.title === TODAY);
    if (i >= 0) openDoc(i);
  };

  const commitEdit = (i: number, md: string) => {
    setBlocks((bs) => bs.map((b, j) => (j === i && b.type === "text" ? { ...b, markdown: md } : b)));
    setEditing(null);
  };

  const insertFresh = (t: BlockType) => {
    setBlocks((bs) => [...bs, freshBlock(t)]);
    setSlash(false);
  };

  const runStress = () => {
    stressT0.current = performance.now();
    stressPending.current = true;
    setSlash(false);
    setEditing(null);
    setBlocks(stressBlocks(1000));
  };

  const doc = allDocs[docIdx];
  const [infoOpen, setInfoOpen] = useState(true);
  // my app idea's Info panel shows a document's location; mirror that reverse lookup.
  const docLocation = doc.isDailyNote
    ? "Daily notes"
    : leon.folders.find((f) => (leon.folderDocs[f.id] ?? []).includes(doc.id))?.name
      ?? (DOCS.some((d) => d.id === doc.id) ? "Leon vault" : "Unsorted");

  return (
    <div className={"app" + (infoOpen ? "" : " info-off")}>
      <aside className="sidebar">
        <header>
          <h1>LEON</h1>
        </header>
        <nav>
          <div className="nav-group">
            <span className="nav-sep">Daily note</span>
            <button
              data-testid="daily-note"
              className={doc.isDailyNote && doc.title === TODAY ? "on" : ""}
              onClick={openDailyNote}
            >
              <span className="tick">🗓</span>
              <span className="trunc">Today · {TODAY}</span>
            </button>
          </div>

          {leon.starred.length > 0 && (
            <div className="nav-group" data-testid="starred-group">
              <span className="nav-sep">Starred</span>
              {leon.starred.map((id) => {
                const ci = leon.docs.findIndex((d) => d.id === id);
                if (ci < 0) return null;
                const i = DOCS.length + ci;
                return (
                  <button
                    key={id}
                    data-testid={"starred-" + id}
                    className={i === docIdx ? "on" : ""}
                    onClick={() => openDoc(i)}
                  >
                    <span className="trunc">{leon.docs[ci]?.title ?? id}</span>
                  </button>
                );
              })}
            </div>
          )}

          {leon.collections.length > 0 && (
            <div className="nav-group" data-testid="collections-group">
              <span className="nav-sep">Collections</span>
              {leon.collections.map((c) => {
                const first = c.documentIds?.[0];
                const ci = first !== undefined ? leon.docs.findIndex((d) => d.id === first) : -1;
                return (
                  <button
                    key={c.id}
                    data-testid={"col-" + c.id}
                    className={ci >= 0 && DOCS.length + ci === docIdx ? "on" : ""}
                    onClick={() => { if (ci >= 0) openDoc(DOCS.length + ci); }}
                  >
                    <span className="trunc">{c.name}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="nav-group">
            <span className="nav-sep">Leon vault</span>
            {DOCS.map((d, i) => (
              shown(d) ? (
                <button
                  key={d.id}
                  data-testid={"doc-" + d.id}
                  className={i === docIdx ? "on" : ""}
                  onClick={() => openDoc(i)}
                >
                  <span className="trunc">{d.title}</span>
                </button>
              ) : null
            ))}
          </div>

          {leon.docs.length > 0 && (
            <div className="nav-group">
              <span className="nav-sep">{leon.note}</span>
              {leonGroups.map((g) => (
                <details className="folder" open key={g.name}>
                  <summary>{g.name}</summary>
                  <div className="folder-docs">
                    {g.ids.map((id) => {
                      const ci = leon.docs.findIndex((d) => d.id === id);
                      const i = DOCS.length + ci;
                      const d = allDocs[i];
                      if (!d || !shown(d)) return null;
                      return (
                        <button
                          key={id}
                          data-testid={"doc-" + id}
                          className={i === docIdx ? "on" : ""}
                          onClick={() => openDoc(i)}
                        >
                          <span className="trunc">{leon.docs[ci]?.title ?? id}</span>
                        </button>
                      );
                    })}
                  </div>
                </details>
              ))}
            </div>
          )}

          {leon.tasks.length > 0 && (
            <div className="nav-group">
              <span className="nav-sep">Tasks · {leon.tasks.length}</span>
              {leon.tasks.map((t) => {
                const done = t.taskInfo?.state === "done";
                return (
                  <button
                    key={t.id}
                    data-testid={"task-" + t.id}
                    className="task-row"
                    title={`${taskLabel(t.markdown)} — ${t.location?.title ?? ""}`}
                    onClick={() => openDocById(t.location?.documentId)}
                  >
                    <span className={"tick" + (done ? " on" : "")}>{done ? "☑" : "☐"}</span>
                    <span className="trunc">{taskLabel(t.markdown)}</span>
                    <span className="task-src">{t.location?.title ?? ""}</span>
                  </button>
                );
              })}
            </div>
          )}

          {leon.reminders.length > 0 && (
            <div className="nav-group">
              <span className="nav-sep">Reminders · {leon.reminders.length}</span>
              {leon.reminders.map((r) => (
                <button
                  key={r.id}
                  data-testid={"reminder-" + r.id}
                  className="task-row"
                  title={`${r.title ?? r.text ?? r.id} — ${r.location?.title ?? ""}`}
                  onClick={() => openDocById(r.location?.documentId)}
                >
                  <span className="tick">⏰</span>
                  <span className="trunc">{r.title ?? r.text ?? r.id}</span>
                  {r.due ? <span className="task-src">{r.due.slice(0, 10)}</span> : null}
                </button>
              ))}
            </div>
          )}

          {tagAgg.length > 0 && (
            <div className="nav-group">
              <span className="nav-sep">Tags · {tagAgg.length}</span>
              {tagAgg.map(([name, ids]) => (
                <button
                  key={name}
                  data-testid={"tag-" + name}
                  className={tagFilter === name ? "on" : ""}
                  onClick={() => setTagFilter(tagFilter === name ? null : name)}
                >
                  <span className="trunc">#{name}</span>
                  <span className="task-src">{ids.length}</span>
                </button>
              ))}
            </div>
          )}
        </nav>
        <div className="tools">
          <button data-testid="export-md" onClick={() => setExportMd(serializeMarkdown(blocks))}>
            Export markdown
          </button>
          <button data-testid="stress-btn" onClick={runStress}>
            Load 1 000-block doc
          </button>
          <span data-testid="block-count">{blocks.length} blocks</span>
          {stressMs !== null && <span data-testid="render-ms">render {stressMs.toFixed(0)} ms</span>}
        </div>
      </aside>

      <div className="main">
        <div className="doc-toolbar">
          <button
            className="round"
            data-testid="add-block"
            title="New block"
            onClick={() => insertFresh("text")}
          >
            ＋
          </button>
          <span className="doc-actions">
            <button
              className="round"
              data-testid="info-toggle"
              title="Toggle info panel"
              onClick={() => setInfoOpen((v) => !v)}
            >
              ◧
            </button>
            <button
              className="share"
              data-testid="info-share"
              onClick={() => setExportMd(serializeMarkdown(blocks))}
            >
              Share
            </button>
          </span>
        </div>
        <div className="doc-meta">
          <strong>{doc.title}</strong>
          {doc.isDailyNote ? <span className="badge doing">daily note</span> : null}
          {doc.tags.map((t) => <span key={t} className="tag">#{t}</span>)}
          {doc.modified ? <span className="muted">{doc.modified.toLocaleDateString()}</span> : null}
        </div>

        <main
          id="editor"
          data-testid="editor"
          className={doc.styling ? "styled" : ""}
          style={{ ...leonStyle(doc.styling, dark), ...leonSeparatorVars(doc.styling) }}
        >
          <div className="col">
            {blocks.map((b, i) => (
              <div
                key={b.id}
                data-testid={"block-" + i}
                draggable
                onDragStart={() => { dragFrom.current = i; }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  const from = dragFrom.current;
                  dragFrom.current = null;
                  if (from === null || from === i) return;
                  setEditing(null);
                  setBlocks((bs) => {
                    const next = bs.slice();
                    const moved = next.splice(from, 1)[0] as Block;
                    next.splice(i, 0, moved);
                    return next;
                  });
                }}
                onClick={b.type === "text" ? () => setEditing(i) : undefined}
              >
                <BlockView
                  block={b}
                  editing={editing === i}
                  onCommit={b.type === "text" ? (md) => commitEdit(i, md) : undefined}
                  onCancel={() => setEditing(null)}
                />
              </div>
            ))}
          </div>
        </main>

        {slash && (
          <div className="slash" data-testid="slash-menu" role="menu">
            {ALL_TYPES.map((t) => (
              <button key={t} data-testid={"slash-" + t} role="menuitem" onClick={() => insertFresh(t)}>
                {REGISTRY[t].icon} {REGISTRY[t].label}
                {REGISTRY[t].exclusive ? " ✦" : ""}
              </button>
            ))}
            <button data-testid="slash-close" onClick={() => setSlash(false)}>✕ close</button>
          </div>
        )}

        {exportMd !== null && (
          <section className="panel">
            <h2>Exported markdown</h2>
            <textarea data-testid="export-area" readOnly value={exportMd} />
            <div className="row">
              <button onClick={() => setImportText(exportMd)}>Send to re-import ↓</button>
              <button onClick={() => setExportMd(null)}>Close</button>
            </div>
          </section>
        )}

        <section className="panel">
          <h2>Re-import markdown</h2>
          <textarea
            data-testid="import-area"
            value={importText}
            placeholder="Paste idea/LEON markdown here…"
            onChange={(e) => setImportText(e.target.value)}
          />
          <div className="row">
            <button
              data-testid="reimport-btn"
              onClick={() => {
                setBlocks(parseMarkdown(importText));
                setEditing(null);
                setStressMs(null);
                stressPending.current = false;
              }}
            >
              Re-import
            </button>
            <button onClick={() => setImportText("")}>Clear</button>
          </div>
        </section>
      </div>

      <aside className="info" data-testid="info-panel">
        <div className="info-head">
          <span className="info-tab">Info</span>
          <button
            className="info-collapse"
            data-testid="info-collapse"
            title="Hide info"
            onClick={() => setInfoOpen(false)}
          >
            ✕
          </button>
        </div>
        <section>
          <span className="info-sep">Properties</span>
          {doc.modified ? (
            <span className="info-row">Updated · {doc.modified.toLocaleDateString()}</span>
          ) : null}
          <span className="info-row">Author · {leon.contributors[0]?.name ?? "—"}</span>
        </section>
        <section>
          <span className="info-sep">Location</span>
          <span className="info-row" data-testid="info-location">📁 {docLocation}</span>
        </section>
        {doc.tags.length > 0 && (
          <section>
            <span className="info-sep">Tags</span>
            <span className="info-row">{doc.tags.map((t) => "#" + t).join(" ")}</span>
          </section>
        )}
        <section>
          <span className="info-sep">Actions</span>
          <button
            className="info-btn"
            data-testid="info-export"
            onClick={() => setExportMd(serializeMarkdown(blocks))}
          >
            Export markdown
          </button>
        </section>
      </aside>
    </div>
  );
}