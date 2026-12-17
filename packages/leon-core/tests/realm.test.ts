import { expect, test } from "bun:test";
import { leonDocsFromTables, leonSpaceFromTables, mapRealmRows, rowToDoc } from "../src/realm.ts";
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

test("realm modified dates land on the doc", () => {
  const docs = leonDocsFromTables([
    { name: "BlockDataModel", rows: [{ id: "b0", type: "text", content: "T", style: "{}", blocks: [] }] },
    {
      name: "DocumentDataModel",
      rows: [{ id: "d1", rootBlockId: "b0", offSchemaProperties: "{}", modified: "2026-12-03T17:29:01.082Z" }],
    },
  ]);
  expect(docs[0]?.modified?.toISOString()).toBe("2026-12-03T17:29:01.082Z");
});

test("leonSpaceFromTables reads folders, contributors, starred and days", () => {
  const sp = leonSpaceFromTables([
    { name: "BlockDataModel", rows: [{ id: "b0", type: "text", content: "T", style: "{}", blocks: [] }] },
    { name: "DocumentDataModel", rows: [{ id: "d1", rootBlockId: "b0", offSchemaProperties: "{}" }] },
    {
      name: "FolderDataModel",
      rows: [{ id: "f1", name: "F", parentFolderId: null, documentIds: [], documents: ["d1"] }],
    },
    {
      name: "ContributorDataModel",
      rows: [{ _userId: "u1", _role: "owner", _userDetails: JSON.stringify({ firstName: "Tim", email: "t@x" }) }],
    },
    {
      name: "DocumentUserAttributesModel",
      rows: [
        { documentId: "d1", isStarred: true, lastViewed: null },
        { documentId: "d2", isStarred: false, lastViewed: null },
      ],
    },
    {
      name: "MetaObjectDataModel",
      rows: [
        { type: "day", rawObjectData: JSON.stringify({ dayIdentifier: "2026.12.17" }) },
        { type: "week", rawObjectData: "{}" },
      ],
    },
    { name: "SyncMetaData", rows: [{ weird: 1 }] },
  ]);
  expect(sp.folders[0]?.documentIds).toEqual(["d1"]);
  expect(sp.folderDocs.f1).toEqual(["d1"]);
  expect(sp.contributors[0]?.name).toBe("Tim");
  expect(sp.starred).toEqual(["d1"]);
  expect(sp.days).toEqual(["2026.12.17"]);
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