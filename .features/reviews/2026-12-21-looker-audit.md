# Looker feature review — 2026-12-21 (v7)

Scope: `.features/` (156 entries, HEAD `965790d`) against live Craft.app 3.7.3,
`craft-architecture.md` + Metron's reference in `~/.hermes/cache/scratch/`
(`craft-decompiled/`, `craft-modules.md` 182 lines, `craft-swift-names.txt`),
`craft.do/llms-full.txt`, `support.craft.do/llms.txt` (190 help topics),
live leon (`apps/leon-web`), and the gate (`bun run features-catalog` → **PARITY-CATALOG-OK**).

## Rating method (scripts/looker-review.py, re-runnable)

- **docScore** (0–100): Craft-fidelity of the entry — depth of
  function/design/appearance/location, specificity (class/file/line/number
  tokens), sources, motion evidence length.
- **carryScore** (0–100): leon carry-over — `leon` citation, derived status,
  journey/verify coverage, 5/5 review verdicts.
- **rating** = mean. ≥90 = trustworthy; 80–89 = usable with caveats;
  <80 = do not build from it yet.

Result: **96/156 ≥90 · 112 ≥80 · 44 <80** (all 44 are `missing`/`partial`
entries — the rating is honest: a missing feature cannot carry over).

## What was fixed in v7

Enriched the v4 arch-wave placeholders whose `design`/`appearance` were
stubs (`FEAT-42 "None."`, `FEAT-52 "None."`, `CMP-59/60/61/62` one-liners,
`BEH-08` two words) from `craft-architecture.md`: **FEAT-40..59, CMP-55..66,
BEH-06..08**. Added `docScore`/`carryScore`/`rating` to every entry.

## Findings (ranked)

1. **The v4 arch wave was documentation theatre.** 25 entries arrived with
   real Craft names but `design`/`appearance` of 5–50 chars. A builder could
   not implement `FEAT-42` (conflict resolution) from "Resolver service."
   Fixed in v7; the *function* fields still need Craft-side evidence
   (decompile cites) for the same 25.
2. **Beauty is the weakest axis, not the strongest.** Motion census:
   feature 12 / gap 84 / absent 20 / n/a 40. `--ease: var(--ease)`
   (styles.css:42) still kills press-scale, chevron rotate and accordion
   collapse (verified live: `all 0s`). No matched-geometry, no spring
   language — Craft's spring (.35/.85) is named in entries but not in
   leon's CSS. The tracker documents this well; leon does not embody it.
3. **Zero-hit arch modules (not tracked):** `LukiWindowInterface`,
   `HashCash` (PoW), `Telegraph`, `CraftReact` (JS bridge), `GRDB` (FTS5),
   `Runestone`, `Sentry`, `ElkSwift`, `OrderedCollections`, `Defaults`,
   `CraftConfiguration`, `CraftAuthorisation`, `CraftFonts`,
   `BeautifulMermaid`, `Starscream`. Mint as FEAT/CMP or fold-and-justify —
   today they are silent.
4. **Zero-hit help topics (residual):** Quick Entry, Share Sheet, Move to
   Craft, iPhone Duo, version history, offline mode, importers
   (Notion/Evernote/Quip/Google Docs/Obsidian/Bear/Apple Notes), Comments
   & Notifications, Keyboard Shortcuts. The 18-topic accounting closed
   only the help *index* sweep; the *feature* sweep is thinner.
5. **Graphics are grey boxes.** `graphics/*.svg` (22) + `map.html` WF
   wireframes are single-tone rectangles with labels — they encode layout,
   not Craft's warm paper, type scale, or hierarchy. `screens/` (13) and
   `sweep/` (69) carry the real beauty evidence; wireframes should cite
   them, not replace them. `map.html` has no required-missing *filter* —
   you must click 156 items to find the 18-debt.
6. **Whiteboard cluster = the whole debt.** 8 of 18 required-missing are
   SCR-23/CMP-51/53/54/BEH-05/FEAT-37/38 + SCR-21. One wave, not eight.
7. **Metron's history is not in this profile's session DB** — `session_search`
   (lia) returned 0; raw reference lives in `~/.hermes/cache/scratch/`. A committed
   `docs/spec/architecture.md` exists — but it is a *summary*, not the
   `craft-architecture.md` itself; link or pin the full file so the feature
   entries cite a stable, versioned source.

