// App.tsx — LEON editor shell: vault doc picker, block canvas with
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
import { leonStyle } from "./leon-style.ts";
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

// --- live idea space -------------------------------------------------------

interface LeonSnapshot {
  fetchedAt?: string;
  docs: { id: string; title: string; block: LeonBlockJson }[];
}

function leonDocsFrom(entries: LeonSnapshot["docs"]): Doc[] {
  return entries.map((e) => importLeonDoc(e.block));
}

/** Live space first (dev proxy), committed snapshot second, offline last. */
function useCraftDocs(): { docs: Doc[]; note: string } {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [note, setNote] = useState("leon · …");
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
        if (!alive) return;
        setDocs(leonDocsFrom(items.map((it, i) => ({ id: it.id, title: it.title, block: blocks[i]! }))));
        setNote("leon · live");
        return;
      } catch { /* no proxy (offline verify) → committed snapshot */ }
      try {
        const r = await fetch("/leon-live.json");
        if (!r.ok) throw new Error(String(r.status));
        const snap = (await r.json()) as LeonSnapshot;
        if (!alive) return;
        setDocs(leonDocsFrom(snap.docs));
        setNote("leon · snapshot " + (snap.fetchedAt?.slice(0, 10) ?? ""));
      } catch {
        if (alive) setNote("leon · offline");
      }
    })();
    return () => { alive = false; };
  }, []);
  return { docs, note };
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
  const leon = useCraftDocs();
  const dark = useDarkMode();
  const allDocs = useMemo(() => [...DOCS, ...leon.docs], [leon.docs]);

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

  return (
    <div className="app">
      <header>
        <h1>LEON</h1>
        <nav>
          {DOCS.map((d, i) => (
            <button
              key={d.id}
              data-testid={"doc-" + d.id}
              className={i === docIdx ? "on" : ""}
              onClick={() => openDoc(i)}
            >
              {d.title}
            </button>
          ))}
          {leon.docs.length > 0 && <span className="nav-sep">{leon.note}</span>}
          {leon.docs.map((d, ci) => {
            const i = DOCS.length + ci;
            return (
              <button
                key={d.id}
                data-testid={"doc-" + d.id}
                className={i === docIdx ? "on" : ""}
                onClick={() => openDoc(i)}
              >
                {d.title}
              </button>
            );
          })}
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
      </header>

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
        style={leonStyle(doc.styling, dark)}
      >
        {blocks.map((b, i) => (
          <div
            key={b.id}
            data-testid={"block-" + i}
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
  );
}