# Craft Docs — data model (reference findings)

Sources: app binary strings (Realm model class names), live `lsof` of the
running app (PID holds `LukiMain_*.realm` + `.realm.management/*`), and the
craft-cli schema investigation (2026-04-06, main space: 46,110 index rows,
1,245 docs, 1,203 pages, 43,662 blocks, ~35 blocks/doc avg).

> **TCC note:** our shell cannot read
> `~/Library/Containers/com.lukilabs.lukiapp/Data/**` (EPERM at every depth),
> so the 4.7 MB realm file here is documented via lsof + craft-cli's schema
> dump of an identical store. LEON's importer targets the *derived* JSON shapes
> (which are fully documented) plus REST block JSON.

## Realm (primary store)

Files: `LukiMain_{spaceId}_{deviceId}.realm` (or `…||{teamId}_…` for shared
spaces) + `.lock`, `.realm.management/` (access control, commits), `.realm.note`.
Binary (Realm format), not sqlite-queryable; contains the **full document
tree** with parent-child block relationships.

Model classes (from binary strings):

```
BlockDataModel            DocumentDataModel       FolderDataModel
ObjectLinkDataModel       CommentDataModel        ContributorDataModel
DocumentShareDataModel    DocumentUserAttributesModel
MetaObjectDataModel       SpaceConfigDataModel    UserConfigDataModel
UserMetaObjectDataModel   UserObjectLinkDataModel
```

`BlockDataModel` stores: block hierarchy, styling (indentation level, list
style, text style, color, decorations), object/database properties (relations,
collection schemas), task inbox data. Also: folders, shares, comments,
contributors, sync state.

## Search index (derived SQLite, FTS5)

One `SearchIndex_{spaceId}.sqlite` per space (+ `.version` file = `14`).

```sql
CREATE VIRTUAL TABLE "BlockSearch" USING fts5(
    id, content, type, entityType, customRank,
    isTodo, isTodoChecked, documentId,
    stamp UNINDEXED, exactMatchContent,
    tokenize='unicode61'
);
CREATE TABLE "SearchConfig" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL);
-- SearchConfig.lastStampCheckDate = unix ts of last index sync
```

- `id` — block UUID; for `entityType=document` rows it's the **title block**
  UUID (`documentId` is the document's own UUID).
- `content` — **plain text only** (markdown stripped); url blocks concatenate
  URL + page title + meta description; code blocks store code as-is.
- `type` counts (main space): text 41,922 · image 1,413 · url 731 ·
  object 695 (+611 as pages) · code 560 · video 99 · file 45 · objectList 22 ·
  whiteboard 12.
- `entityType`: block 43,662 · document 1,245 · page 1,203.
- `customRank` — 7-digit ranking: first digit 1=document, 2=page, 3=block;
  rest secondary ranking (e.g. `3968201` most common block rank). Approximate
  document order only — the index is **flat** (no parent id, no position).
- `isTodoChecked`: 0 unchecked · 1 checked · 2 **cancelled**.
- `exactMatchContent` — title with spaces removed (documents only).
- `stamp` — UUID content version, UNINDEXED.

## PlainTextSearch (derived JSON, one file per document)

`document_{documentId}.json`:

```json
{
  "blockCount": 8,
  "contentHash": "17C02ACC…",
  "documentId": "{uuid}",
  "isDailyNote": false,
  "lastViewed": 795611447.428167,
  "markdownContent": "# \n\n#hub #on/brain2 \n\n---\n\n# recurring tasks\n…",
  "modified": 795611491.249674,
  "plainTextContent": "…",
  "stamp": "{uuid}",
  "tagSearchContent": "…",
  "tags": ["hub", "on/brain2", "type/app"],
  "title": "toolset"
}
```

- `markdownContent` — **full markdown**: `#tags`, `**bold**`, `[links](url)`,
  `- [x]` checkboxes, tables, `---` separators. Nesting implicit via markdown
  indentation; no block IDs.
- Timestamps are **NSDate epoch** (2001-01-01 UTC): `795611491.249674` =
  2026-03-19 11:11:31 UTC. Convert: `date = 2001-01-01 + seconds`.
- 1,218 files for 1,245 indexed docs (27 deleted/pending); 114 daily notes.

## Other stores

`Tags/` (per-space tag stats), `TagRules/` (regex rules: hexcolor-v1,
number-v1), `CollaboratorsCache/`, `CraftAgentThreads/`, `DocumentTemplates/`,
`Localization/` (14 langs), `NotificationInbox/` (task deadlines + deeplinks),
`Reminders/` (block reminders), `QuickSearch/` (icon stats), `ThemePresets/`
(174 KB), `UserKeyValueStore/` (tag config, AI config, saved styles),
`Logs/`, `raycast-spaces-config.json`.

## Sync timing

Realm updates near-real-time; SQLite index lags/batches (craft-cli measured
index mtime hours behind realm mtime on one store; craft-cli's own derived
stores update within ~1 s of a write). Latency model: **READ local ~1 ms**
(SQLite FTS5 / JSON) vs **WRITE via REST ~500 ms+**, index sync ~1 s.

## Implications for LEON

1. Import path A: PlainTextSearch JSON → `markdownContent` → LEON markdown
   parser (fastest, no API needed).
2. Import path B: REST block JSON (`craft blocks get --json`) → typed block
   tree with IDs/styles (full fidelity).
3. Import path C: plain `.md` files. Import path D: LEON native JSON.
4. Realm itself stays opaque (binary + TCC); its *schema* is fully documented
   above, which is what LEON's block model mirrors.
