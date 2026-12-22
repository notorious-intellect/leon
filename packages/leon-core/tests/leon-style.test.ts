// Document-style feature: the real idea style vocabulary (theme backdrops as
// image refs, washi separators, system font pairs, page text colour).
// Sources: the reference app's DocumentTemplates pageStyleProps + vendored theme assets.
import { describe, expect, test } from "bun:test";
import { leonSeparatorImage, leonSeparatorVars, leonStyle } from "../../../apps/leon-web/src/leon-style.ts";

describe("idea document styles", () => {
  test("image backdrops resolve to background-image urls", () => {
    const s = leonStyle({ backdrop: 'image("/theme/backdrop/winter-light-backdrop.jpeg", "dFMtW")' }, false);
    expect(s.backgroundImage).toBe('url("/theme/backdrop/winter-light-backdrop.jpeg")');
    expect(s.backgroundSize).toBe("cover");
  });

  test("gradient backdrops still resolve (regression)", () => {
    const s = leonStyle({ backdrop: { gradientColors: { startColor: "#aabbcc #112233", endColor: "#ddeeff #445566" }, direction: "linear" } }, false);
    expect(s.backgroundImage).toBe("linear-gradient(#aabbcc, #ddeeff)");
  });

  test("gradient strings, solids and image objects resolve", () => {
    const g = leonStyle({ backdrop: "gradient(#e5e4dc #e5e4dc, #bec2c2 #bec2c2, top-to-bottom)" }, false);
    expect(g.backgroundImage).toBe("linear-gradient(to bottom, #e5e4dc, #bec2c2)");
    const solid = leonStyle({ backdrop: { type: "solid", solidColor: "#007558 #007558" } }, false);
    expect(solid.backgroundColor).toBe("#007558");
    const img = leonStyle({ backdrop: { type: "image", image: { imageUrl: "/theme/backdrop/stillness-backdrop.jpeg" } } }, false);
    expect(img.backgroundImage).toBe('url("/theme/backdrop/stillness-backdrop.jpeg")');
    expect(leonStyle({ backdrop: "none" }, false)).toEqual({});
  });

  test("washi separators expose their texture url", () => {
    const styling = { separatorStyle: 'washi(image, "/theme/washi/washi-kids-room.jpg", "L1Lh")' };
    expect(leonSeparatorImage(styling)).toBe("/theme/washi/washi-kids-room.jpg");
    expect((leonSeparatorVars(styling) as Record<string, string | undefined>)["--leon-sep-image"]).toBe('url("/theme/washi/washi-kids-room.jpg")');
    expect(leonSeparatorVars({})).toEqual({});
  });

  test("system font pairs map to real stacks", () => {
    expect(leonStyle({ fontFamily: "system-rounded" }, false).fontFamily).toContain("SF Pro Rounded");
    expect(leonStyle({ fontFamily: "system-serif" }, false).fontFamily).toContain("Georgia");
    expect(leonStyle({ fontFamily: "nonsense" }, false).fontFamily).toBeUndefined();
  });

  test("page text colour honours light/dark pairs", () => {
    expect(leonStyle({ color: "#1e4c41 #dbe8d5" }, false).color).toBe("#1e4c41");
    expect(leonStyle({ color: "#1e4c41 #dbe8d5" }, true).color).toBe("#dbe8d5");
  });
});