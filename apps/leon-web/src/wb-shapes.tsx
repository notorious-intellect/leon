// Shared whiteboard shape language — the editor canvas and the block preview
// render every element through this one body, so a drawn element looks
// identical in both places (feature-parity: one surface, one vocabulary).
import type { ReactNode } from "react";
import { type WbElement } from "@leon/core";

/** Flat [x,y,…] → SVG points string. */
export const ptsToStr = (pts: number[]) => {
  let s = "";
  for (let i = 0; i + 1 < pts.length; i += 2) s += (s ? " " : "") + pts[i] + "," + pts[i + 1];
  return s;
};

export const diamondPts = (b: { x: number; y: number; w: number; h: number }) =>
  `${b.x + b.w / 2},${b.y} ${b.x + b.w},${b.y + b.h / 2} ${b.x + b.w / 2},${b.y + b.h} ${b.x},${b.y + b.h / 2}`;

/** Per-kind SVG body — one shape language for editor and preview. */
export function elBody(e: WbElement): ReactNode {
  // CMP-53 — the properties panel writes the optional style fields; each is
  // undefined until set, so untouched elements render exactly as before.
  const style = {
    fill: e.fill,
    stroke: e.stroke,
    strokeWidth: e.strokeWidth,
    strokeDasharray: e.strokeStyle === "dashed" ? "10 6" : e.strokeStyle === "dotted" ? "2 5" : undefined,
    strokeLinecap: e.strokeStyle === "dotted" ? ("round" as const) : undefined,
    strokeLinejoin: e.edges === "round" ? ("round" as const) : e.edges === "sharp" ? ("miter" as const) : undefined,
  };
  if (e.kind === "draw") {
    return (
      <polyline
        className="wb-stroke"
        points={ptsToStr(e.points ?? [])}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={style}
      />
    );
  }
  if (e.kind === "text") {
    return (
      <text className="wb-text-el" x={e.x + 8} y={e.y + 24} style={style}>
        {e.text ?? ""}
      </text>
    );
  }
  if (e.kind === "image") {
    return <image href={e.src} x={e.x} y={e.y} width={e.w} height={e.h} preserveAspectRatio="xMidYMid meet" />;
  }
  if (e.kind === "frame") {
    return (
      <>
        <rect className="wb-frame" x={e.x} y={e.y} width={e.w} height={e.h} rx={6} />
        {e.text ? <text className="wb-frame-label" x={e.x + 2} y={e.y - 8}>{e.text}</text> : null}
      </>
    );
  }
  if (e.kind === "shape") {
    if (e.shape === "diamond") return <polygon className="wb-shape-el" points={diamondPts(e)} style={style} />;
    if (e.shape === "ellipse") {
      return <ellipse className="wb-shape-el" cx={e.x + e.w / 2} cy={e.y + e.h / 2} rx={e.w / 2} ry={e.h / 2} style={style} />;
    }
    // CMP-53 edges: sharp squares the corners, round softens them; absent
    // keeps leon's 4px default.
    const rx = e.edges === "round" ? 10 : e.edges === "sharp" ? 0 : 4;
    return <rect className="wb-shape-el" x={e.x} y={e.y} width={e.w} height={e.h} rx={rx} style={style} />;
  }
  return (
    <>
      <rect className="wb-note-el" x={e.x} y={e.y} width={e.w} height={e.h} rx={e.edges === "round" ? 12 : e.edges === "sharp" ? 2 : 8} style={style} />
      {e.text ? <text x={e.x + 12} y={e.y + 26}>{e.text}</text> : null}
    </>
  );
}