// leon-style.ts — interpret a idea page `styling` object as CSS (feature:
// idea's per-document fontFamily / backgroundColor pairs / backdrop gradients,
// e.g. GLBR's silent-night theme). Styling arrives verbatim from the idea REST
// wire (Doc.styling); this is the only place that interprets it.

import type { CSSProperties } from "react";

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
  "system-serif": 'Georgia, "Times New Roman", serif',
  serif: 'Georgia, "Times New Roman", serif',
  "system-rounded": 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif',
};

/** idea emits image refs as `image("url", "blurhash")` or `washi(image, "url", "hash")`. */
function imageRef(value: string): string | undefined {
  const m = /image[,(\s]*"([^"]+)"/.exec(value);
  return m?.[1];
}

/** idea backdrop wire forms: gradient strings ("gradient(a b, c d, dir)"),
 *  gradient JSON, image refs (`image("url", hash)`), {"type":"image"|...}
 *  objects, solids and "none". */
function backdropStyle(v: unknown, dark: boolean): CSSProperties {
  const s: CSSProperties = {};
  const img = (url: string): CSSProperties => ({
    backgroundImage: `url("${url}")`, backgroundSize: "cover",
  });
  const grad = (start: string | undefined, end: string | undefined, dir?: string): CSSProperties => {
    const a = start ? pickScheme(start, dark) : "";
    const b = end ? pickScheme(end, dark) : "";
    if (!a || !b) return {};
    // Ink follows the lightest stop: a light gradient under cream ink is
    // unreadable (detect: 1.2:1). Flip to ink when either stop is light.
    const light = !isDarkColor(a) || !isDarkColor(b);
    const cssDir = dir
      ? dir.startsWith("to-") ? dir.replace(/^to-/, "to ")
      : /^\w+-to-\w+$/.test(dir) ? dir.replace(/^(\w+)-to-(\w+)$/, "to $2")
      : ""
      : "";
    return { backgroundImage: `linear-gradient(${cssDir ? cssDir + ", " : ""}${a}, ${b})`, ...(light ? { color: "#2b2118", "--meta": "#55452f", "--accent": "#8a4d0c", "--lift": "#efe6d4", "--line": "#c9bfa8", "--ink": "#2b2118" } as CSSProperties : {}) };
  };
  if (typeof v === "string") {
    const t = v.trim();
    if (t === "none" || t === "") return s;
    const url = imageRef(t);
    if (url) return img(url);
    const gm = /gradient\(\s*([^,]+),\s*([^,]+),\s*([^)]+)\)/.exec(t);
    if (gm) return grad(gm[1], gm[2], gm[3]?.trim());
    if (t.startsWith("{")) {
      try { return backdropStyle(JSON.parse(t), dark); } catch { return s; }
    }
    return s;
  }
  if (v && typeof v === "object") {
    const o = v as { type?: string; gradientColors?: { startColor?: string; endColor?: string }; direction?: string; solidColor?: string; image?: { imageUrl?: string } | string };
    if (o.type === "image") {
      const url = typeof o.image === "string" ? o.image : o.image?.imageUrl;
      if (url) return img(url);
    }
    if (o.type === "solid" && o.solidColor) return { backgroundColor: pickScheme(o.solidColor, dark) };
    if (o.type === "none" || o.type === undefined && !o.gradientColors) return s;
    if (o.gradientColors) return grad(o.gradientColors.startColor, o.gradientColors.endColor, o.direction);
  }
  return s;
}

export function leonStyle(styling: Record<string, unknown> | undefined, dark: boolean): CSSProperties {
  if (!styling) return {};
  const s: CSSProperties = {};

  const bg = typeof styling.backgroundColor === "string" ? pickScheme(styling.backgroundColor, dark) : "";
  if (bg) {
    s.backgroundColor = bg;
    if (isDarkColor(bg)) s.color = "#e8e8e8";
  }
  // idea pageStyleProps "color": text colour as a light/dark pair.
  if (typeof styling.color === "string") {
    const fg = pickScheme(styling.color, dark);
    if (fg) s.color = fg;
  }

  if (typeof styling.fontFamily === "string") {
    const f = FONTS[styling.fontFamily];
    if (f) s.fontFamily = f;
  }

  Object.assign(s, backdropStyle(styling.backdrop, dark));

  return s;
}

/** Separator style (`washi(image, "url", "hash")`) → the washi texture URL. */
export function leonSeparatorImage(styling: Record<string, unknown> | undefined): string | undefined {
  if (!styling) return undefined;
  const raw = styling.separatorStyle ?? styling["separator-style"];
  return typeof raw === "string" ? imageRef(raw) : undefined;
}

/** CSS custom properties carrying the washi separator into the stylesheet. */
export function leonSeparatorVars(styling: Record<string, unknown> | undefined): CSSProperties {
  const url = leonSeparatorImage(styling);
  return url ? ({ "--leon-sep-image": `url("${url}")` } as CSSProperties) : {};
}