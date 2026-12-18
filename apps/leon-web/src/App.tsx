// App.tsx — LEON editor shell: idea-style sidebar (search, daily note,
// starred, collections, vault + live idea space grouped by folder, tasks,
// reminders, tags, widgets, mini calendar), a block canvas with click-to-edit
// WYSIWYG text, "/" slash menu, tabs, find & replace, quick open, settings,
// templates, publish popover and an assistant panel — plus the four-tab
// inspector (Insert · Format · Style · Info) that mirrors my app idea's right panel.
//
// Feature-first (user directive 2026-12-17): the live idea space is the app's
// primary content. idea docs arrive via the dev-server REST proxy
// (/leon-api → connect.example.com, Bearer key from repo-root .env) with a
// committed-snapshot fallback (public/leon-live.json) so offline verifies and
// production builds still render the real space. Per-document idea `styling`
// renders through leon-style.ts; the Style tab edits it live (styleOverride).
//
// Journey hooks for scripts/verify.ts (playwright):
//   window.__leonBlocks   — live block list (snapshot comparisons)
//   window.__leonRenderMs — stress-render wall time (in-browser budget)

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ALL_TYPES, importLeonDoc, importPlainTextSearch, newId, parseMarkdown, REGISTRY,
  serializeMarkdown, type Block, type BlockType, type LeonBlockJson, type Doc,
  type TextBlock,
} from "@leon/core";
import demoJson from "../../../packages/leon-core/tests/fixtures/vault/document_doc-demo-0001.json";
import dailyJson from "../../../packages/leon-core/tests/fixtures/vault/document_doc-daily-0002.json";
import plainJson from "../../../packages/leon-core/tests/fixtures/vault/document_doc-plain-0003.json";
import { BlockView } from "./BlockView.tsx";
import { leonSeparatorVars, leonStyle } from "./leon-style.ts";
import { stressBlocks } from "./gen.ts";
import {
  AssistantPanel, CalendarMini, CollectionView, FindBar, FormatTab, InfoTab,
  InsertTab, PublishPopover, QuickOpen, SettingsModal, StyleTab, TabStrip,
  TemplatesModal, WidgetsRow, type Comment, type HistoryEntry,
} from "./panels.tsx";

declare global {
  interface Window {
    __leonBlocks?: Block[];
    __leonDocs?: Doc[];
    __leonRenderMs?: number;
  }
}

/** The fixture vault is the single source of truth — no duplicated data. */
const DOCS: Doc[] = [
  importPlainTextSearch(demoJson),
  importPlainTextSearch(dailyJson),
  importPlainTextSearch(plainJson),
];

/** Bumped when DOCS mutates at runtime (templates, daily notes) so the
 *  allDocs memo — and every lookup built on it — recomputes. */
let vaultVersion = 0;
const vaultListeners = new Set<() => void>();
function bumpVault() {
  vaultVersion++;
  for (const fn of vaultListeners) fn();
}

/** idea names daily notes by today's date — mirror that exactly. */
const TODAY = new Date().toISOString().slice(0, 10);

