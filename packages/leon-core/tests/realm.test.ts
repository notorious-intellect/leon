import { expect, test } from "bun:test";
import { leonDocsFromTables, mapRealmRows, rowToDoc } from "../src/realm.ts";
import type { TextBlock } from "../src/types.ts";

test("idea realm tables map docs through their root block", () => {
  const docs = leonDocsFromTables([
    {
      name: "BlockDataModel",
      rows: [
        { id: "b0", type: "text", content: "My Doc", style: "{}", blocks: ["b1"] },
        { id: "b1", type: "text", content: "- item", style: '{"indentationLevel":1}', blocks: [] },
        { id: "b2", type: "text", content: "orphan", style: "{}", blocks: [] },
      ],
    },
    {
      name: "DocumentDataModel",
      rows: [{ id: "d1", rootBlockId: "b0", offSchemaProperties: "{}" }],
    },
    { name: "Settings", rows: [{ key: "x" }] },
  ]);
  expect(docs.length).toBe(1);
  expect(docs[0]?.title).toBe("My Doc");
  expect(docs[0]?.blocks.length).toBe(1);
  expect(docs[0]?.blocks[0] as TextBlock).toMatchObject({ type: "text", markdown: "- item", indentationLevel: 1 });
});

test("daily-note titles are flagged", () => {
  const docs = leonDocsFromTables([
    { name: "BlockDataModel", rows: [{ id: "b0", type: "text", content: "2026-12-17", style: "{}", blocks: [] }] },
    { name: "DocumentDataModel", rows: [{ id: "d1", rootBlockId: "b0", offSchemaProperties: "{}" }] },
  ]);
  expect(docs[0]?.isDailyNote).toBe(true);
});

test("realm rows map only document-like tables", () => {
  const docs = mapRealmRows([
    { name: "Document", rows: [{ id: "a", title: "Notes", markdown: "# Hi" }, { id: "b", title: "" }] },
    { name: "Settings", rows: [{ key: "x" }] },
  ]);
  expect(docs.length).toBe(1);
  expect(docs[0]?.title).toBe("Notes");
  expect(docs[0]?.blocks[0] as TextBlock).toMatchObject({ type: "text", markdown: "# Hi" });
});

test("titleless rows are dropped, bodies fall back to a heading", () => {
  const d = rowToDoc({ title: "Untitled day", tags: ["daily"], isDailyNote: 1 });
  expect(d?.title).toBe("Untitled day");
  expect(d?.tags).toEqual(["daily"]);
  expect(d?.isDailyNote).toBe(true);
  expect((d?.blocks[0] as TextBlock).markdown).toBe("# Untitled day");
  expect(rowToDoc({ title: "" })).toBeNull();
});

test("alternate column names are honoured", () => {
  const d = rowToDoc({ ZTITLE: "Leon Handbook", ZCONTENT: "body text" });
  expect(d?.title).toBe("Leon Handbook");
  expect((d?.blocks[0] as TextBlock).markdown).toBe("body text");
});