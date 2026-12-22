import { describe, expect, test } from "bun:test";
import {
  classifyShare,
  parseSharePayload,
  shareMarkdown,
  SHARE_KIND_GLYPH,
} from "../apps/leon-web/src/shareSheet.ts";

describe("FEAT-64 share sheet receipt", () => {
  test("classifies links, photos, files and text", () => {
    expect(classifyShare("https://craft.do/guide")).toBe("link");
    expect(classifyShare("http://example.com/a.png")).toBe("photo");
    expect(classifyShare("https://x.com/photo.jpg?w=2")).toBe("photo");
    expect(classifyShare("file:///Users/tim/report.pdf")).toBe("file");
    expect(classifyShare("notes.md")).toBe("file");
    expect(classifyShare("just some text")).toBe("text");
  });

  test("empty and whitespace-only payloads parse to null", () => {
    expect(parseSharePayload("")).toBeNull();
    expect(parseSharePayload("   ")).toBeNull();
  });

  test("a payload becomes a typed inbox item", () => {
    const it = parseSharePayload("https://craft.do", "s1");
    expect(it).not.toBeNull();
    expect(it!.id).toBe("s1");
    expect(it!.kind).toBe("link");
    expect(it!.value).toBe("https://craft.do");
    expect(typeof it!.receivedAt).toBe("number");
  });

  test("generated ids are unique", () => {
    const a = parseSharePayload("alpha");
    const b = parseSharePayload("beta");
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a!.id).not.toBe(b!.id);
  });

  test("photos insert as markdown images, everything else as raw text", () => {
    expect(shareMarkdown({ id: "x", kind: "photo", value: "https://x.com/a.png", receivedAt: 0 })).toBe("![](https://x.com/a.png)");
    expect(shareMarkdown({ id: "x", kind: "link", value: "https://x.com", receivedAt: 0 })).toBe("https://x.com");
    expect(shareMarkdown({ id: "x", kind: "text", value: "hi", receivedAt: 0 })).toBe("hi");
  });

  test("every kind has a glyph", () => {
    for (const k of ["text", "link", "photo", "file"] as const) {
      expect(SHARE_KIND_GLYPH[k].length).toBeGreaterThan(0);
    }
  });
});