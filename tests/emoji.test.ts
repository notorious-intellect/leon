// emoji.test.ts — CMP-63 search ranking + dataset hygiene. The picker UI is
// pinned by the journey's "emoji picker inserts at the caret" step.
import { expect, test } from "bun:test";
import { EMOJI, searchEmoji } from "../apps/leon-web/src/emoji-data.ts";

test("emoji dataset: 100+ entries, unique \\w codes, non-empty chars", () => {
  expect(EMOJI.length).toBeGreaterThanOrEqual(100);
  const codes = new Set(EMOJI.map((e) => e.code));
  expect(codes.size).toBe(EMOJI.length); // no duplicate codes
  for (const e of EMOJI) {
    expect(e.code).toMatch(/^\w+$/);
    expect(e.char.length).toBeGreaterThan(0);
    expect(e.names.length).toBeGreaterThan(0);
  }
});

test("searchEmoji ranks prefix hits before substring/alias hits", () => {
  const hits = searchEmoji("sm", 10);
  expect(hits.length).toBeGreaterThan(0);
  const lastPref = hits.reduce((acc, h, i) => (h.code.startsWith("sm") ? i : acc), -1);
  const firstSub = hits.findIndex((h) => !h.code.startsWith("sm"));
  expect(firstSub === -1 || lastPref < firstSub).toBe(true);
  expect(hits[0]?.code).toBe("smile"); // dataset order decides ties
});

test("searchEmoji: empty queries return nothing; alias search works", () => {
  expect(searchEmoji("", 8)).toEqual([]);
  expect(searchEmoji("   ", 8)).toEqual([]);
  expect(searchEmoji("xyzq", 8)).toEqual([]); // no code or alias hit
  const alias = searchEmoji("joy", 8);
  expect(alias.some((e) => e.names.includes("joy"))).toBe(true);
});

test("searchEmoji caps at limit", () => {
  const hits = searchEmoji("e", 5); // "e" matches a lot
  expect(hits.length).toBeLessThanOrEqual(5);
});