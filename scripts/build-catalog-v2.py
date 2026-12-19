#!/usr/bin/env python3
"""Migrate .features/catalog.json to v2: stable kind-prefix codes + per-item entries.

v2 schema per entry:
  code        stable id  (SCR-01, CMP-14, FEAT-05, BEH-03, BTN-09, GPH-01)
  id          slug (legacy v1 id or new slug) — human name
  name        one-line title
  kind        screen | component | feature | behavior | button | graphic
  value       feature priority 1-5
  status      done | partial | missing
  function    what it does in Craft
  design      structure / anatomy
  appearance  how it looks in Craft (captured)
  connections [codes] of related entries
  location    where it lives in the Craft app
  screen      parent SCR code (non-screen entries)
  capture     .features/sweep/*.png evidencing it (optional)
  sources/leon/journey/verify  (v1 coverage fields, preserved)

Run: python3 scripts/build-catalog-v2.py   (idempotent: rebuilds from v1 + data)
"""
import json, re, sys


def slugify(n: str) -> str:
    s = n.lower()
    for ch in ("…", ":", "(", ")", "'", ">", "/", "·"):
        s = s.replace(ch, " ")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CAT = ROOT / ".feature" / "catalog.json"

PREFIX = {"screen": "SCR", "component": "CMP", "feature": "FEAT",
          "behavior": "BEH", "button": "BTN", "graphic": "GPH"}

v1 = json.load(open(CAT))
v1_entries = v1["entries"]

# ---------------------------------------------------------------- codes
counters: dict[str, int] = {}
def take_code(kind: str) -> str:
    p = PREFIX[kind]
    counters[p] = counters.get(p, 0) + 1
    return f"{p}-{counters[p]:02d}"

out: list[dict] = []
id2code: dict[str, str] = {}
name2code: dict[str, str] = {}

for e in v1_entries:
    kind = e["kind"]
    if kind not in PREFIX:
        sys.exit(f"unknown legacy kind {kind!r} on {e['id']}")
    code = take_code(kind)
    e2 = {
        "code": code,
        "id": e["id"],
        "name": e["name"],
        "kind": kind,
        "value": e["value"],
        "status": e["status"],
        "function": "", "design": "", "appearance": "",
        "connections": [],
        "location": "",
        "screen": None,
        "capture": None,
        "sources": e.get("sources", []),
        "leon": e.get("leon", ""),
        "journey": e.get("journey", []),
        "verify": e.get("verify", []),
    }
    out.append(e2)
    id2code[e["id"]] = code
    name2code[e["name"].lower()] = code

def add(n: str, k: str, f: str, d: str, a: str, l: str, *,
        c: str = "", s: str = "", v: int = 3, st: str = "missing",
        cap: str = "", leo: str = "", j: str = "", ve: str = "",
        src: str = "app sweep 2026-12-18") -> dict:
    e = {
        "code": take_code(k),        "id": slugify(n),
        "name": n, "kind": k, "value": v, "status": st,
        "function": f, "design": d, "appearance": a,
        "connections": [], "location": l, "screen": None, "capture": cap or None,
        "sources": [src], "leon": leo,
        "journey": [x for x in j.split("|") if x],
        "verify": [x for x in ve.split("|") if x],
        "_c": c, "_s": s,
    }
    out.append(e)
    id2code[e["id"]] = e["code"]
    name2code[n.lower()] = e["code"]
    return e

