// gen.ts — deterministic stress document for the in-browser render budget
// (docs/success-criteria.md §1, capability 5: render 1 000 blocks < 250 ms).

import { newId, type Block, type BlockType } from "@leon/core";

let seed = 7;
const rnd = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)] as T;

const WORDS = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "leaf", "node", "leon", "block", "doc", "ink"];
const sentence = (): string =>
  Array.from({ length: 3 + Math.floor(rnd() * 7) }, () => pick(WORDS)).join(" ");

// Text-heavy mix of the flat (non-container) types; page/accordion children
// are exercised by the fixture vault instead.
const TYPES: BlockType[] = [
  "text", "line", "code", "table", "math", "richUrl", "image", "file", "video",
  "diagram", "diff", "embed", "toc", "status", "progress",
];

function makeBlock(i: number): Block {
  const t = pick(TYPES);
  const id = newId();
  const indent = rnd() < 0.15 ? { indentationLevel: 1 + Math.floor(rnd() * 5) } : {};
  switch (t) {
    case "text": return { id, type: "text", markdown: sentence(), ...indent };
    case "line": return { id, type: "line", lineStyle: pick(["regular", "strong", "light"] as const), ...indent };
    case "code": return { id, type: "code", language: pick(["ts", "py", "rs"] as const), rawCode: sentence(), ...indent };
    case "table": return { id, type: "table", markdown: "| a | b |\n| --- | --- |\n| 1 | 2 |", ...indent };
    case "math": return { id, type: "math", latex: pick(["x^2", "\\int f", "a+b"] as const), ...indent };
    case "richUrl": return { id, type: "richUrl", url: "/theme/backdrop/winter-light-backdrop.jpeg", title: sentence(), ...indent };
    case "image": return { id, type: "image", url: "/theme/backdrop/winter-light-backdrop.jpeg", altText: sentence(), ...indent };
    case "file": return { id, type: "file", fileName: "f" + i + ".pdf", ...indent };
    case "video": return { id, type: "video", url: "https://x.example/v" + i + ".mp4", ...indent };
    case "diagram": return { id, type: "diagram", mermaid: "graph TD;\n  A --> B", ...indent };
    case "diff": return { id, type: "diff", code: "+ a\n- b\n  c", language: "diff", ...indent };
    case "embed": return { id, type: "embed", url: "https://x.example/e" + i, title: sentence(), ...indent };
    case "toc": return { id, type: "toc", ...indent };
    case "status": return { id, type: "status", status: pick(["todo", "doing", "done", "blocked"] as const), label: sentence(), ...indent };
    case "progress": return { id, type: "progress", value: Math.floor(rnd() * 101), ...indent };
    default: return { id, type: "text", markdown: sentence(), ...indent };
  }
}

/** n top-level blocks, deterministic for a given n (seed reset per call). */
export function stressBlocks(n: number): Block[] {
  seed = 7;
  return Array.from({ length: n }, (_, i) => makeBlock(i));
}