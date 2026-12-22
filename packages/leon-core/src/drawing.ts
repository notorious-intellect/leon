// drawing.ts — ink shape recognition + SVG serialization (FEAT-54).
//
// recognizeShape snaps a raw pointer stroke to a simple primitive when the
// gesture is unambiguous (line / rect / ellipse); anything else stays
// freehand. strokeToPath smooths raw points into an SVG path — shared by the
// block renderer and the drawing editor. drawingSvg/drawingSvgUrl feed the
// idea export: the image wire shape is LEON's drawing fallback.

import type { DrawingStroke } from "./types.ts";

export type RecognizedShape = "line" | "rect" | "ellipse";

/** Total path length of a stroke. */
export function pathLength(points: number[][]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as number[];
    const b = points[i] as number[];
    len += Math.hypot((b[0] ?? 0) - (a[0] ?? 0), (b[1] ?? 0) - (a[1] ?? 0));
  }
  return len;
}

/** Count sharp direction changes (> 70°), windowed so dense sampling can't
 *  inflate the count; a cooldown merges neighbours of the same corner. */
function cornerCount(points: number[][]): number {
  const n = points.length;
  const w = Math.max(2, Math.floor(n / 8));
  let corners = 0;
  let cooldown = 0;
  for (let i = w; i < n - w; i++) {
    if (cooldown > 0) { cooldown -= 1; continue; }
    const a = points[i - w] as number[];
    const b = points[i] as number[];
    const c = points[i + w] as number[];
    const v1x = (b[0] ?? 0) - (a[0] ?? 0);
    const v1y = (b[1] ?? 0) - (a[1] ?? 0);
    const v2x = (c[0] ?? 0) - (b[0] ?? 0);
    const v2y = (c[1] ?? 0) - (b[1] ?? 0);
    const n1 = Math.hypot(v1x, v1y);
    const n2 = Math.hypot(v2x, v2y);
    if (n1 < 1 || n2 < 1) continue;
    const dot = (v1x * v2x + v1y * v2y) / (n1 * n2);
    if (dot < Math.cos((70 * Math.PI) / 180)) { corners += 1; cooldown = w; }
  }
  return corners;
}

/** std/mean of radii from the centroid — ~0 for a circle. */
function roundness(points: number[][]): number {
  const n = points.length;
  let cx = 0;
  let cy = 0;
  for (const p of points) { cx += p[0] ?? 0; cy += p[1] ?? 0; }
  cx /= n;
  cy /= n;
  const radii = points.map((p) => Math.hypot((p[0] ?? 0) - cx, (p[1] ?? 0) - cy));
  const mean = radii.reduce((s, r) => s + r, 0) / n;
  if (mean <= 0) return 1;
  const variance = radii.reduce((s, r) => s + (r - mean) ** 2, 0) / n;
  return Math.sqrt(variance) / mean;
}

/** Recognize a simple shape from raw stroke points, or null (freehand).
 *  Open + straight → line. Closed + smooth radii → ellipse. Closed + hugging
 *  the bounding box with a few sharp corners → rect. Anything else stays
 *  freehand (null). */
export function recognizeShape(points: number[][]): RecognizedShape | null {
  if (points.length < 3) return null;
  const len = pathLength(points);
  if (len < 20) return null; // a tap or dot — never a shape
  const first = points[0] as number[];
  const last = points[points.length - 1] as number[];
  const chord = Math.hypot((last[0] ?? 0) - (first[0] ?? 0), (last[1] ?? 0) - (first[1] ?? 0));
  if (chord / len > 0.85) return "line"; // open + straight
  if (chord < 0.35 * len) {
    // closed gesture: smooth radii say ellipse; a rect hugs its bounding box
    // with a few sharp corners; anything else stays freehand.
    if (roundness(points) < 0.15) return "ellipse";
    const xs = points.map((p) => p[0] ?? 0);
    const ys = points.map((p) => p[1] ?? 0);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const w = maxX - minX;
    const h = maxY - minY;
    // "hugs its bounding box": most points sit on the bbox boundary
    const eps = Math.max(4, 0.06 * Math.min(w, h));
    let hug = 0;
    for (const p of points) {
      const x = p[0] ?? 0;
      const y = p[1] ?? 0;
      if (x <= minX + eps || x >= maxX - eps || y <= minY + eps || y >= maxY - eps) hug += 1;
    }
    const corners = cornerCount(points);
    if (w > 0 && h > 0 && hug / points.length >= 0.8 && corners >= 3 && corners <= 6) return "rect";
  }
  return null;
}