# ---------------------------------------------------------------- legacy entries
# id: (function, design, appearance, location, connections_csv, screen/parent)
L = {
"S-app-shell": ("The Craft window itself: navigation sidebar, document canvas and right inspector panel in one chrome.",
  "Three-region grid: left sidebar (space tree) | center canvas (tabs + doc) | right panel (Insert/Format/Style/Info). Unified toolbar strip across the top.",
  "Dark or light theme per settings; grainy gradient backdrop behind doc cards on Mac; traffic lights top-left; 1191x768 default capture size.",
  "Whole app window", "S-sidebar-nav,S-doc-view,S-info-panel,S-tab-strip", ""),
"S-sidebar-nav": ("Space tree navigation: folders, docs, pages; grouping and switching spaces.",
  "Vertical tree of folder rows and doc rows with indent guides, disclosure carets, star badges; space switcher header on top.",
  "Rows 24-28px; italic serif for doc titles in tree; selected row tinted; collapse carets on hover.",
  "Left edge of app shell", "S-app-shell,C-nav-group,C-doc-row,C-folder-row,BEH-sidebar-switcher", "SCR-01"),
"S-doc-view": ("The document canvas: renders a doc's block tree for reading and editing.",
  "Scrollable page column centered on backdrop; block rows with grip handles; heading + body typography; covers/images inline.",
  "Dark page card (theme-driven) on gradient backdrop; empty new docs show title over dark card.",
  "Center of app shell", "S-doc-header,C-block-row,C-text-block,C-cover-image,F-md-roundtrip", "SCR-01"),
"S-doc-header": ("Per-document header: back navigation, add-block affordance, share control.",
  "Circular ghost buttons above the page: back-arrow (left), + (left), Share (right).",
  "44px circular translucent buttons; Share is a labeled pill.",
  "Top of doc canvas", "S-doc-view,BTN-back-arrow,BTN-add-block,BTN-share", "SCR-01"),
"S-info-panel": ("Right inspector: Insert/Format/Style/Info tabs over the selected doc.",
  "Tabbed right panel ~25% width; Info tab shows PROPERTIES, DOCUMENT REVIEW, ACTIONS, LOCATION sections.",
  "Tab strip of four text tabs; sections with small-caps headers; red Delete action.",
  "Right edge of app shell", "S-doc-view,CMP-insert-tab,CMP-format-tab,S-style-tab,CMP-info-tab", "SCR-01"),
"S-toolbar-doc": ("Unified toolbar: sidebar toggle, space caret, home, tab chips, +, bell, panel toggle.",
  "Horizontal strip above canvas: left controls (toggle, caret, home), center tab chips, right controls (+, notifications, panel).",
  "28-32px icons, ghost style; active tab chip highlighted; bell crossed-out when muted.",
  "Top strip of app shell (below menu bar)", "S-tab-strip,BTN-sidebar-toggle,BTN-home,BTN-new-tab,BTN-bell,BTN-panel-toggle", "SCR-01"),
"S-tab-strip": ("Open-document tabs: switch, reorder, close; lives in the toolbar.",
  "Row of chips, one per open window/tab; each chip = doc title; + adds a tab.",
  "Rounded chips; active chip elevated/tinted; overflow collapses to carets.",
  "Toolbar center", "S-toolbar-doc,BTN-new-tab,CMP-open-window-list", "SCR-01"),
"S-quick-open": ("Fuzzy search modal across docs and pages; keyboard-driven.",
  "Centered modal: search field on top, grouped results (DOCUMENTS, PAGES) with subtitled rows, scrollbar.",
  "Translucent scrim over app; white/dark rounded modal; group headers small-caps; row subtitle shows parent space.",
  "Modal over app shell (cmd via Navigation menu or home button)", "CMP-quick-open-search,CMP-quick-open-results,BEH-workspace-menu", "SCR-01"),
"S-settings": ("Settings window: space settings + general settings, two-pane.",
  "Left nav list (Craft Plus promo, space avatar header, sections) | right content pane per section.",
  "Sidebar ~25% width; section rows 24px; content pane light/dark per theme; Free badge on avatar.",
  "Craft menu > Settings (separate window/tab)", "CMP-settings-nav,CMP-craft-plus-promo,SCR-22,SCR-23,SCR-24,SCR-25,SCR-26,SCR-27,SCR-28,SCR-29,SCR-30", ""),
"S-tasks-view": ("Tasks aggregate: Inbox/Today/Upcoming/All filters over task rows.",
  "Filter chip row + layout/sort/more controls; sectioned task lists; tag chips on rows.",
  "Chip row of four filters; section headers with counts; rows with checkbox, title, tags.",
  "Navigation menu > Tasks", "CMP-task-filters,C-task-row,C-tag-chip,F-task-views", "SCR-01"),
"S-reminders": ("Reminders list: docs/tasks with due dates surfaced for today.",
  "List of reminder rows grouped by time; date badges.",
  "Rows with date badge chips; grouped under time headers.",
  "Sidebar / Navigation surface", "C-reminder-row,C-date-badge,F-task-dates", "SCR-01"),
"S-daily-note": ("Daily Note surface: one note per day, auto-created, date-navigable.",
  "Date navigator with prev/next arrows; editor below; location chip (Unsorted) when undated folder.",
  "Arrows flank the date; floating pill center; empty editor invites typing.",
  "Navigation menu > Daily Note", "BTN-date-nav-prev,BTN-date-nav-next,CMP-location-chip,F-daily-note-autocreate", "SCR-01"),
"S-whiteboard-view": ("Whiteboard canvas: infinite sketch/diagram surface.",
  "Full-bleed canvas with tools; renders inside a doc or as its own view.",
  "Canvas fills pane; tool chrome minimal.",
  "Collections / doc embed", "C-whiteboard-canvas", "SCR-01"),
"S-collections-view": ("All Docs / collections browser: card grid of every doc.",
  "Masonry grid of page cards + toolbar (grid/list toggles, sort, more, search).",
  "Cards show cover, title, snippet; dark cards get colored left edge; empty state centered.",
  "Navigation menu > All Docs", "CMP-doc-card-grid,CMP-collection-toolbar,CMP-doc-card", "SCR-01"),
"S-calendar-view": ("Calendar surface: daily notes, tasks and events per day.",
  "Segmented control (Daily Notes/Tasks/Events) over day cards; Add Task / Create Daily Note actions.",
  "Three-segment control top; day cards stacked; action buttons bottom.",
  "Navigation menu > Calendar", "CMP-calendar-segments,BTN-add-task,BTN-create-daily-note,F-calendar-sync", "SCR-01"),
"S-search-in-doc": ("Find-in-doc sidebar: search within the open document.",
  "Left sidebar panel: header, search field, result count, prev/next arrows, match navigation.",
  "Panel ~240px; 'No results in doc' empty state; two-dot pill marker.",
  "Doc view sidebar (Find)", "CMP-find-panel,BTN-find-prev,BTN-find-next", "SCR-01"),
"S-export-panel": ("Export/share surface: Markdown, PDF and friends out of a doc.",
  "Panel with format choices and destination options.",
  "Sheet/panel over canvas; format rows with icons.",
  "Share button / File menu", "F-export-markdown,BTN-share", "SCR-01"),
"S-slash-menu": ("Slash command menu: insert any block by typing '/'.",
  "Popover menu anchored at caret; grouped block types with icons.",
  "Floating menu ~320px; group headers; selected row highlighted.",
  "Doc editor (type '/')", "F-slash-insert,CMP-insert-tab", "SCR-01"),
"S-templates": ("Templates surface: reusable doc/page templates and the daily-note template.",
  "Gallery of template cards; Settings > Templates wires the daily note template.",
  "Card grid; empty state with Learn more link.",
  "Settings > Templates; templates gallery", "F-templates,SCR-23", "SCR-01"),
"S-publish-share": ("Publish & share surface: web publish, password, custom domain.",
  "Share sheet: permission rows, publish toggle, link controls.",
  "Sheet with labeled rows; blue publish action.",
  "Share button", "BTN-share,F-publish,F-collab", "SCR-01"),
"S-style-tab": ("Style tab: per-doc theme editing (color, cover, separator, font, advanced).",
  "Sections COLOR, COVER, SEPARATOR, FONT, ADVANCED; Original preview toggle; All Styles / Tailored Style modes.",
  "Swatch grids; cover thumbnails; font lists; backdrop/washi decoration pickers.",
  "Right panel > Style", "CMP-style-color,CMP-style-cover,CMP-style-font,CMP-style-separator,CMP-style-advanced,C-style-backdrop,C-style-washi", "SCR-01"),

"C-nav-group": ("Sidebar grouping header (space/folder group row).", "Row with disclosure caret + group title.", "Small-caps or bold group label; caret rotates on expand.", "Sidebar tree", "S-sidebar-nav", "SCR-02"),
"C-doc-row": ("Sidebar document row.", "Row: title, optional star badge, caret for children; indent guides.", "Serif italic title; selected row tinted.", "Sidebar tree", "S-sidebar-nav,C-folder-row", "SCR-02"),
"C-folder-row": ("Sidebar folder row.", "Row: folder icon + name; collapsible children.", "Folder glyph; same row metrics as doc rows.", "Sidebar tree", "S-sidebar-nav,C-doc-row", "SCR-02"),
"C-task-row": ("Task row: checkbox, title, optional date/tag chips.", "Row with leading checkbox, title text, trailing chips.", "Circle checkbox; tag chips colored; checked = strikethrough + muted.", "Tasks/Calendar views, doc task lists", "S-tasks-view,C-tag-chip,F-task-dates", "SCR-10"),
"C-reminder-row": ("Reminder row in the reminders list.", "Row: doc/task title + date badge.", "Date badge chip right-aligned.", "Reminders surface", "S-reminders,C-date-badge", "SCR-11"),
"C-tag-chip": ("Tag chip: colored label bound to a tag.", "Pill with tag color background + label.", "Rounded pill; hue from tag color; hex-configurable.", "Tasks, doc rows, Settings > Tags", "S-tasks-view,F-tag-filter,SCR-26", "SCR-10"),
"C-star-row": ("Starred indicator on rows.", "Small star glyph appended to row.", "Filled/outline star.", "Sidebar, All Docs", "S-sidebar-nav,F-starred-group", "SCR-02"),
"C-collection-row": ("Collection (Table/Gallery/Kanban) row in sidebar.", "Row with collection glyph + name.", "Grid/kanban glyph.", "Sidebar tree", "S-sidebar-nav,F-collections-hydration", "SCR-02"),
"C-block-row": ("Editable block row in the doc canvas.", "Row wrapper with grip handle, block content, optional indent guides.", "Grip visible on hover; 4px indent per level.", "Doc view", "S-doc-view,C-block-grip,C-indent-guide,F-drag-reorder", "SCR-03"),
"C-block-grip": ("Drag handle for block reorder.", "Grip dots at row's left edge.", "Two-column dots; hover-reveal.", "Doc view rows", "C-block-row,F-drag-reorder,BEH-drag-feedback", "SCR-03"),
"C-text-block": ("Text block (title/body/caption styles).", "Typography block; style from Format tab or menu.", "Font per doc style; size per text size.", "Doc view", "S-doc-view,CMP-format-tab,CMP-style-font", "SCR-03"),
"C-code-block": ("Code block with monospace + language.", "Monospace block, optional language tag.", "Mono font; subtle background.", "Doc view", "S-doc-view,F-slash-insert", "SCR-03"),
"C-callout": ("Callout/decoration block (Focus, Block).", "Tinted container block with icon.", "Left tint bar or full tint; icon leading.", "Doc view", "S-doc-view,CMP-format-tab", "SCR-03"),
"C-math-block": ("Equation block (LaTeX).", "Centered equation render.", "Rendered math; source on edit.", "Doc view", "S-doc-view,BTN-equation", "SCR-03"),
"C-progress": ("Progress indicator block.", "Bar with percent.", "Thin rounded bar; accent fill.", "Doc view", "S-doc-view", "SCR-03"),
"C-status-badge": ("Status badge (doing/done etc.).", "Pill badge with status color.", "Colored pill; small-caps label.", "Doc view, collections", "S-collections-view", "SCR-03"),
"C-toc": ("Table of contents / outline block.", "Linked list of headings.", "Indented links; active heading highlighted.", "Doc view sidebar", "BEH-outline", "SCR-03"),
"C-accordion": ("Toggle list block.", "Collapsible section rows.", "Caret + title; content indented.", "Doc view", "S-doc-view,Format > List > Toggle List", "SCR-03"),
"C-diff": ("Diff block (before/after).", "Two-tone diff rows.", "Red/green line tints.", "Doc view", "S-doc-view", "SCR-03"),
"C-diagram": ("Mermaid/diagram block.", "Rendered diagram container.", "Deterministic mermaid-subset render.", "Doc view", "S-doc-view,F-slash-insert", "SCR-03"),
"C-table": ("Table block.", "Grid of editable cells; header row.", "Bordered grid; header tint.", "Doc view, collections", "S-doc-view,F-collections-hydration", "SCR-03"),
"C-embed-link": ("Smart link embed card.", "Link preview card with favicon + title.", "Compact card; domain subtitle.", "Doc view", "S-doc-view,F-md-roundtrip", "SCR-03"),
"C-tweet-card": ("Tweet embed card.", "Quote card with avatar, name, text.", "Twitter-style card.", "Doc view", "S-doc-view", "SCR-03"),
"C-whiteboard-canvas": ("Whiteboard drawing surface block.", "Infinite canvas with strokes/shapes.", "Full-bleed canvas; minimal chrome.", "Doc embed, whiteboard view", "S-whiteboard-view", "SCR-03"),
"C-image": ("Image block with optional caption.", "Image + caption text block.", "Full-width or inline; rounded corners per style.", "Doc view", "S-doc-view,C-text-block", "SCR-03"),
"C-file-attachment": ("File attachment block/row.", "Row with file icon, name, size.", "Icon leading; size right-aligned.", "Doc view", "S-doc-view,F-file-open-save", "SCR-03"),
"C-date-badge": ("Date badge chip.", "Pill with date text.", "Tinted pill; relative or absolute date.", "Reminders, tasks, calendar", "C-reminder-row,C-task-row", "SCR-11"),
"C-cover-image": ("Document cover image.", "Wide banner image atop the doc card.", "Full-width; theme-cropped; card-assets picker.", "Doc view header, All Docs cards", "S-doc-view,CMP-style-cover,CMP-doc-card", "SCR-03"),
"C-styling-palette": ("Style palette control (shared).", "Grid of swatches/tokens.", "Swatch grid; selected ringed.", "Style tab", "S-style-tab", "SCR-01"),
"C-logo": ("Craft logo / app mark.", "Brand glyph.", "Craft mark; used in About, settings header.", "About Craft, settings sidebar", "SCR-22,BTN-about-craft", "SCR-22"),
"C-column-700": ("700px content column constraint.", "Max-width column for page content.", "Centered 700px column on backdrop.", "Doc view", "S-doc-view,CMP-style-page-width", "SCR-03"),
"C-dark-mode": ("Dark theme rendering.", "Full dark palette for canvas + chrome.", "Dark cards, light text; accent preserved.", "Theme-wide", "S-app-shell,CMP-theme-card", "SCR-01"),
"C-info-toggle": ("Page Info / Actions segmented toggle.", "Two-segment control.", "Segmented pill; selected segment filled.", "Info tab top", "CMP-info-tab", "SCR-01"),
"C-indent-guide": ("Indent guide lines between nesting levels.", "Vertical hairlines at indent boundaries.", "1px lines at 4px*n offsets.", "Doc view", "C-block-row", "SCR-03"),
"C-style-backdrop": ("Backdrop decoration picker (Style tab).", "Grid of backdrop images/gradients.", "Thumbnail grid; selected ringed.", "Style tab", "S-style-tab,CMP-style-washi", "SCR-01"),
"C-style-washi": ("Washi/decoration overlay picker.", "Grid of decorative textures.", "Thumbnail grid.", "Style tab", "S-style-tab,C-style-backdrop", "SCR-01"),
"C-style-fonts": ("Font picker (Style/Format).", "List of font families with previews.", "Family names rendered in their face.", "Style tab, Format tab", "S-style-tab,CMP-format-tab", "SCR-01"),
"C-style-text-color": ("Text color swatches.", "Row/grid of color swatches.", "Round/square swatches; ring on selected.", "Format tab COLOR, Style tab", "CMP-format-tab,S-style-tab", "SCR-01"),
"C-style-page-width": ("Page width control.", "Width options (narrow/medium/wide).", "Segmented or slider control.", "Style tab ADVANCED", "S-style-tab,C-column-700", "SCR-01"),
"C-style-card-assets": ("Card asset (cover/decoration) library.", "Asset grid for doc cards.", "Thumbnail library.", "Style tab", "S-style-tab,C-cover-image", "SCR-01"),
"C-style-cover": ("Cover picker.", "Cover thumbnails + upload.", "Thumb grid; selected ringed.", "Style tab COVER", "S-style-tab,C-cover-image", "SCR-01"),
"C-style-theme-id": ("Theme identity (id/name binding).", "Theme token row.", "Theme name + preview chip.", "Style tab", "S-style-tab,CMP-style-library", "SCR-01"),
"C-style-library": ("Style library (saved styles).", "List of saved style presets.", "Preset rows with previews.", "Style tab", "S-style-tab,C-style-theme-id", "SCR-01"),

"F-offline-first": ("Everything works offline; sync is layered on top.", "Local-first store; sync merges later.", "No network indicators in core UI.", "Whole app", "S-app-shell,F-craft-rest-sync", ""),
"F-craft-rest-sync": ("Sync via Craft REST API (connect.craft.do).", "REST client + version bus.", "Invisible to user except sync errors.", "Whole app", "F-offline-first,BTN-report-sync-error", ""),
"F-daily-note-autocreate": ("Daily notes auto-create per day.", "Date-keyed doc creation.", "Calendar/Daily Note surfaces.", "Daily Note, Calendar", "S-daily-note,S-calendar-view", ""),
"F-tag-filter": ("Filter content by tags.", "Tag chip filters in tasks/collections.", "Chip toggles.", "Tasks, All Docs", "C-tag-chip,SCR-26", ""),
"F-starred-group": ("Starred grouping across views.", "Star flag + Starred view.", "Star glyphs on rows.", "All Docs, Starred", "S-collections-view,SCR-31? (starred screen)", ""),
"F-collections-hydration": ("Collections (Table/Gallery/Kanban) hydrate from vault.", "Collection views over block store.", "Grid/kanban renders.", "Collections", "S-collections-view,C-table", ""),
"F-md-roundtrip": ("Markdown import/export round-trip fidelity.", "leon-md parser + serializer.", "Invisible; verified by tests.", "Whole app", "F-export-markdown,F-importers", ""),
"F-drag-reorder": ("Drag blocks/rows to reorder.", "Grip-drag with drop indicators.", "Drag ghost + drop line.", "Doc view, sidebar", "C-block-grip,BEH-drag-feedback", ""),
"F-file-open-save": ("Open/save local files as attachments.", "File picker + save.", "Attachment rows.", "Doc view", "C-file-attachment", ""),
"F-export-markdown": ("Export doc(s) to Markdown/PDF.", "Export panel + file write.", "Export sheet.", "Share, File menu", "S-export-panel,F-md-roundtrip", ""),
"F-slash-insert": ("'/' menu inserts any block type.", "Slash popover over block list.", "Anchored popover.", "Doc editor", "S-slash-menu,CMP-insert-tab", ""),
"F-edit-commit-blur": ("Edits commit on blur/version-bump.", "Store persist + version bus bump.", "Invisible.", "Doc editor", "S-doc-view,BEH-edit-tint", ""),
"F-unknown-raw": ("Unknown block kinds render raw fallback.", "Raw JSON/markdown fallback row.", "Monospace raw block.", "Doc view", "C-block-row", ""),
"F-block-count-chip": ("Block count chip (stats/debug).", "Chip showing block count.", "Small chip in stats.", "Stats", "SCR-25", ""),
"F-perf-1000": ("1000-block render budget < 250ms.", "Perf budget gate.", "Measured in verify.", "Whole app", "F-vault-import", ""),
"F-vault-import": ("Vault import < 100ms; parse >= 200k blocks/s.", "Import pipeline + budgets.", "Measured in verify.", "Whole app", "F-perf-1000", ""),
"F-mcp-api": ("MCP API exposure (connect.craft.do feature).", "MCP server surface.", "External API.", "External", "", ""),
"F-task-views": ("Task views: Inbox/Today/Upcoming/All.", "Filtered task aggregation.", "Chip-filtered lists.", "Tasks view", "S-tasks-view,C-task-row", ""),
"F-task-dates": ("Task dates and reminders.", "Date fields + remind presets.", "Date badges; Remind me menu.", "Tasks, Edit menu", "C-task-row,BTN-remind-me", ""),
"F-keyboard-shortcuts": ("Keyboard shortcut layer (incl. Help > Show Keyboard Shortcuts).", "Shortcut map + cheat sheet.", "Shortcut cheat-sheet window.", "Whole app, Help menu", "BTN-show-keyboard-shortcuts", ""),
"F-version-history": ("Version history / backups per doc.", "Backup list with timestamps.", "View Backups action.", "Info tab ACTIONS", "BTN-view-backups", ""),
"F-comments": ("Comments and mentions.", "Comment thread + mention autocomplete.", "Comment affordance in Edit menu.", "Edit menu, docs", "BTN-add-or-view-comments,F-collab", ""),
"F-collab": ("Real-time collaboration.", "Presence + shared editing.", "Collaborator cursors/avatars.", "Shared docs", "S-publish-share,F-comments", ""),
"F-publish": ("Web publish with password + custom domain.", "Publish pipeline.", "Publish toggle in share.", "Share", "S-publish-share", ""),
"F-ai-assistant": ("Craft Assistant AI (on-device or BYO key).", "Assistant chat surface + MCP.", "Floating Assistant button.", "Doc view bottom-right", "BTN-assistant", ""),
"F-backlinks": ("Backlinks panel per doc.", "Linked-refs list.", "Backlinks section.", "Info/outline", "BEH-outline", ""),
"F-deeplinks": ("Deeplinks to docs/blocks.", "craft:// and markdown deeplinks.", "Copy Deeplink menu items.", "File menu, Edit menu", "BTN-copy-deeplink,BTN-copy-markdown-deeplink", ""),
"F-templates": ("Templates: reusable structures + daily note template.", "Template gallery + binding.", "Template cards.", "Settings > Templates", "S-templates,SCR-23", ""),
"F-calendar-sync": ("Calendar integration (events + daily notes).", "Calendar view + sync.", "Segmented calendar.", "Calendar view", "S-calendar-view", ""),
"F-search": ("Global + in-doc search.", "Quick Open + Find-in-doc.", "Search fields, grouped results.", "Quick Open, doc sidebar", "S-quick-open,S-search-in-doc", ""),
"F-widgets": ("Widgets (progress, status, etc.).", "Widget blocks.", "Widget rows in docs.", "Doc view", "C-progress,C-status-badge", ""),
"F-shortcuts-integration": ("System shortcuts integration (Spotlight etc.).", "System hook surface.", "Invisible.", "System", "F-keyboard-shortcuts", ""),
"F-importers": ("Importers (Quip, Mem, Markdown etc.).", "Importer adapters.", "Import flow.", "File/settings", "F-md-roundtrip", ""),
"G-theme-graphics": ("Vendored Craft graphic assets (theme set).", "Graphics library dir.", "PNG/SVG assets in .features/graphics.", ".features/graphics", "C-style-backdrop,C-style-washi", ""),

"X-edit-tint": ("Edit tint: caret/selection tint while editing.", "Tint overlay on focused block.", "Subtle background tint on edited block.", "Doc editor", "S-doc-view,F-edit-commit-blur", "SCR-03"),
"X-drag-feedback": ("Drag feedback: ghost + drop indicator.", "Drag layer with ghost row and drop line.", "Semi-transparent ghost; accent drop line.", "Doc view, sidebar", "F-drag-reorder,C-block-grip", "SCR-03"),
"X-edit-bar": ("Floating edit bar on selection.", "Contextual floating toolbar over selection.", "Floating pill with format buttons.", "Doc editor", "S-doc-view", "SCR-03"),
"X-pagecard-toggle": ("Page/Card mode toggle.", "Toggle switching page vs card presentation.", "Two-state segmented control.", "Format tab GROUPS", "CMP-format-tab", "SCR-01"),
"X-drive-cards": ("Drive-style card rendering in collections.", "Card grid rendering mode.", "Masonry cards.", "All Docs", "S-collections-view,CMP-doc-card", "SCR-13"),
"X-outline": ("Outline/TOC navigation.", "Heading outline list.", "Indented heading links.", "Info/outline panel", "C-toc,F-backlinks", "SCR-01"),
"X-collection-search": ("Search within collections.", "Filter field over collection rows.", "Inline search field.", "All Docs toolbar", "S-collections-view", "SCR-13"),
"X-sidebar-switcher": ("Sidebar collapse/expand switcher.", "Toggle control for sidebar.", "Toolbar toggle icon.", "Toolbar left", "BTN-sidebar-toggle,S-sidebar-nav", "SCR-01"),
"X-insert-tab": ("Insert tab panel behavior.", "Panel of insertable block groups.", "Grouped insert list.", "Right panel > Insert", "CMP-insert-tab", "SCR-01"),
"X-workspace-menu": ("Workspace/space menu behavior.", "Space switcher menu.", "Dropdown from space header.", "Toolbar/sidebar", "S-sidebar-nav,S-quick-open", "SCR-01"),
"X-format-tab": ("Format tab panel behavior.", "Text-style panel over selection.", "Grouped format controls.", "Right panel > Format", "CMP-format-tab", "SCR-01"),
}