## Per-item ratings (all 156)

| Code | Name | Status | Doc | Carry | Rating |
|---|---|---|---|---|---|
| SCR-01 | Main app window: sidebar + canvas + inspector | done | 91 | 100 | **96** |
| SCR-14 | Left navigation: daily note, starred, collections, folders, docs, tasks, reminders, tags | done | 87 | 100 | **94** |
| SCR-06 | Document reading/editing canvas | done | 87 | 100 | **94** |
| SCR-05 | Doc header: title over rule, meta row (author, dates), toolbar | done | 87 | 100 | **94** |
| SCR-08 | Right inspector: Page Info / Actions, properties, location | done | 91 | 100 | **96** |
| SCR-20 | Doc toolbar: back chevron, +, Share, Assistant | partial | 91 | 96 | **94** |
| SCR-17 | Document tab strip (macOS tab management) | partial | 91 | 96 | **94** |
| SCR-10 | Quick Open palette (cmd-shift-o) | partial | 91 | 96 | **94** |
| SCR-13 | Settings window (space + general tabs: Templates, Published Content, Stats, On-device Folders, Tags, Space Settings, Appearance & Sound, Language & Spelling, Advanced) | partial | 96 | 88 | **92** |
| SCR-18 | Tasks across docs: rows with status, source-doc link | partial | 91 | 88 | **90** |
| SCR-11 | Reminders list in nav | partial | 91 | 88 | **90** |
| SCR-04 | Daily note document (auto-created per day) | partial | 91 | 96 | **94** |
| SCR-21 | Whiteboard infinite canvas block | partial | 91 | 68 | **80** |
| SCR-03 | Collections: table/gallery/kanban views | partial | 91 | 96 | **94** |
| SCR-02 | Calendar view in sidebar (daily notes, tasks, synced events) | partial | 91 | 88 | **90** |
| SCR-12 | Find & replace inside a document | partial | 82 | 92 | **87** |
| SCR-07 | Export panel (markdown/pdf/word) | partial | 91 | 92 | **92** |
| SCR-15 | Slash menu for block insertion | done | 91 | 100 | **96** |
| SCR-19 | Templates gallery | partial | 91 | 88 | **90** |
| SCR-09 | Share & publish (web, custom domain, password) | partial | 87 | 96 | **92** |
| CMP-22 | Nav section header + collapsible group | done | 82 | 100 | **91** |
| CMP-13 | Document row: title, chevron, selected state | partial | 87 | 92 | **90** |
| CMP-16 | Folder row with expand chevron | done | 82 | 100 | **91** |
| CMP-36 | Task row: checkbox, title, status badge, source doc | done | 91 | 100 | **96** |
| CMP-24 | Reminder row with time | done | 84 | 100 | **92** |
| CMP-35 | Tag chip + tag filter group | done | 91 | 100 | **96** |
| CMP-25 | Starred document row | done | 87 | 100 | **94** |
| CMP-06 | Collection row in nav | partial | 87 | 96 | **92** |
| CMP-03 | Block row wrapper (drag handle target, testid) | partial | 87 | 96 | **92** |
| CMP-02 | Hover grip affordance on block rows | done | 78 | 100 | **89** |
| CMP-37 | Text block with inline formatting | done | 87 | 100 | **94** |
| CMP-05 | Code block with syntax styling | partial | 91 | 96 | **94** |
| CMP-04 | Callout block (colored, dark-aware) | done | 87 | 100 | **94** |
| CMP-21 | Math block (LaTeX) | done | 91 | 100 | **96** |
| CMP-23 | Progress block | done | 82 | 100 | **91** |
| CMP-26 | Status badge (doing/done/blocked) | done | 82 | 100 | **91** |
| CMP-38 | Table of contents block | done | 82 | 100 | **91** |
| CMP-01 | Accordion / toggle block | done | 91 | 100 | **96** |
| CMP-12 | Diff block | done | 78 | 100 | **89** |
| CMP-11 | Mermaid diagram block | done | 91 | 100 | **96** |
| CMP-34 | Table block | done | 91 | 100 | **96** |
| CMP-14 | Embed block as rich link preview | done | 91 | 100 | **96** |
| CMP-39 | Tweet card via fxtwitter (avatar, name, text) | done | 87 | 100 | **94** |
| CMP-40 | Whiteboard SVG canvas (notes, shapes, connectors) | partial | 87 | 68 | **78** |
| CMP-17 | Image block | done | 91 | 100 | **96** |
| CMP-15 | File attachment block | done | 87 | 100 | **94** |
| CMP-10 | Date badge linking to daily notes | done | 82 | 100 | **91** |
| CMP-08 | Cover image for documents | done | 91 | 100 | **96** |
| CMP-33 | Craft styling interpreter (colors, fonts, washi, backdrops) | done | 91 | 100 | **96** |
| CMP-20 | App logo / brand mark | partial | 78 | 88 | **83** |
| CMP-07 | Centred 700px reading column | done | 82 | 100 | **91** |
| CMP-09 | Dark mode palette (prefers-color-scheme) | done | 91 | 100 | **96** |
| CMP-19 | Inspector collapse/restore toggle | done | 74 | 100 | **87** |
| CMP-18 | Indentation levels / guides | done | 87 | 100 | **94** |
| FEAT-22 | Offline source of truth (realm / vault files) | done | 82 | 100 | **91** |
| FEAT-11 | Craft REST + MCP sync into leon space | done | 87 | 100 | **94** |
| FEAT-12 | Daily note auto-created for today | done | 87 | 100 | **94** |
| FEAT-29 | Filter docs by tag in nav | done | 82 | 100 | **91** |
| FEAT-28 | Starred documents nav group | done | 74 | 100 | **87** |
| FEAT-09 | Collections hydrated from space (best-effort) | done | 91 | 100 | **96** |
| FEAT-21 | Markdown serialize/parse round-trip fidelity | done | 87 | 100 | **94** |
| FEAT-14 | Drag & drop block reorder | done | 78 | 100 | **89** |
| FEAT-17 | Native open/save/export via Tauri shell | done | 87 | 100 | **94** |
| FEAT-16 | Export document to markdown | done | 87 | 100 | **94** |
| FEAT-27 | Slash menu inserts block types | done | 87 | 100 | **94** |
| FEAT-15 | Block edits commit on blur | done | 78 | 100 | **89** |
| FEAT-33 | Unknown block types render raw payload | done | 82 | 100 | **91** |
| FEAT-06 | Block count chip matches live blocks | done | 78 | 100 | **89** |
| FEAT-23 | 1 000-block render under 250 ms | done | 87 | 100 | **94** |
| FEAT-34 | Markdown vault import (obsidian-style) | done | 87 | 100 | **94** |
| FEAT-20 | Craft MCP/REST consumed as data source | done | 87 | 100 | **94** |
| FEAT-31 | Task views: Inbox / Today / Upcoming / All | done | 87 | 100 | **94** |
| FEAT-30 | Task dates, deadlines, repeats | done | 82 | 100 | **91** |
| FEAT-19 | Keyboard shortcuts reference | done | 87 | 100 | **94** |
| FEAT-35 | Version history & restore | done | 82 | 100 | **91** |
| FEAT-10 | Comments & mentions | done | 82 | 100 | **91** |
| FEAT-08 | Real-time collaboration & shared spaces | partial | 87 | 96 | **92** |
| FEAT-24 | One-click web publishing | done | 87 | 100 | **94** |
| FEAT-04 | AI assistant (write/summarize/translate) | done | 87 | 100 | **94** |
| FEAT-05 | Bidirectional links & backlinks | done | 86 | 100 | **93** |
| FEAT-13 | Deeplinks into documents/blocks | done | 87 | 100 | **94** |
| FEAT-32 | Templates | done | 87 | 100 | **94** |
| FEAT-07 | Calendar sync (Apple/Google/Outlook) | done | 87 | 100 | **94** |
| FEAT-25 | Quick search across content | partial | 87 | 96 | **92** |
| FEAT-36 | Home-screen widgets (mobile) | done | 87 | 100 | **94** |
| FEAT-26 | Shortcuts / URL schemes / web clipper | done | 87 | 100 | **94** |
| FEAT-18 | Dedicated importers (Notion, Evernote, …) | done | 87 | 100 | **94** |
| CMP-27 | Document style — backdrop (image / gradient / solid / none) | done | 87 | 100 | **94** |
| CMP-32 | Document style — washi separator textures | done | 82 | 100 | **91** |
| CMP-29 | Document style — system font pairs (system / rounded / serif / mono) | done | 82 | 100 | **91** |
| CMP-31 | Document style — page text colour (light/dark pair) | done | 82 | 100 | **91** |
| FEAT-02 | Document style — page width type (narrow vs full-bleed column) | done | 87 | 100 | **94** |
| CMP-28 | Document style — card assets (card-document colour + previews) | done | 87 | 100 | **94** |
| FEAT-01 | Document style — cover image + blurhash | done | 91 | 100 | **96** |
| FEAT-03 | Document style — theme id (style identity) | done | 91 | 100 | **96** |
| CMP-41 | Theme graphics set — 78 real Craft assets from res.craft.do (backdrops, washi, cards, covers) | done | 82 | 100 | **91** |
| SCR-16 | Right panel Style tab (cover preview, COLOR, COVER, SEPARATOR STYLE, FONT, ADVANCED/Wide Page) | done | 91 | 100 | **96** |
| CMP-30 | Style library — All Styles / Tailored Style cards (e.g. Infinity Void) | done | 87 | 100 | **94** |
| BEH-03 | Edit state: the caret-holding block wears a wash (Craft paints it pale periwinkle; LEON answers with a rationed amber signal) | done | 78 | 100 | **89** |
| BEH-01 | Reorder feedback: the dragged block dims and the drop edge gets a 2px accent insertion line (edge-aware top/bottom drop) | done | 82 | 100 | **91** |
| BEH-02 | Floating edit bar: text style / B / I / list style while a text block is focused; Page|Card switch for subpages (Craft parks the same actions at the pane bottom) | done | 87 | 100 | **94** |
| BEH-04 | Page↔card conversion reachable in the UI — model (textStyle), serializer (::page-card:) and .page.card CSS existed; the control was missing | done | 91 | 100 | **96** |
| SCR-22 | Drive cards: per-document accent rim, row-stack elevation, title+excerpt+word-count preview, click=select / double-click=open (Craft rims cards with the document colour and renders thumbnails) | partial | 96 | 92 | **94** |
| CMP-45 | Sidebar outline section: heading/task/subpage navigation that jumps the editor and carries the focused block (Craft parks the same list in the sidebar under a four-tab switcher) | done | 91 | 100 | **96** |
| CMP-42 | Collection header search: filters members by title across table/gallery/kanban with a no-match state (Craft's Drive header carries a search control; sort and more menus await observation) | done | 78 | 100 | **89** |
| CMP-46 | Document sidebar view switcher: Craft's four-icon row (Table of Contents / Tasks / Attachments / Find) swaps the sidebar body; LEON covers the same ground with persistent sections instead — OutlineNav (TOC feature), vault-wide sec-tasks, FindBar (⌘F), sec-attachments (AttachmentsNav: media + links index with Craft's MEDIA/LINKS grouping) | partial | 91 | 88 | **90** |
| CMP-44 | Craft's right-panel Insert tab: searchable block palette with a drag hint, grouped SUGGESTED (Page, Card, Task List, Table, Whiteboard, Image, File, Page Break) / RICH BLOCKS (Table, Smart Link, Whiteboard, Code Block, Formula, Mermaid) / COLLECTIONS (Table, Gallery, Kanban) / NESTED CONTENT; LEON covers insertion with the slash menu — same ground, different chrome | done | 91 | 100 | **96** |
| CMP-47 | Craft's workspace menu (the document header's more/⋯ control, the one Craft NSMenu the AX tree exposed): Show Daily Notes / Import ▸ (Markdown, Textbundle, Notion, Evernote, Google Docs, Readwise) / Export As ▸ (Markdown, Textbundle, PDF) / Export Daily Notes ▸ (All, Select Dates…) / Stats; LEON covers the same ground with persistent chrome — daily-note section, import area, export panel, count/render stat chips, calendar | partial | 87 | 88 | **88** |
| CMP-43 | Craft's right-panel Format tab: TITLES / CONTENT / GROUPS + an inline icon grid + DECORATIONS + COLOR swatches + FONT; LEON rebuilds the same sections over the focused block | done | 91 | 100 | **96** |
| CMP-48 | Collection block (in document) | done | 100 | 100 | **100** |
| CMP-49 | macOS app menu bar (File / Edit / Format / View / Navigation / Window / Help) | partial | 96 | 68 | **82** |
| CMP-50 | Floating block toolbar (block-level pill: per-block-type action icons + ⋯ menu) | missing | 91 | 64 | **78** |
| CMP-51 | Whiteboard editing toolbar (hand / selection / rectangle / diamond / ellipse / arrow / line / draw / text / image / eraser + More tools) | missing | 91 | 40 | **66** |
| BEH-05 | Whiteboard arrange & group (layer order, grouping, duplicate/copy/cut, live collaboration) | missing | 91 | 40 | **66** |
| FEAT-37 | Legacy whiteboard migration (Update Needed → Create new version) | missing | 91 | 64 | **78** |
| CMP-52 | Notification centre (header bell with mute slash) | missing | 87 | 40 | **64** |
| SCR-23 | Whiteboard editor window (LeonWhiteboard) | missing | 96 | 40 | **68** |
| CMP-53 | Whiteboard properties panels (shape style panel + ⌥/ inspector) | missing | 96 | 40 | **68** |
| CMP-54 | Whiteboard canvas menu (hamburger popover) | missing | 91 | 40 | **66** |
| FEAT-38 | Whiteboard generation (Mermaid → Excalidraw, flowchart ⌘↑↓) | missing | 96 | 40 | **68** |
| FEAT-39 | First-run onboarding (Getting Started doc, templates gallery, themed empty states) | missing | 96 | 64 | **80** |
| FEAT-40 | State restoration (windows & tabs) | missing | 73 | 64 | **68** |
| FEAT-41 | Delta sync transactions | partial | 82 | 68 | **75** |
| FEAT-42 | Block conflict resolution | partial | 78 | 68 | **73** |
| FEAT-43 | Subscriptions & credit limits | missing | 73 | 64 | **68** |
| FEAT-44 | Document permissions | partial | 73 | 68 | **70** |
| FEAT-45 | Upload task scheduler | partial | 78 | 68 | **73** |
| FEAT-46 | Spell check | partial | 73 | 68 | **70** |
| FEAT-47 | Table formula engine | partial | 73 | 68 | **70** |
| FEAT-48 | Multi-provider model stack | missing | 78 | 64 | **71** |
| FEAT-49 | Agent tool registry | missing | 78 | 64 | **71** |
| FEAT-50 | Agent thread management | missing | 78 | 64 | **71** |
| FEAT-51 | Saved prompts & recent searches | missing | 60 | 64 | **62** |
| FEAT-52 | Share-page analytics | partial | 69 | 68 | **68** |
| FEAT-53 | AI cover generation | partial | 69 | 68 | **68** |
| FEAT-54 | Drawings & shape recognition (ink) | missing | 78 | 64 | **71** |
| FEAT-55 | Audio media (LeonAudio) | missing | 73 | 64 | **68** |
| FEAT-56 | Trash & recovering deleted content | partial | 87 | 68 | **78** |
| FEAT-57 | Share extension & email templates | missing | 73 | 64 | **68** |
| FEAT-58 | Image Playground (AI images) | missing | 49 | 64 | **56** |
| FEAT-59 | Connections & API-key management | missing | 73 | 64 | **68** |
| CMP-55 | Drop placeholder (animated insert position) | partial | 78 | 72 | **75** |
| CMP-56 | Multi-block decoration (focus/selection) | partial | 74 | 72 | **73** |
| CMP-57 | Line / separator block | done | 69 | 100 | **84** |
| CMP-58 | Chat message item views | partial | 74 | 72 | **73** |
| CMP-59 | Shimmering status view | missing | 65 | 64 | **64** |
| CMP-60 | Chat side panels (slash/saved/context) | partial | 65 | 72 | **68** |
| CMP-61 | Sliding bottom sheets | partial | 54 | 72 | **63** |
| CMP-62 | Selection magnifier (liquid glass) | missing | 49 | 64 | **56** |
| CMP-63 | Emoji picker (CraftEmoji) | missing | 73 | 64 | **68** |
| CMP-64 | Google Maps embed | missing | 54 | 64 | **59** |
| CMP-65 | Bottom navigator (iOS tab bar) | missing | 69 | 64 | **66** |
| CMP-66 | Subscript & superscript inline styles | missing | 73 | 64 | **68** |
| BEH-06 | Navigation transitions | partial | 69 | 72 | **70** |
| BEH-07 | Gesture input (touch/press/long-press) | partial | 74 | 48 | **61** |
| BEH-08 | Rectangle (marquee) selection | missing | 60 | 64 | **62** |