// App.tsx — LEON editor shell: vault doc picker, block canvas with
// click-to-edit text, "/" slash menu for inserting any block type (the 8
// LEON-exclusive types included), markdown export, and re-import.
//
// Journey hooks for scripts/verify.ts (playwright):
//   window.__leonBlocks   — live block list (snapshot comparisons)
//   window.__leonRenderMs — stress-render wall time (in-browser budget)

import { useEffect, useRef, useState } from "react";
import {
  ALL_TYPES, importPlainTextSearch, newId, parseMarkdown, REGISTRY, serializeMarkdown,
  type Block, type BlockType, type Doc,
} from "@leon/core";
import demoJson from "../../../packages/leon-core/tests/fixtures/vault/document_doc-demo-0001.json";
import dailyJson from "../../../packages/leon-core/tests/fixtures/vault/document_doc-daily-0002.json";
import plainJson from "../../../packages/leon-core/tests/fixtures/vault/document_doc-plain-0003.json";
import { BlockView } from "./BlockView.tsx";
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
    setBlocks(DOCS[i].blocks.map((b) => ({ ...b })));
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

  const doc = DOCS[docIdx];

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

      <main id="editor" data-testid="editor">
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