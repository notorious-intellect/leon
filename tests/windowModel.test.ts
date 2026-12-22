// windowModel.test.ts — FEAT-60 window title derivation. The title bar UI
// is pinned by the journey's "window chrome follows the document and
// navigates" step.
import { describe, expect, test } from "bun:test";
import { deriveWindowTitle, WINDOW_TITLE_FALLBACK } from "../apps/leon-web/src/windowModel.ts";

describe("deriveWindowTitle", () => {
  test("a document title becomes the window title", () => {
    expect(deriveWindowTitle("How to use Craft")).toBe("How to use Craft — LEON");
  });

  test("blank, empty and missing titles fall back to the app title", () => {
    expect(deriveWindowTitle("")).toBe(WINDOW_TITLE_FALLBACK);
    expect(deriveWindowTitle("   ")).toBe(WINDOW_TITLE_FALLBACK);
    expect(deriveWindowTitle(null)).toBe(WINDOW_TITLE_FALLBACK);
    expect(deriveWindowTitle(undefined)).toBe(WINDOW_TITLE_FALLBACK);
  });

  test("surrounding whitespace is trimmed, not kept", () => {
    expect(deriveWindowTitle("  Daily note  ")).toBe("Daily note — LEON");
  });

  test("unicode titles survive verbatim", () => {
    expect(deriveWindowTitle("笔记 📝")).toBe("笔记 📝 — LEON");
  });
});