for e in out:
    d = L.get(e["id"])
    if not d:
        sys.exit(f"missing legacy entry for {e['id']}")
    fn, ds, ap, loc, conns, parent = d
    e["function"], e["design"], e["appearance"], e["location"], e["_c"], e["_s"] = fn, ds, ap, loc, conns, parent

# ---------------------------------------------------------------- new: settings screens + controls
SW = ".features/sweep"
add("Settings > On-device Folders", "screen",
  "Lists on-device folders that sync into Craft; add/remove folders.",
  "Two-pane settings: nav sidebar + content pane listing folder rows (name, size, + to add).",
  "Repos folder row with '2.2 MB' size and plus button; light content pane.",
  "Settings > Space Settings > On-device Folders",
  c="CMP-settings-nav,SCR-09", s="SCR-09", v=4, st="partial", cap=f"{SW}/17-settings-ondevice-folders.png")
add("Settings > Templates", "screen",
  "Choose the Daily Note template; create new templates.",
  "DAILY NOTE TEMPLATE card (preview thumbnail + 'None' link + pencil) and NEW TEMPLATE button; empty-state explainer card with Learn more.",
  "Template card with placeholder art; 'None' underlined link; pencil edit glyph.",
  "Settings > Space Settings > Templates",
  c="F-templates,S-templates,CMP-new-template-btn", s="SCR-09", v=3, st="partial", cap=f"{SW}/18-settings-templates.png")