/** idea opens (or creates) a daily note on demand — mirror that here. */
function ensureDailyDoc(title = TODAY): Doc | undefined {
  const existing = DOCS.find((d) => d.isDailyNote && d.title === title);
  if (existing) return existing;
  const doc: Doc = {
    id: "daily-" + title, title, tags: ["daily"], isDailyNote: true,
    blocks: [{ id: newId(), type: "text", markdown: "" }],
  };
  DOCS.push(doc);
  bumpVault();
  return doc;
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
  days?: string[];
  contributors?: { name: string; role: string }[];
  starred?: string[];
  docs: { id: string; title: string; block: LeonBlockJson; tags?: string[] }[];
}
interface LeonState {
  docs: Doc[]; note: string;
  folders: LeonFolder[]; folderDocs: Record<string, string[]>;
  collections: LeonCollection[];
  tasks: LeonTask[]; reminders: LeonReminder[];
  daysDates: string[];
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
    daysDates: [], contributors: [], starred: [], collections: [],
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
          daysDates: [], contributors: [], starred: [], collections: [],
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
          daysDates: snap.days ?? [],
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

type PanelTab = "insert" | "format" | "style" | "info";

export function App() {
  const [docIdx, setDocIdx] = useState(0);
  const [blocks, setBlocks] = useState<Block[]>(() => DOCS[0]!.blocks.map((b) => ({ ...b })));
  const [editing, setEditing] = useState<number | null>(null);
  const [slash, setSlash] = useState(false);
  const [exportMd, setExportMd] = useState<string | null>(null);
  const [importText, setImportText] = useState("");
  const [stressMs, setStressMs] = useState<number | null>(null);
  const stressT0 = useRef(0);
  const stressPending = useRef(false);
  const stressMeasured = useRef(false);
  const dragFrom = useRef<number | null>(null);

  // --- feature shell state ----------------------------------------------------
  const [panelTab, setPanelTab] = useState<PanelTab>("info");
  const [infoOpen, setInfoOpen] = useState(true);
  const [styleOverride, setStyleOverride] = useState<Record<string, unknown> | null>(null);
  const [tabOrder, setTabOrder] = useState<string[]>([]);
  const [collectionSel, setCollectionSel] = useState<string | null>(null);
  const [localCollections, setLocalCollections] = useState<LeonCollection[]>([]);
  const [vaultVersion, setVaultVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [findOpen, setFindOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [darkOverride, setDarkOverride] = useState<boolean | null>(null);
  const [present, setPresent] = useState(false);
  const [trashIds, setTrashIds] = useState<string[]>([]);
  const [localStars, setLocalStars] = useState<string[]>([]);
  const [comments, setComments] = useState<Record<string, Comment[]>>({});
  const [history, setHistory] = useState<Record<string, HistoryEntry[]>>({});
  const [backStack, setBackStack] = useState<string[]>([]);
  const docIdRef = useRef<string>("");
  useEffect(() => { docIdRef.current = allDocsSafe(docIdx); }, [docIdx]); // set below
  // Persist edited / re-imported blocks back into the vault doc so vault-wide
  // queries (backlinks, tags, tasks) see them — bumpVault invalidates memos.
  // Stress-test blocks are scratch: never persisted into the vault doc.
  useEffect(() => {
    if (stressPending.current) return;
    const d = DOCS.find((x) => x.id === docIdRef.current);
    if (d && d.blocks !== blocks) {
      d.blocks = blocks;
      bumpVault();
    }
  }, [blocks]);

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
  const systemDark = useDarkMode();
  const dark = darkOverride ?? systemDark;
  // subscribe the allDocs memo to runtime vault mutations
  useEffect(() => {
    const fn = () => setVaultVersion((v) => v + 1);
    vaultListeners.add(fn);
    return () => { vaultListeners.delete(fn); };
  }, []);

  const allDocs = useMemo(() => [...DOCS, ...leon.docs], [leon.docs, vaultVersion]);
  function allDocsSafe(i: number): string { return allDocs[i]?.id ?? ""; }

  // my app idea's Space Settings → Tags lists the space's tags; the sidebar can
  // narrow the doc lists to one tag at a time. Clicking again clears.
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const shown = (d: Doc) =>
    (!tagFilter || d.tags.includes(tagFilter)) &&
    (!search || d.title.toLowerCase().includes(search.toLowerCase())) &&
    !trashIds.includes(d.id);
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
  useEffect(() => { window.__leonDocs = allDocs; }, [allDocs]);
  useEffect(() => {
    if (!stressPending.current || stressMeasured.current) return;
    stressMeasured.current = true;
    const ms = performance.now() - stressT0.current;
    window.__leonRenderMs = ms;
    setStressMs(ms);
  }, [blocks]);

  // Keyboard: "/" insert menu, ⌘K quick open, ⌘F find, ⌘T today's note,
  // Esc closes whatever is open (my app idea's shortcut surface).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inField = tag === "TEXTAREA" || tag === "INPUT";
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setQuickOpen(true); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") { e.preventDefault(); setFindOpen(true); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "t") { e.preventDefault(); openDailyNote(); return; }
      if (inField) return;
      if (e.key === "/") { e.preventDefault(); setSlash(true); }
      else if (e.key === "Escape") {
        setSlash(false); setEditing(null); setFindOpen(false); setQuickOpen(false);
        setSettingsOpen(false); setTemplatesOpen(false); setPublishOpen(false);
        setAssistantOpen(false); setPresent(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Deep links: #<docId> opens that document (idea share links do this).
  useEffect(() => {
    const apply = () => {
      const h = window.location.hash.replace(/^#/, "");
      if (!h) return;
      const i = allDocs.findIndex((d) => d.id === h);
      // No-op when that doc is already open: vault bumps re-run this effect and
      // re-opening would loop with the block-persist effect forever.
      if (i >= 0 && allDocs[i]?.id !== docIdRef.current) openDoc(i, true);
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDocs]);

  const openDoc = (i: number, fromHash = false) => {
    const d = allDocs[i];
    if (!d) return;
    setDocIdx(i);
    setBlocks(d.blocks.map((b) => ({ ...b })));
    setEditing(null);
    setSlash(false);
    setExportMd(null);
    setStressMs(null);
    stressPending.current = false;
    setCollectionSel(null);
    setStyleOverride(null);
    setTabOrder((t) => (t.includes(d.id) ? t : [...t, d.id].slice(-8)));
    setBackStack((s) => {
      const cur = allDocs[docIdx]?.id;
      return cur && cur !== d.id ? [...s, cur].slice(-20) : s;
    });
    if (!fromHash && typeof window !== "undefined") {
      window.history.replaceState(null, "", "#" + d.id);
    }
  };

  const openDocById = (docId: string | undefined) => {
    const i = allDocs.findIndex((d) => d.id === docId);
    if (i >= 0) openDoc(i);
  };

  /** Open by id after a vault mutation: the allDocs memo recomputes on the next
   *  render, so synchronous lookups would still see the stale array. */
  const [pendingOpenId, setPendingOpenId] = useState<string | null>(null);
  useEffect(() => {
    if (!pendingOpenId) return;
    const i = allDocs.findIndex((d) => d.id === pendingOpenId);
    if (i >= 0) {
      openDoc(i);
      setPendingOpenId(null);
    }
  }, [allDocs, pendingOpenId]);

  /** my app idea's Navigation ▸ Daily Note opens today's note; vault doc wins. */
  const openDailyNote = () => {
    const d = ensureDailyDoc();
    if (d) setPendingOpenId(d.id);
  };

  /** Calendar day pick: open (or create) that day's daily note. */
  const openDailyFor = (iso: string) => {
    const d = ensureDailyDoc(iso);
    if (d) setPendingOpenId(d.id);
  };

  const commitEdit = useCallback((i: number, md: string) => {
    setBlocks((bs) => {
      const prev = bs[i];
      if (prev && prev.type === "text" && prev.markdown !== md) {
        const key = docIdRef.current;
        setHistory((h) => ({
          ...h,
          [key]: [
            { at: Date.now(), label: `block ${i + 1}`, blocks: bs.map((b) => ({ ...b })) },
            ...(h[key] ?? []),
          ].slice(0, 10),
        }));
      }
      return bs.map((b, j) => (j === i && b.type === "text" ? { ...b, markdown: md } : b));
    });
    setEditing(null);
  }, []);
  const cancelEdit = useCallback(() => setEditing(null), []);

  /** Stable per-row handlers so memoised BlockViews skip unrelated renders. */
  const rowHandlers = useMemo(
    () => blocks.map((_, i) => ({ onCommit: (md: string) => commitEdit(i, md), onCancel: cancelEdit })),
    [blocks, commitEdit, cancelEdit],
  );

  const insertFresh = (t: BlockType) => {
    setBlocks((bs) => [...bs, freshBlock(t)]);
    setSlash(false);
  };

  const runStress = () => {
    stressT0.current = performance.now();
    stressPending.current = true;
    stressMeasured.current = false;
    setSlash(false);
    setEditing(null);
    setBlocks(stressBlocks(1000));
  };

  const doc = allDocs[docIdx] ?? DOCS[0]!;
  const styling = useMemo(
    () => ({ ...(doc.styling ?? {}), ...(styleOverride ?? {}) }),
    [doc.styling, styleOverride],
  );
  const themeId = typeof styling.__library === "string"
    ? styling.__library
    : typeof doc.styling?.themeId === "string" ? doc.styling.themeId : "default";

  // my app idea's Info panel shows a document's location; mirror that reverse lookup.
  const docLocation = doc.isDailyNote
    ? "Daily notes"
    : leon.folders.find((f) => (leon.folderDocs[f.id] ?? []).includes(doc.id))?.name
      ?? (DOCS.some((d) => d.id === doc.id) ? "Leon vault" : "Unsorted");

  // Backlinks: documents whose markdown links to this one with [[Title]].
  const backlinks = useMemo(() => {
    const needle = "[[" + doc.title + "]]";
    return allDocs
      .filter((d) => d.id !== doc.id && d.blocks.some((b) => b.type === "text" && (b as TextBlock).markdown.includes(needle)))
      .map((d) => ({ id: d.id, title: d.title }));
  }, [allDocs, doc]);

  const starredIds = useMemo(() => {
    const s = new Set([...leon.starred, ...localStars]);
    return [...s].filter((id) => allDocs.some((d) => d.id === id));
  }, [leon.starred, localStars, allDocs]);

  const dueLabels = useMemo(
    () => leon.reminders.filter((r) => r.due?.startsWith(TODAY)).map((r) => r.title ?? r.text ?? r.id),
    [leon.reminders],
  );
  const todaySnippet = useMemo(() => {
    const d = allDocs.find((x) => x.isDailyNote && x.title === TODAY);
    const b = d?.blocks.find((x) => x.type === "text");
    return b ? (b as TextBlock).markdown.replace(/[*`#]/g, "").slice(0, 60) : "";
  }, [allDocs]);

  const tabs = useMemo(
    () => tabOrder.map((id) => {
      const d = allDocs.find((x) => x.id === id);
      return { id, title: d?.title ?? id };
    }).filter((t) => Boolean(t.title)),
    [tabOrder, allDocs],
  );
  const closeTab = (id: string) => {
    setTabOrder((t) => t.filter((x) => x !== id));
    if (doc.id === id) {
      const rest = tabOrder.filter((x) => x !== id);
      const next = rest.at(-1);
      if (next) openDocById(next);
    }
  };

  const collection = collectionSel
    ? [...leon.collections, ...localCollections].find((c) => c.id === collectionSel)
    : undefined;

  const restoreHistory = (h: HistoryEntry) => {
    setBlocks(h.blocks.map((b) => ({ ...b })));
    setEditing(null);
  };

  const deleteDoc = () => {
    setTrashIds((t) => [...t, doc.id]);
    const next = allDocs.findIndex((d) => !trashIds.includes(d.id) && d.id !== doc.id);
    if (next >= 0) openDoc(next);
  };

  const replaceAll = (find: string, repl: string) => {
    if (!find) return;
    setBlocks((bs) => bs.map((b) => {
      if (b.type !== "text" && b.type !== "table" && b.type !== "code") return b;
      const md = String((b as TextBlock).markdown ?? "");
      return { ...b, markdown: md.split(find).join(repl) } as Block;
    }));
  };

  const formatBlock = (patch: Partial<TextBlock>) => {
    if (editing === null) return;
    setBlocks((bs) => bs.map((b, j) => (j === editing && b.type === "text" ? { ...b, ...patch } : b)));
  };

  const createFromTemplate = (title: string, markdown: string) => {
    const d: Doc = {
      id: "tpl-" + newId(), title, tags: ["template"],
      blocks: parseMarkdown(markdown),
    };
    DOCS.push(d);
    bumpVault();
    setPendingOpenId(d.id);
  };

  return (
    <div className={"app" + (infoOpen ? "" : " info-off") + (present ? " present" : "")}>
      <aside className="sidebar">
        <header>
          <h1>LEON</h1>
          <input
            className="search"
            data-testid="search-input"
            placeholder="Search documents…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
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

          <WidgetsRow
            todaySnippet={todaySnippet}
            dueLabels={dueLabels}
            starredCount={starredIds.length}
            onToday={openDailyNote}
            onStarred={() => setPanelTab("info")}
          />

          <CalendarMini
            days={(leon.daysDates ?? []) as string[]}
            dues={leon.reminders.filter((r) => r.due).map((r) => ({ day: (r.due ?? "").slice(0, 10), label: r.title ?? r.text ?? "" }))}
            onPickDay={openDailyFor}
          />

          {starredIds.length > 0 && (
            <div className="nav-group" data-testid="starred-group">
              <span className="nav-sep">Starred</span>
              {starredIds.map((id) => {
                const d = allDocs.find((x) => x.id === id);
                const i = allDocs.findIndex((x) => x.id === id);
                if (!d) return null;
                return (
                  <button
                    key={id}
                    data-testid={"starred-" + id}
                    className={i === docIdx ? "on" : ""}
                    onClick={() => openDoc(i)}
                  >
                    <span className="trunc">{d.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="nav-group" data-testid="collections-group">
            <span className="nav-sep">
              Collections
              <button
                className="nav-add"
                data-testid="collection-new"
                title="New collection from this document"
                onClick={() => setLocalCollections((cs) => [
                  ...cs,
                  { id: "local-col-" + (cs.length + 1), name: "Collection " + (cs.length + 1), documentIds: [doc.id] },
                ])}
              >
                ＋
              </button>
            </span>
            {[...leon.collections, ...localCollections].map((c) => (
                <button
                  key={c.id}
                  data-testid={"col-" + c.id}
                  className={collectionSel === c.id ? "on" : ""}
                  onClick={() => { setCollectionSel(c.id); setEditing(null); }}
                >
                  <span className="trunc">{c.name}</span>
                </button>
              ))}
            </div>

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
          <button data-testid="templates-btn" onClick={() => setTemplatesOpen(true)}>
            Templates
          </button>
          <button data-testid="settings-btn" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
          <button data-testid="stress-btn" onClick={runStress}>
            Load 1 000-block doc
          </button>
          <span data-testid="block-count">{blocks.length} blocks</span>
          {stressMs !== null && <span data-testid="render-ms">render {stressMs.toFixed(0)} ms</span>}
        </div>
      </aside>

      <div className="main">
        {tabs.length > 1 && (
          <TabStrip
            tabs={tabs}
            active={doc.id}
            onPick={(id) => openDocById(id)}
            onClose={closeTab}
          />
        )}
        <div className="doc-toolbar">
          <button
            className="round"
            data-testid="toolbar-back"
            title="Back to previous document"
            disabled={backStack.length === 0}
            onClick={() => {
              const prev = backStack.at(-1);
              if (prev === undefined) return;
              setBackStack((s) => s.slice(0, -1));
              openDocById(prev);
            }}
          >
            ◂
          </button>
          <button
            className="round"
            data-testid="add-block"
            title="New block"
            onClick={() => insertFresh("text")}
          >
            ＋
          </button>
          <span className="doc-actions">
            <span className="avatars" data-testid="avatars" title={leon.contributors.map((c) => c.name).join(", ")}>
              {(leon.contributors.length ? leon.contributors : [{ name: "Tim", role: "owner" }])
                .slice(0, 3)
                .map((c) => <span key={c.name} className="avatar">{c.name.slice(0, 1).toUpperCase()}</span>)}
            </span>
            <button
              className="round"
              data-testid="assistant-btn"
              title="Assistant"
              onClick={() => setAssistantOpen((v) => !v)}
            >
              ✦
            </button>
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
              onClick={() => setPublishOpen((v) => !v)}
            >
              Share
            </button>
          </span>
        </div>
        <div className="doc-meta">
          <strong>{doc.title}</strong>
          {doc.isDailyNote ? <span className="badge doing">daily note</span> : null}
          <button
            className="badge date"
            data-testid="date-badge"
            title="Open today's daily note"
            onClick={openDailyNote}
          >
            {TODAY}
          </button>
          {doc.tags.map((t) => <span key={t} className="tag">#{t}</span>)}
          {doc.modified ? <span className="muted">{doc.modified.toLocaleDateString()}</span> : null}
        </div>

        {findOpen && (
          <FindBar onClose={() => setFindOpen(false)} blocks={blocks} onReplaceAll={replaceAll} />
        )}

        {collection ? (
          <main id="editor" data-testid="editor" className="collection-main">
            <CollectionView
              name={collection.name}
              docIds={collection.documentIds ?? []}
              docs={allDocs}
              onOpenDoc={(id) => openDocById(id)}
              onRemove={() => setCollectionSel(null)}
            />
          </main>
        ) : (
          <main
            id="editor"
            data-testid="editor"
            className={(doc.styling ? "styled" : "") + (styling.pageWidthType === "full" ? " wide" : "")}
            style={{ ...leonStyle(styling, dark), ...leonSeparatorVars(styling) }}
          >
            <div className="col">
              {typeof styling.coverImage === "string" && styling.coverImage !== "" && (
                <img className="doc-cover" data-testid="doc-cover" src={styling.coverImage} alt="cover" />
              )}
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
                  onClick={b.type === "text" ? (e) => {
                    const link = (e.target as HTMLElement).closest<HTMLElement>("[data-wikilink]");
                    if (link) {
                      const t = link.dataset.wikilink ?? "";
                      const j = allDocs.findIndex((d) => d.title === t);
                      if (j >= 0) openDoc(j);
                      return;
                    }
                    setEditing(i);
                  } : undefined}
                >
                  <BlockView
                    block={b}
                    editing={editing === i}
                    onCommit={b.type === "text" ? rowHandlers[i]!.onCommit : undefined}
                    onCancel={rowHandlers[i]!.onCancel}
                  />
                </div>
              ))}
            </div>
          </main>
        )}

        {present && (
          <button className="present-exit" data-testid="present-exit" onClick={() => setPresent(false)}>
            Exit presentation (Esc)
          </button>
        )}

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

      {infoOpen && (
        <aside className="info" data-testid="info-panel">
          <div className="info-head">
            <div className="info-tabs" role="tablist">
              {([["insert", "Insert"], ["format", "Format"], ["style", "Style"], ["info", "Info"]] as const).map(([t, label]) => (
                <button
                  key={t}
                  role="tab"
                  className={"info-tab" + (panelTab === t ? " on" : "")}
                  data-testid={"panel-tab-" + t}
                  onClick={() => setPanelTab(t)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              className="info-collapse"
              data-testid="info-collapse"
              title="Hide info"
              onClick={() => setInfoOpen(false)}
            >
              ✕
            </button>
          </div>
          {panelTab === "insert" && <InsertTab onInsert={insertFresh} />}
          {panelTab === "format" && <FormatTab block={editing !== null ? blocks[editing] as TextBlock | undefined : undefined} onFormat={formatBlock} />}
          {panelTab === "style" && (
            <StyleTab
              styling={styling}
              themeId={themeId}
              patch={(p) => setStyleOverride((prev) => ({ ...(prev ?? {}), ...p }))}
            />
          )}
          {panelTab === "info" && (
            <InfoTab
              doc={doc}
              location={docLocation}
              backlinks={backlinks}
              comments={comments[doc.id] ?? []}
              history={history[doc.id] ?? []}
              starred={localStars.includes(doc.id) || leon.starred.includes(doc.id)}
              onAddComment={(text) => setComments((c) => ({
                ...c, [doc.id]: [...(c[doc.id] ?? []), { id: newId(), author: "Tim", text, at: Date.now() }],
              }))}
              onRestore={restoreHistory}
              onStar={() => setLocalStars((s) => (s.includes(doc.id) ? s.filter((x) => x !== doc.id) : [...s, doc.id]))}
              onDelete={deleteDoc}
              onPresent={() => setPresent(true)}
            />
          )}
          <div className="info-foot">
            <button
              className="info-btn"
              data-testid="info-export"
              onClick={() => setExportMd(serializeMarkdown(blocks))}
            >
              Export markdown
            </button>
          </div>
        </aside>
      )}

      <QuickOpen open={quickOpen} docs={allDocs.map((d) => ({ id: d.id, title: d.title }))} onOpen={(id) => openDocById(id)} onClose={() => setQuickOpen(false)} />
      <SettingsModal open={settingsOpen} darkMode={darkOverride} setDarkMode={setDarkOverride} onClose={() => setSettingsOpen(false)} />
      <TemplatesModal open={templatesOpen} onCreate={createFromTemplate} onClose={() => setTemplatesOpen(false)} />
      <PublishPopover open={publishOpen} docTitle={doc.title} onClose={() => setPublishOpen(false)} />
      <AssistantPanel open={assistantOpen} blocks={blocks} onClose={() => setAssistantOpen(false)} />
    </div>
  );
}