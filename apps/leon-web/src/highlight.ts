// highlight.ts — lazy shiki engine for code blocks (CMP-05).
//
// The engine (wasm inlined, ~100 ms cold) loads on the first code block that
// appears — never on boot — so the 250 ms render budget and the file:// start
// path never pay for syntax highlighting. Plain <pre> stays the honest render
// until the engine resolves, and forever for empty or unknown languages.
// Performance target: first highlighted block < 1.5 s cold; the measured value
// lands in window.__leonHighlightMs (journey step asserts the 5 s bound).

import { createHighlighterCore } from "shiki/core";
import { createOnigurumaEngine } from "shiki/engine/oniguruma";
import type { BundledLanguage, BundledTheme } from "shiki";

const THEME = "vitesse-dark";

// One grammar module per bundled language (shiki re-exports @shikijs/langs).
// Coverage mirrors the vault (python, css, swift, latex-for-math) plus the
// common document languages; anything else keeps the plain <pre> render.
const LANG_LOADERS = {
  bash: () => import("shiki/langs/bash.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  latex: () => import("shiki/langs/latex.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  mermaid: () => import("shiki/langs/mermaid.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  swift: () => import("shiki/langs/swift.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
} as const;
type LangName = keyof typeof LANG_LOADERS;

// Craft language names → shiki grammar ids. math_formula is Craft's LaTeX.
const ALIASES: Record<string, LangName> = {
  math: "latex",
  math_formula: "latex",
  mathjax: "latex",
  tex: "latex",
  js: "javascript",
  ts: "typescript",
  shell: "bash",
  sh: "bash",
  zsh: "bash",
  py: "python",
  rs: "rust",
  yml: "yaml",
  md: "markdown",
};

function isLang(name: string): name is LangName {
  return name in LANG_LOADERS;
}

type Highlighter = Awaited<ReturnType<typeof createHighlighterCore>>;

let enginePromise: Promise<Highlighter> | null = null;
let engineStartedAt = 0;
let firstPaintDone = false;
const cache = new Map<string, string>();

function engine(): Promise<Highlighter> {
  if (enginePromise === null) {
    engineStartedAt = performance.now();
    enginePromise = (async () => {
      // Awaited language modules are exactly what LanguageInput[] accepts —
      // no cast needed; the union of loaders normalises through Promise.all.
      const langs = await Promise.all(Object.values(LANG_LOADERS).map((load) => load()));
      return createHighlighterCore({
        themes: [import("shiki/themes/vitesse-dark.mjs")],
        langs,
        engine: createOnigurumaEngine(() => import("shiki/wasm")),
      });
    })();
  }
  return enginePromise;
}

/**
 * Highlight `code` written in `language`. Resolves to shiki's <pre> HTML, or
 * null when the block stays plain: empty code, unknown language, or an engine
 * failure — highlighting is enhancement, never a gate on the content.
 */
export async function highlightCode(code: string, language: string): Promise<string | null> {
  if (code.trim() === "") return null;
  const raw = language.toLowerCase().trim();
  const lang: LangName | undefined = isLang(raw) ? raw : ALIASES[raw];
  if (lang === undefined) return null; // unknown language → plain <pre>
  const key = lang + "\u0000" + code;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  try {
    const hl = await engine();
    const rendered = hl.codeToHtml(code, { lang: lang as BundledLanguage, theme: THEME as BundledTheme });
    if (cache.size >= 500) cache.clear(); // docs are small; the cap just bounds memory
    cache.set(key, rendered);
    if (!firstPaintDone) {
      firstPaintDone = true;
      (globalThis as { __leonHighlightMs?: number }).__leonHighlightMs = Math.round(
        performance.now() - engineStartedAt,
      );
    }
    return rendered;
  } catch {
    return null; // engine failure degrades to the plain render, never blocks input
  }
}