/** Smooth raw points into an SVG path (quadratic midpoint smoothing). */
export function strokeToPath(points: number[][]): string {
  const n = points.length;
  if (n === 0) return "";
  const p0 = points[0] as number[];
  if (n === 1) return `M ${p0[0] ?? 0} ${p0[1] ?? 0} l 0.1 0.1`; // dot
  let d = `M ${p0[0] ?? 0} ${p0[1] ?? 0}`;
  for (let i = 1; i < n - 1; i++) {
    const c = points[i] as number[];
    const nx = points[i + 1] as number[];
    const mx = ((c[0] ?? 0) + (nx[0] ?? 0)) / 2;
    const my = ((c[1] ?? 0) + (nx[1] ?? 0)) / 2;
    d += ` Q ${c[0] ?? 0} ${c[1] ?? 0} ${mx} ${my}`;
  }
  const last = points[n - 1] as number[];
  d += ` L ${last[0] ?? 0} ${last[1] ?? 0}`;
  return d;
}

/** viewBox covering every stroke, padded. Empty strokes → a default canvas. */
export function drawingViewBox(strokes: DrawingStroke[], pad = 16): string {
  const pts = strokes.flatMap((s) => s.points);
  if (pts.length === 0) return "0 0 800 400";
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    const x = p[0] ?? 0;
    const y = p[1] ?? 0;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`;
}

/** Serialize strokes to a standalone SVG document (idea export / thumbnail). */
export function drawingSvg(strokes: DrawingStroke[]): string {
  const body = strokes
    .map((s) => {
      const sw = s.pen === true ? 5 : 3;
      const pts = s.points;
      if (pts.length < 2) return "";
      if (s.shape === "rect") {
        const xs = pts.map((p) => p[0] ?? 0);
        const ys = pts.map((p) => p[1] ?? 0);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        return `<rect x="${x}" y="${y}" width="${Math.max(...xs) - x}" height="${Math.max(...ys) - y}" rx="8" fill="none" stroke="#1c1c1e" stroke-width="${sw}"/>`;
      }
      if (s.shape === "ellipse") {
        let cx = 0;
        let cy = 0;
        for (const p of pts) { cx += p[0] ?? 0; cy += p[1] ?? 0; }
        cx /= pts.length;
        cy /= pts.length;
        const r = pts.reduce((acc, p) => acc + Math.hypot((p[0] ?? 0) - cx, (p[1] ?? 0) - cy), 0) / pts.length;
        return `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r}" fill="none" stroke="#1c1c1e" stroke-width="${sw}"/>`;
      }
      if (s.shape === "line") {
        const a = pts[0] as number[];
        const b = pts[pts.length - 1] as number[];
        return `<line x1="${a[0] ?? 0}" y1="${a[1] ?? 0}" x2="${b[0] ?? 0}" y2="${b[1] ?? 0}" stroke="#1c1c1e" stroke-width="${sw}" stroke-linecap="round"/>`;
      }
      return `<path d="${strokeToPath(pts)}" fill="none" stroke="#1c1c1e" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .filter(Boolean)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${drawingViewBox(strokes)}">${body}</svg>`;
}

/** The drawing as a data: URL — the idea export's image src. */
export function drawingSvgUrl(strokes: DrawingStroke[]): string {
  return "data:image/svg+xml," + encodeURIComponent(drawingSvg(strokes));
}