add("Settings > Published Content", "screen",
  "Manage published content and view analytics.",
  "VIEW ANALYTICS bar on top; empty-state card with Learn more about publishing.",
  "Analytics link-bar; centered illustration + text card.",
  "Settings > Space Settings > Published Content",
  c="F-publish,S-publish-share", s="SCR-09", v=3, st="missing", cap=f"{SW}/19-settings-published-content.png")
add("Settings > Stats", "screen",
  "Vault statistics: storage, documents, blocks, pages, words, characters, reading time.",
  "Stat cards in a grid: Storage (38MB/1GB with progress bar), Documents 11, Blocks 544, Pages 33, Words 6,302, Characters 37,918, Reading Time 39m 23s.",
  "Big-number stat tiles; storage tile has a progress bar against quota.",
  "Settings > Space Settings > Stats",
  c="F-block-count-chip,SCR-09", s="SCR-09", v=3, st="partial", cap=f"{SW}/20-settings-stats.png")
add("Settings > Tags", "screen",
  "Tag usage tracking, ignore list, colors and custom rules.",
  "Tag usage toggle; ignored tags list; per-tag hex color value; tag number custom rule.",
  "Toggle rows; hex value monospace; rule rows with inputs.",
  "Settings > Space Settings > Tags",
  c="C-tag-chip,F-tag-filter", s="SCR-09", v=3, st="missing", cap=f"{SW}/21-settings-tags.png")
