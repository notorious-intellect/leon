# Craft Docs — block/component type inventory (reference findings)

Three views of "what a block is", reconciled:

1. **Authoring/API view** (craft-writing skill + REST docs) — what you insert.
2. **Search-index view** (FTS5 `type` column) — what's stored/indexed.
3. **craft-cli view** (`src/lib/types.ts` `Block` interface) — the union in code.

## 1. Authoring view (the typed-block JSON schema)

| Block | JSON (`craft blocks insert`) |
|---|---|
| Heading | `{"type":"text","textStyle":"h2","markdown":"…"}` (h1–h4) |
| Bullet / numbered | `{"type":"text","listStyle":"bullet","markdown":"…"}` (`numbered`) |
| Task | `{"type":"text","listStyle":"task","markdown":"…"}` |
| Toggle | `{"type":"text","listStyle":"toggle","markdown":"…"}` |
| Page / card | `{"type":"page","textStyle":"page","markdown":"Title","content":[…]}` (`card`) |
| Callout / quote | `{"type":"text","decorations":["callout"],"markdown":"…"}` (`quote`) |
| Caption | `{"type":"text","textStyle":"caption","markdown":"…"}` |
| Divider | `{"type":"line","lineStyle":"regular"}` (pageBreak, strong, light, extraLight) |
| Link card | `{"type":"richUrl","url":"https://…"}` |
| Code | `{"type":"code","language":"javascript","rawCode":"…"}` |
| Diagram | `{"type":"code","language":"mermaid","rawCode":"flowchart LR; A --> B"}` |
| Table | `{"type":"table","markdown":"\| a \| b \|\n\| --- \| --- \|\n\| 1 \| 2 \|…"}` |

Optional on text blocks: `indentationLevel` **0–5**, `color` `#RRGGBB`,
`font` ∈ `system | serif | mono | rounded`.

Structural rules (from craft-writing skill — these are load-bearing):

- **Toggle children are siblings with higher `indentationLevel`, not nested
  `content`.** (Flat list + indent, Craft/Realm semantics.)
- **Consecutive blocks with `decorations:["callout"]` render as ONE panel.**
- Only `page` blocks nest real `content`.

Inline syntax inside `markdown`:

```
[Title](block://ID)                          link to block
craftdocs://open?spaceId=SPACE&blockId=ID    app deeplink
[27 Sep 2026](date://2026-09-27)             date chip
<highlight color="green">shipped</highlight> highlight
```

Verification command (craft-cli): `craft blocks get PAGE --json --source api`
— check `listStyle`, `indentationLevel`, `textStyle`, real link ids.

Authoring do-nots: no bold-fake-headings; don't squash points into one block;
no notes inside code blocks; no task blocks for tips; no literal `- ` / `1. ` /
`/` markers when `listStyle` is set.

## 2. Search-index view (FTS5 `type` column, main space counts)

`text` 41,922 · `image` 1,413 · `url` 731 · `object` 695+611 · `code` 560 ·
`video` 99 · `file` 45 · `objectList` 22 · `whiteboard` 12.
`entityType`: block / document (title) / page (subpage).

Mapping to view 1: `url` ≈ `richUrl`; subpages are `type:text|object|objectList`
with `entityType=page`; collections/database rows are `object` (+ `objectList`
for views). Image/video/file blocks carry `altText|mimeType|fileName|fileSize|
size|width|aspectRatio` (craft-cli types).

## 3. craft-cli `Block` interface (hand-written from craft-do-openapi.json)

```ts
interface Block {
  id: string; type: string;           // "page" | "text" | "image" | "collection" | "whiteboard" | …
  textStyle?: string; markdown?: string; listStyle?: string;
  indentationLevel?: number; url?: string; altText?: string;
  mimeType?: string; fileName?: string; fileSize?: number; size?: string;
  width?: number; aspectRatio?: number; font?: string;
  styling?: PageStyling;              // coverImage, pageWidth, fontFamily,
                                      // textColor/Background, backdrop, themeId,
                                      // separatorStyle ("line"|"doodle"|"washi(…)"), themeColor
  separatorStyle?: SeparatorStyle;
  content?: Block[]; metadata?: BlockMetadata;  // createdAt/By, lastModifiedAt/By,
}                                   // comments, clickableLink (deeplink)
```

Note: permissive types where the API is inconsistent (optional fields over
strict enums) — LEON mirrors this with an `unknownBlock` degrade path.

## 4. LEON-exclusive component types (the "add more component types" goal)

| Type | What it is | Why |
|---|---|---|
| `math` | LaTeX block (`$$…$$`) | first-class, not a code fence |
| `diagram` | mermaid rendered natively | promotes Craft's `code+language:mermaid` hack |
| `toc` | auto table of contents from headings | navigation |
| `status` | badge/label (todo, doing, done, …) | lightweight project mgmt |
| `progress` | percentage bar | lightweight tracking |
| `accordion` | **true nested children** (unlike Craft's flat-indent toggle) | the one structural improvement |
| `diff` | code diff block | dev docs |
| `embed` | iframe URL preview (richUrl upgrade) | links → live content |

Compatibility contract: every LEON block serializes to Craft block JSON with
the documented keys (`type`, `textStyle`, `listStyle`, `decorations`,
`indentationLevel`, `markdown`, `rawCode`, `language`, `url`, `lineStyle`) so
the REST API and craft-cli accept LEON output; LEON-exclusive types export to
the closest Craft shape (e.g. `diagram` → `code`+`mermaid`, `accordion` →
`toggle` + indented siblings, `math` → `code`+`latex`… documented in
`craft-compat.test.ts`).
