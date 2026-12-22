// maps.test.ts — CMP-64 embed recognition. The iframe UI is pinned by the
// journey's "maps embed renders an interactive iframe" step.
import { describe, expect, test } from "bun:test";
import { mapsEmbedSrc } from "../apps/leon-web/src/maps.ts";

describe("mapsEmbedSrc", () => {
  test("q parameter becomes the keyless embed src", () => {
    const src = mapsEmbedSrc("https://maps.google.com/maps?q=Sydney+Opera+House&output=embed");
    expect(src).toBe("https://maps.google.com/maps?q=Sydney%20Opera%20House&z=15&output=embed");
  });

  test("www.google.com/maps with q is recognised too", () => {
    const src = mapsEmbedSrc("https://www.google.com/maps?q=Paris&hl=en");
    expect(src).toBe("https://maps.google.com/maps?q=Paris&z=15&output=embed");
  });

  test("query parameter alias", () => {
    expect(mapsEmbedSrc("https://maps.google.com/maps?query=Rome")).toBe(
      "https://maps.google.com/maps?q=Rome&z=15&output=embed",
    );
  });

  test("share/place URLs iframe themselves", () => {
    expect(mapsEmbedSrc("https://maps.app.goo.gl/abc123")).toBe("https://maps.app.goo.gl/abc123");
    expect(mapsEmbedSrc("https://goo.gl/maps/xyz")).toBe("https://goo.gl/maps/xyz");
  });

  test("non-map URLs and junk return null", () => {
    expect(mapsEmbedSrc("https://example.com")).toBeNull();
    expect(mapsEmbedSrc("https://x.com/jack/status/20")).toBeNull();
    expect(mapsEmbedSrc("")).toBeNull();
    expect(mapsEmbedSrc("not a url")).toBeNull();
  });
});