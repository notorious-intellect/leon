// leon-style.ts — interpret a idea page `styling` object as CSS (feature:
// my app idea's per-document fontFamily / backgroundColor pairs / backdrop gradients,
// e.g. GLBR's silent-night theme). Styling arrives verbatim from the idea REST
// wire (Doc.styling); this is the only place that interprets it.

import type { CSSProperties } from "react";

interface BackdropJson {
  type?: string;
  gradientColors?: { startColor?: string; endColor?: string };
  direction?: string;
}

/** idea emits colors as "light dark" pairs (space-separated hex). */
function pickScheme(pair: string, dark: boolean): string {
  const parts = pair.trim().split(/\s+/);
  return (dark ? parts[1] : parts[0]) ?? parts[0] ?? "";
}

function isDarkColor(hex: string): boolean {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  const g = m?.[1];
  if (g === undefined) return false;
  const n = parseInt(g, 16);
  const r = (n >> 16) & 255, gr = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * gr + 0.114 * b < 128;
}

const FONTS: Record<string, string> = {
  system: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  "system-mono": 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, monospace',
  serif: 'Georgia, "Times New Roman", serif',
  rounded: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif',
};

export function leonStyle(styling: Record<string, unknown> | undefined, dark: boolean): CSSProperties {
  if (!styling) return {};
  const s: CSSProperties = {};

  const bg = typeof styling.backgroundColor === "string" ? pickScheme(styling.backgroundColor, dark) : "";
  if (bg) {
    s.backgroundColor = bg;
    if (isDarkColor(bg)) s.color = "#e8e8e8";
  }

  if (typeof styling.fontFamily === "string") {
    const f = FONTS[styling.fontFamily];
    if (f) s.fontFamily = f;
  }

  // backdrop is either an object or a JSON string (both seen on the wire).
  let bd: BackdropJson | undefined;
  if (typeof styling.backdrop === "string") {
    try { bd = JSON.parse(styling.backdrop) as BackdropJson; } catch { bd = undefined; }
  } else if (typeof styling.backdrop === "object" && styling.backdrop !== null) {
    bd = styling.backdrop as BackdropJson;
  }
  if (bd) {
    const start = bd.gradientColors?.startColor ? pickScheme(bd.gradientColors.startColor, dark) : "";
    const end = bd.gradientColors?.endColor ? pickScheme(bd.gradientColors.endColor, dark) : "";
    if (start && end) {
      const kind = bd.direction === "linear" ? "linear-gradient" : "radial-gradient";
      s.backgroundImage = `${kind}(${start}, ${end})`;
    }
  }

  return s;
}