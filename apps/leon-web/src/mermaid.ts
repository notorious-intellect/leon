// mermaid.ts — a deterministic mermaid *subset* renderer (flowchart TD/LR).
// idea renders mermaid with the mermaid engine; leon draws the same graph
// class (nodes + arrows, optional node labels and edge labels) as plain SVG
// so offline builds and verifies stay dependency-free.
//
// Supported syntax (what idea templates and the demo vault use):
//   graph TD;            (or LR / TB)
//   A --> B
//   A[Launch plan] --> B[Ship it]
//   A -->|label| B

export interface MermaidNode { id: string; label: string; x: number; y: number }
export interface MermaidEdge { from: string; to: string; label?: string }
export interface MermaidLayout {
  dir: "TD" | "LR";
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  width: number;
  height: number;
}

export const NODE_W = 150; // node width
export const NODE_H = 44; // node height
const GAP = 60; // gap between nodes

export function mermaidLayout(src: string): MermaidLayout {
  const lines = src.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const dirM = /graph\s+(TD|LR|TB)/i.exec(lines[0] ?? "");
  const dir: "TD" | "LR" = dirM && dirM[1]!.toUpperCase() === "LR" ? "LR" : "TD";
  const body = lines.slice(dirM ? 1 : 0);

  const depthOf = new Map<string, number>();
  const labelOf = new Map<string, string>();
  const edges: MermaidEdge[] = [];

  const ref = (tok: string): { id: string; label: string } => {
    const m = /^([A-Za-z0-9_]+)\[(.+)\]$/.exec(tok.trim());
    return m ? { id: m[1]!, label: m[2]! } : { id: tok.trim(), label: tok.trim() };
  };

  for (const line of body) {
    const parts = line.split(/-->|->/);
    if (parts.length < 2) continue;
    let prev: { id: string; label: string } | null = null;
    for (const part of parts) {
      const lm = /^([^|]+)\|([^|]+)\|/.exec(part.trim());
      const r = ref(lm ? lm[1]! : part);
      if (!labelOf.has(r.id)) labelOf.set(r.id, r.label);
      if (prev) {
        if (!depthOf.has(r.id)) depthOf.set(r.id, (depthOf.get(prev.id) ?? 0) + 1);
        edges.push({ from: prev.id, to: r.id, label: lm?.[2] });
      } else if (!depthOf.has(r.id)) depthOf.set(r.id, 0);
      prev = r;
    }
  }

  const byDepth = new Map<number, string[]>();
  for (const [id, d] of depthOf) {
    const a = byDepth.get(d) ?? [];
    a.push(id);
    byDepth.set(d, a);
  }

  const nodes: MermaidNode[] = [];
  for (const [d, ids] of byDepth) {
    ids.forEach((id, k) => {
      const x = dir === "TD" ? k * (NODE_W + GAP) + 10 : d * (NODE_W + GAP) + 10;
      const y = dir === "TD" ? d * (NODE_H + GAP) + 10 : k * (NODE_H + GAP) + 10;
      nodes.push({ id, label: labelOf.get(id) ?? id, x, y });
    });
  }

  const widest = Math.max(1, ...[...byDepth.values()].map((a) => a.length));
  const levels = byDepth.size;
  const width = dir === "TD" ? widest * (NODE_W + GAP) + 20 : levels * (NODE_W + GAP) + 20;
  const height = dir === "TD" ? levels * (NODE_H + GAP) + 20 : widest * (NODE_H + GAP) + 20;
  return { dir, nodes, edges, width, height };
}