add("Settings > Space Settings (header)", "screen",
  "Space identity: avatar, name; parent of Templates/Published/Stats/On-device/Tags.",
  "Space avatar with camera upload button; space name field with pencil edit.",
  "Round avatar; camera glyph overlay; editable name row.",
  "Settings sidebar, Space Settings group",
  c="CMP-settings-nav,BTN-space-avatar-upload,BTN-space-name-field", s="SCR-09", v=3, st="partial", cap=f"{SW}/22-settings-space.png")
add("Settings > Appearance & Sound", "screen",
  "Theme (System/Light/Dark), accent color, sounds/haptics, doc-style binding, animations.",
  "THEME card with three options (System selected, Light, Dark previews); accent swatch row (rainbow + 10 hues); SOUND & HAPTICS toggle; APPLY DOCUMENT STYLE TO APP toggle; REDUCE ANIMATIONS toggle; EDITING section below.",
  "Preview thumbnails per theme; round swatches; toggle switches.",
  "Settings > General Settings > Appearance & Sound",
  c="CMP-theme-card,CMP-accent-swatch,C-dark-mode,BTN-apply-doc-style,BTN-reduce-animations", s="SCR-09", v=5, st="partial", cap=f"{SW}/23-settings-appearance.png")
add("Settings > Language & Spelling", "screen",
  "App language and spelling checker language.",
  "Two rows: Language (English), Spelling (Off) — each a chevron dropdown row.",
  "Label left, value + chevron right.",
  "Settings > General Settings > Language & Spelling",
  c="BTN-language-row,BTN-spelling-row", s="SCR-09", v=2, st="missing", cap=f"{SW}/24-settings-language.png")
