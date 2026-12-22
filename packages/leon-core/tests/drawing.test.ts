// drawing.test.ts — FEAT-54 ink: shape recognition, SVG export, and the
// drawing wire round-trip (good + broken payloads, AGENTS.md fixed point).

import { describe, expect, test } from "bun:test";
import {
  drawingSvgUrl, parseMarkdown, recognizeShape, serializeMarkdown,
  strokeToPath, toLeonBlocks, type DrawingBlock,
} from "../src/index.ts";

const rectPoints = (): number[][] => {
  const points: number[][] = [];
  const side = (x0: number, y0: number, x1: number, y1: number) => {
    for (let i = 0; i < 10; i++) {
      points.push([x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10]);
    }
  };
  side(0, 0, 100, 0);
  side(100, 0, 100, 60);
  side(100, 60, 0, 60);
  side(0, 60, 0, 0);
  return points;
};

describe("recognizeShape", () => {
  test("a straight stroke is a line", () => {
    const pts = [0, 40, 80, 120, 160].map((x) => [x, 0]);
    expect(recognizeShape(pts)).toBe("line");
  });

  test("a closed four-corner gesture is a rect", () => {
    expect(recognizeShape(rectPoints())).toBe("rect");
  });

  test("a closed smooth gesture is an ellipse", () => {
    const points: number[][] = [];
    for (let i = 0; i < 32; i++) {
      const a = (2 * Math.PI * i) / 32;
      points.push([100 + 60 * Math.cos(a), 60 + 40 * Math.sin(a)]);
    }
    expect(recognizeShape(points)).toBe("ellipse");
  });

  test("a squiggle stays freehand", () => {
    const points: number[][] = [];
    for (let i = 0; i < 40; i++) points.push([i * 6, 50 + 60 * Math.sin(i * 2.1)]);
    expect(recognizeShape(points)).toBeNull();
  });

  test("a tap or dot is never a shape", () => {
    expect(recognizeShape([[5, 5]])).toBeNull();
    expect(recognizeShape([[5, 5], [6, 5]])).toBeNull();
  });
});

describe("strokeToPath", () => {
  test("smooths through midpoints and ends at the last point", () => {
    const d = strokeToPath([[0, 0], [50, 50], [100, 0]]);
    expect(d.startsWith("M 0 0")).toBe(true);
    expect(d).toContain("Q 50 50");
    expect(d.endsWith("L 100 0")).toBe(true);
  });
});

const good: DrawingBlock = {
  id: "d1", type: "drawing",
  strokes: [{ points: [[0, 0], [100, 0], [100, 60], [0, 60], [0, 0]], shape: "rect", pen: true }],
};

describe("drawing wire round-trip", () => {
  test("a good payload survives parse(serialize(x)) === x", () => {
    const back = parseMarkdown(serializeMarkdown([good]));
    expect(back.length).toBe(1);
    const b = back[0] as DrawingBlock;
    expect(b.type).toBe("drawing");
    expect(b.strokes).toEqual(good.strokes);
    expect(b.broken).toBeUndefined();
  });

  test("a broken payload re-parses as broken", () => {
    const broken: DrawingBlock = { id: "d2", type: "drawing", strokes: [], broken: true };
    const md = serializeMarkdown([broken]);
    expect(md).toContain("::drawing:");
    const back = parseMarkdown(md);
    expect((back[0] as DrawingBlock).broken).toBe(true);
    expect((back[0] as DrawingBlock).strokes).toEqual([]);
  });
});

describe("idea export", () => {
  test("a drawing exports as the image wire shape", () => {
    const wire = toLeonBlocks([good]);
    expect(wire.length).toBe(1);
    expect(wire[0]!.type).toBe("image");
    const url = String(wire[0]!.url);
    expect(url.startsWith("data:image/svg+xml,")).toBe(true);
    expect(decodeURIComponent(url)).toContain("<svg");
  });

  test("drawingSvgUrl is a data URL", () => {
    expect(drawingSvgUrl(good.strokes).startsWith("data:image/svg+xml,")).toBe(true);
  });
});