add("Settings > Advanced", "screen",
  "Editing refinements, calendar defaults, quick-entry shortcut.",
  "APPEARANCE: strikethrough completed tasks toggle, date links as badges toggle, left sidebar customization toggle. CALENDAR: week starts on Sunday row, default start time 9 AM row. QUICK ENTRY: shortcut Control-Space row; EDITING section (below fold).",
  "Toggle rows; value+chevron rows; shortcut chip showing Control-Space.",
  "Settings > General Settings > Advanced",
  c="BTN-strikethrough-toggle,BTN-date-links-toggle,BTN-week-starts-row,BTN-default-start-time-row,BTN-quick-entry-shortcut", s="SCR-09", v=3, st="partial", cap=f"{SW}/25-settings-advanced.png")

# settings components
add("Settings nav sidebar", "component",
  "Section navigation inside the Settings window.",
  "Header (space avatar + name + Free badge + chevron), CRAFT PLUS promo card, SPACE SETTINGS group (Templates, Published Content, Stats, On-device Folders, Tags, Space Settings), GENERAL SETTINGS group (Appearance & Sound, Language & Spelling, Advanced).",
  "~25% width list; group headers small-caps gray; selected row highlighted.",
  "Settings window left pane",
  c="SCR-09,SCR-22,SCR-23,SCR-24,SCR-25,SCR-26,SCR-27,SCR-28,SCR-29,SCR-30", s="SCR-09", v=4, st="partial", cap=f"{SW}/17-settings-ondevice-folders.png")
add("Craft Plus promo card", "component",
  "Upsell card for the Craft Plus subscription inside settings.",
  "Promo card under the space header: badge art + upgrade copy + CTA.",
  "Rounded card with gradient/badge art.",
  "Settings sidebar top",
  c="CMP-settings-nav", s="SCR-09", v=1, st="missing", cap=f"{SW}/17-settings-ondevice-folders.png")
add("Space switcher header (settings)", "component",
  "Space identity header: avatar, name, Free badge, chevron to switch spaces.",
  "Avatar circle + space name + 'Free' badge + disclosure chevron.",
  "Round avatar; small badge chip.",
  "Settings sidebar top",
  c="CMP-settings-nav,BTN-space-avatar-upload", s="SCR-09", v=3, st="partial", cap=f"{SW}/22-settings-space.png")
add("Daily Note Template card", "component",
  "Selector for the template applied to new daily notes.",
  "Card: template preview thumbnail, current value ('None') as link, pencil to edit.",
  "Placeholder art thumbnail; underlined 'None'; pencil glyph.",
  "Settings > Templates",
  c="SCR-23,F-templates", s="SCR-23", v=3, st="missing", cap=f"{SW}/18-settings-templates.png")
add("New Template button", "button",
  "Create a new template.",
  "+ NEW TEMPLATE labeled button.",
  "Outlined button with plus glyph.",
  "Settings > Templates",
  c="SCR-23", s="SCR-23", v=2, st="missing", cap=f"{SW}/18-settings-templates.png")
add("View Analytics bar", "component",
  "Entry to published-content analytics.",
  "VIEW ANALYTICS link-bar above content.",
  "Link-styled bar with icon.",
  "Settings > Published Content",
  c="SCR-24,F-publish", s="SCR-24", v=2, st="missing", cap=f"{SW}/19-settings-published-content.png")
add("Stats grid", "component",
  "Vault stat tiles: storage quota, documents, blocks, pages, words, characters, reading time.",
  "Grid of tiles; Storage tile shows 38MB/1GB + progress bar.",
  "Big numerals; labels small-caps; progress bar accent-filled.",
  "Settings > Stats",
  c="SCR-25,F-block-count-chip", s="SCR-25", v=3, st="partial", cap=f"{SW}/20-settings-stats.png")
add("Tag usage toggle", "component",
  "Toggle tag-usage tracking in Stats.",
  "Labeled toggle row.",
  "Switch control.",
  "Settings > Tags",
  c="SCR-26,F-tag-filter", s="SCR-26", v=2, st="missing", cap=f"{SW}/21-settings-tags.png")
add("Theme card", "component",
  "Theme picker: System / Light / Dark with live previews.",
  "Three preview thumbnails side by side; selection ring.",
  "Mini window previews; System shows automatic split.",
  "Settings > Appearance & Sound",
  c="SCR-28,C-dark-mode", s="SCR-28", v=5, st="partial", cap=f"{SW}/23-settings-appearance.png")
add("Accent swatch row", "component",
  "Accent color picker (rainbow + preset hues).",
  "Horizontal row of round swatches; first is rainbow/multi.",
  "16-20px circles; selected ringed.",
  "Settings > Appearance & Sound",
  c="SCR-28,C-style-text-color", s="SCR-28", v=4, st="missing", cap=f"{SW}/23-settings-appearance.png")
add("Apply Document Style to App toggle", "component",
  "Bind the doc style to app chrome (or keep app default).",
  "Labeled toggle row under SOUND & HAPTICS.",
  "Switch control.",
  "Settings > Appearance & Sound",
  c="SCR-28,S-style-tab", s="SCR-28", v=3, st="missing", cap=f"{SW}/23-settings-appearance.png")
add("Reduce Animations toggle", "component",
  "Reduce motion accessibility toggle.",
  "Labeled toggle row.",
  "Switch control.",
  "Settings > Appearance & Sound",
  c="SCR-28", s="SCR-28", v=2, st="missing", cap=f"{SW}/23-settings-appearance.png")
add("Space avatar upload button", "button",
  "Upload/change the space avatar.",
  "Camera glyph over the avatar circle.",
  "Small camera badge bottom-right of avatar.",
  "Settings > Space Settings header",
  c="SCR-27,CMP-space-switcher-header", s="SCR-27", v=2, st="missing", cap=f"{SW}/22-settings-space.png")
add("Space name field", "component",
  "Editable space name.",
  "Name text with pencil edit affordance.",
  "Large title text; pencil glyph right.",
  "Settings > Space Settings header",
  c="SCR-27", s="SCR-27", v=2, st="partial", cap=f"{SW}/22-settings-space.png")
add("Strikethrough completed tasks toggle", "component",
  "Strike through completed task titles app-wide.",
  "Labeled toggle row under APPEARANCE.",
  "Switch control.",
  "Settings > Advanced",
  c="SCR-30,C-task-row", s="SCR-30", v=2, st="missing", cap=f"{SW}/25-settings-advanced.png")
add("Date links as badges toggle", "component",
  "Render date links as badge chips instead of text.",
  "Labeled toggle row.",
  "Switch control.",
  "Settings > Advanced",
  c="SCR-30,C-date-badge", s="SCR-30", v=2, st="missing", cap=f"{SW}/25-settings-advanced.png")
add("Left sidebar customization toggle", "component",
  "Customize what the left sidebar shows.",
  "Labeled toggle row.",
  "Switch control.",
  "Settings > Advanced",
  c="SCR-30,S-sidebar-nav", s="SCR-30", v=2, st="missing", cap=f"{SW}/25-settings-advanced.png")
add("Week starts on row", "component",
  "Calendar week start (Sunday).",
  "Label + value + chevron row.",
  "Value text right-aligned.",
  "Settings > Advanced > Calendar",
  c="SCR-30,S-calendar-view", s="SCR-30", v=2, st="missing", cap=f"{SW}/25-settings-advanced.png")
add("Default start time row", "component",
  "Calendar default start time (9 AM).",
  "Label + value + chevron row.",
  "Value text right-aligned.",
  "Settings > Advanced > Calendar",
  c="SCR-30,S-calendar-view", s="SCR-30", v=2, st="missing", cap=f"{SW}/25-settings-advanced.png")
add("Quick Entry shortcut row", "component",
  "Global shortcut for Quick Entry (Control-Space).",
  "Label + shortcut chip row.",
  "Chip showing 'Control-Space' keys.",
  "Settings > Advanced > Quick Entry",
  c="SCR-30,BTN-quick-entry", s="SCR-30", v=3, st="missing", cap=f"{SW}/25-settings-advanced.png")
add("Language row", "button",
  "Pick app language (English).",
  "Label + value + chevron row.",
  "Value text + chevron.",
  "Settings > Language & Spelling",
  c="SCR-29", s="SCR-29", v=2, st="missing", cap=f"{SW}/24-settings-language.png")
add("Spelling row", "button",
  "Pick spelling language (Off).",
  "Label + value + chevron row.",
  "Value text + chevron.",
  "Settings > Language & Spelling",
  c="SCR-29", s="SCR-29", v=2, st="missing", cap=f"{SW}/24-settings-language.png")

print("phase 1 ok:", len(out), "entries")
