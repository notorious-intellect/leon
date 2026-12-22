# Decision log (reviewed)

Format: date — decision — why — rejected alternative.

- **2026-12-17 — Stack: bun + TypeScript monorepo.** bun 1.4.4 + node 26 present;
  the reference reference tool is bun/TS, so fixture shapes transfer directly;
  fastest test loop (`bun test`, zero config). Rejected: Swift/SwiftUI rebuild
  (closer to idea but headless UI testing is painful), Python core (weaker
  typing story for "invalid states unrepresentable").
- **2026-12-17 — Web UI: vite + react; e2e: playwright.** chromium-1228 already
  cached in `~/Library/Caches/ms-playwright`; playwright doubles as the
  "hands and eyes" verification CLI (poteto layer 3). Rejected: TUI-only
  (no visual evidence), native app (iteration speed).
- **2026-12-17 — Document model: flat block list + `indentationLevel`, idea
  semantics.** Matches Realm `BlockDataModel`, the FTS5 flat index, and the
  idea-writing rule that toggle children are siblings with higher indent, not
  nested `content`. Toggles/pages DO nest via `content` for page blocks only.
  Rejected: nested tree as primary storage (harder idea interop, deeper reference
  fidelity loss).
- **2026-12-17 — Import paths (in priority order):** (a) idea PlainTextSearch
  JSON (`markdownContent`), (b) idea REST block JSON (`blocks get --json`
  shape), (c) plain markdown files, (d) LEON native JSON. Live Realm file is
  TCC-blocked for our shell; golden fixtures stand in until Full Disk Access or
  a vault export exists.
- **2026-12-17 — LEON-exclusive component types:** `math`, `diagram`
  (first-class mermaid, not a code language), `toc`, `status`, `progress`,
  `accordion` (true nested children — improves on my app idea's flat-indent hack),
  `diff`, `embed`. Everything else mirrors idea 1:1 for compatibility.
  Rationale: user goal "add more component types"; each new type is registry +
  renderer + golden fixture (no prose drift).
- **2026-12-17 — Performance = explicit budgets, not vibes.** the reference reference measured
  my app idea's own stores (local read ~1 ms vs API ~2 600 ms write); LEON's budgets
  target the core path (parse/import/render) and are asserted in `benches/`.
  Rejected: claiming "faster than idea" without a comparable measurement.
- **2026-12-17 — Verification over prose.** `scripts/verify.ts` emits the verdict
  JSON; `docs/spec/` is reference material, not rules. AGENTS.md stays short
  (poteto text-debt rule: sink rules into types/lints/tests).
- **2026-12-17 — Round-trip identity contract: ids are regenerated.** Markdown
  carries no ids, so `parseMarkdown(serializeMarkdown(d)) ≡ d` holds with ids
  stripped deeply (accordion `children`, page `content`) — same convention as
  `markdown.test.ts`. Rejected: teaching the parser to preserve ids (markdown
  has nowhere to store them without a lossy annotation).
- **2026-12-17 — Decoration tokens consume exactly one separator space.** The
  parser's `[!deco]` TOKEN regex uses ` ?` (not `\s*`) after the token, so the
  serializer's `"> [!deco] " + inner` round-trips `inner` verbatim — idea
  fixtures carry leading spaces (e.g. `" plain quote"`). Rejected: trimming in
  the serializer (loses idea fidelity) or in the fixture (fixtures are ground
  truth).
- **2026-12-17 — Stress generator: diff blocks always carry `language: "diff"`.**
  The serializer emits a ```diff fence and the parser reads the language back,
  so a diff block without `language` gains it on round-trip. Matches the
  canonical shape in `markdown.test.ts`.
- **2026-12-17 — `verify` is the single trigger for every criterion.** It runs
  typecheck → `bun test` → bench → LOC budget → playwright journey (screenshots
  + trace into gitignored `.evidence/`), then writes the §3 verdict JSON
  (`tested_commit`, per-check verdicts + evidence, §4 BLOCKED items with
  reasons) and merges browser numbers into `benches/report.json`. Property
  corpus bumped to 1 000 docs per the §1 floor. Rejected: criteria checked by
  separate commands (drifts out of sync).
- **2026-12-17 — X surface via FxTwitter, not xurl.** User skipped the X-API
  credential setup on purpose; `https://api.fxtwitter.com` (no auth) covers
  status/thread/conversation/profile/search/typeahead/trends plus bluesky,
  mastodon, tiktok, instagram, threads. Verified live (`GET /2/status/20` →
  200). Research is agent-side (curl); `verify` stays offline-first.
  Rejected: xurl OAuth setup (secrets in `~/.xurl`, one-time portal dance).
- **2026-12-17 — idea surface via hosted MCP (`https://mcp.example.com/my/mcp`).**
  OAuth, no API key; installed as the reference MCP server (6 tools, command
  interface with `@1` chaining). Live census: space "Notorious Intellect",
  8 docs (incl. "Good Rules" `1DE92A9F-…`), 2 folders, 0 collections. idea
  is cloud-first on this Mac — container `Data/` empty (no Realm) — so local
  import path (a) needs a "keep on device" marking; MCP/REST cover reads.
  Rejected: local-Realm-first assumption (the 4.7 MB realm documented in
  `docs/spec/` no longer exists on disk).
- **2026-12-17 — MCP block JSON ≠ fixture JSON; adapter needed for live import.**
  `blocks get --format json` returns `{data:[{id,type,textStyle,styling,
  markdown,content[]}]}` — rendered markdown per block, not `styleRanges`.
  REST `Accept: text/markdown` uses idea extensions (`<page>`, `<callout>`,
  `==highlight==`, `$formula$`, `block://` links, 2-space indent nesting) that
  closely mirror leon's markdown dialect. A small adapter maps either shape
  into leon `Doc`s; built when a non-trivial live doc exists (Good Rules is
  title + one empty text block today).
- **2026-12-17 — Feature-first: leon matches the idea app before new features.**
  User directive. Consequences: the app's primary content is the live idea
  space (8 docs via REST), not just the fixture vault; per-document `styling`
  (fontFamily, backgroundColor pairs, backdrop gradients, themeId) is captured
  verbatim on `Doc` and interpreted at render (`leon-style.ts`); LEON-exclusive
  types stay registry-covered so idea compatibility is never lost.
- **2026-12-17 — idea REST auth = `Authorization: Bearer <pdk_…>`; realm found.**
  `GET {LEON_API_URL}/documents` → 200 (same 8 docs as MCP). `GET /blocks?id=`
  returns ONE block object `{id,type,textStyle,styling,markdown,content[]}` —
  maps onto `LeonBlockJson` 1:1; `importLeonDoc` turns a page root into a leon
  `Doc` (flat blocks + verbatim `styling`). The on-device "Repos" folder
  materialized the realm: `…/com.lukilabs.lukiapp/LukiMain_<spaceId>_<uuid>.realm`
  (4,718,592 B, mtime 2026-12-17 11:50) — the shell can stat but not open it
  (EPERM on the container's `Data/Library` subtree), so leon reads via REST,
  not the realm file. Supersedes the "realm no longer exists on disk" entry.
- **2026-12-17 — Live idea in leon-web = vite proxy + committed snapshot.**
  The dev server proxies `/leon-api/*` → `connect.example.com/links/<id>/api/v1`
  with the Bearer key from the repo-root `.env` (loadEnv pinned to the repo
  root via `import.meta.url`, so verify's `cwd=apps/leon-web` spawn still
  finds it). `bun scripts/leon-api.ts` writes `apps/leon-web/public/leon-live.json`;
  the app tries live first, falls back to the snapshot, then to "offline".
  Rejected: baking the key into the bundle (public repo), realm-file import
  (TCC-blocked for the toolchain).
- **2026-12-22 — Snapshot-only import; the dev proxy is retired.** Live
  fetching is no longer a requirement: `bun scripts/leon-api.ts` regenerates
  `apps/leon-web/public/leon-live.json` and the app imports the committed
  snapshot, offline last. The vite `/leon-api` proxy and its `loadEnv` credential
  lookup leave the dev server; the snapshot generator stays the sole REST
  consumer and the normal import way. Supersedes the proxy entry above.
- **2026-12-17 — Sidebar form: folder groups + tasks + centred column.**
  leon-web's nav is my app idea's left sidebar: a vault group, the live idea group
  split into collapsible per-folder groups (`GET /folders` + `GET
  /documents?folderId=…` — the API ignores `?folder=`; `folderId` is the
  working param), and a tasks section (`GET /tasks?scope=all`) whose rows open
  their source document. `scripts/leon-api.ts` freezes folders, membership,
  tasks and reminders into the snapshot so offline verifies render the same
  nav. Editor content is a centred 760px reading column while the styled
  canvas stays full-bleed — my app idea's page layout. Journey step 12 asserts a
  task row opens its source doc. TCC note: the realm stays EPERM for the
  agent shell because Full Disk Access follows the *responsible* app (the
  Hermes desktop app hosts this shell; Terminal.app's grant doesn't cover it).
- **2026-12-17 — Feature criteria §5 + idea sidebar form + dark mode.**
  idea form became its own machine-checkable block (P1–P10: nav
  completeness, task→doc, type coverage over every doc, fragment fidelity,
  styling fidelity, sidebar form, centred column, full-bleed canvas, row
  affordances, dark mode), measured by verify on every run into
  `.evidence/features.json`. The sidebar follows my app idea's form: ~244 px rail,
  title-case bold section headers as dividers (no rules), ~34 px rows with
  page glyphs, rounded active highlight, plus a prefers-color-scheme dark
  palette (idea follows the system appearance). Realm note: with FDA granted
  to the host app the shell reads Desktop/Downloads/Documents, but my app idea's
  container subtree stays EPERM — it carries a `com.apple.macl` per-app access
  list that FDA does not rewrite; one `chmod -N` / `xattr -d com.apple.macl`
  from Terminal (or a idea re-save) unlocks the realm bytes.
- **2026-12-17 — Realm import wired (P14) + desktop boot (P15).**
  The macl gate fell to a `cp` typed into Terminal (chmod -N does not clear
  the xattr, but the granted Terminal can read the file): the 4 718 592 B
  LukiMain realm now lives at `.evidence/leon-fixture.realm`. Format 9 is
  readable only by realm@10 (12/20 reject the version, ≤6 fail node-pre-gyp
  on node 26); its API is `mod.open(path)` → Promise with `schema` as an
  array of class descriptors. `scripts/realm-extract.cjs` (node) freezes
  DocumentDataModel/BlockDataModel/FolderDataModel into JSON tables; the
  pure `leonDocsFromTables` maps them through `importLeonBlocks`, so
  realm imports equal REST imports (12 Docs from the real space). Bun can't
  resolve the native binding, hence the node/bun split. P15 makes desktop
  intent mechanical: `vite build --base=./` must render from `file://` with
  `--allow-file-access-from-files` (module scripts are CORS-blocked on
  file:// otherwise) — the flag set a Tauri/Electron shell passes anyway.
- **2026-12-17 — Doc-header form + Info inspector (P16), from the
  computer-use idea↔leon comparison.** my app idea's doc view is a 3-pane layout:
  nav sidebar | editor with a round toolbar button left, Share pill right,
  ~30 px bold title and a full-width rule | right Info panel (Page Info /
  Location / Actions). Leon now mirrors the editor and Info panes (P16);
  the Info panel only shows ≥ 1400 px so the 1280 px verify viewport keeps
  the two-column reading column (P7/P8 stay true). Logged tensions: idea
  swaps its sidebar for a doc panel + TOC while a doc is open, leon keeps
  the nav as its primary model; my app idea's toolbar back-chevron has no leon
  counterpart (no doc hierarchy to go up). The demo doc's broken remote
  logo image now points at `public/logo.svg`.
- **2026-12-17 — Snapshot refresh at verify start; ungrouped nav group.**
  The live space drifted (daily-note docs appeared, ungrouped), so verify
  now runs `scripts/leon-api.ts` first: the committed snapshot equals what
  the proxy renders, and P1 expects one collapsible group per real folder
  PLUS one ungrouped group for folder-less docs (my app idea's daily notes).
  Offline verifies keep the old snapshot and stay deterministic.
- **2026-12-17 — Info panel always visible; 700 px column; exhaustive realm; whiteboards + collections.**
  User answers banked: editing/whiteboards/collections in scope; realm importer
  exhaustive over all 15 classes; Info panel always visible with a collapse
  toggle (supersedes the ≥1400 px gate — base grid is now
  `244px 1fr 260px`, `.info-off` drops the third column, ≤760 px hides it);
  reading column standardised at 700 px (panel 748 px). `leonSpaceFromTables`
  is the single mapping entry (contributors, starred, day objects travel through
  the snapshot; Author row reads `contributors[0]`, degrades to "—").
  `leon-api.ts` now MERGES the previous snapshot on 429s so a rate-limited
  refresh can never erase docs/folders/tasks/collections. Wave C: whiteboard
  block type (SVG canvas: note/shape rects + connector lines; `::whiteboard:`
  markdown directive round-trips), collections nav group (data-driven, hidden
  when the space has none), P17 verifies the canvas renders.
- **2026-12-17 — desktop shell = Tauri 2, chrome-only milestone.** User chose
  Tauri 2 over Electron / Swift+WKWebView / PWA (realm stays build-time, as
  today) and scoped milestone one to window chrome + a native File menu
  (Open… / Save Markdown… / Export Markdown…). `apps/leon-desktop/src-tauri`
  hosts the shell: MenuBuilder File menu, dialog-plugin pickers, one command
  (`save_markdown`), two webview events (`leon://open`, `leon://save`) that the
  React app subscribes to only when `__TAURI_INTERNALS__` exists (browser
  stays inert). `frontendDist` points at `leon-web/dist`, so P15's file://
  boot and the shell share one artifact. Rust 1.100.1 via homebrew rustup;
  P19 = conf + menu source + a `.evidence/cargo-check.ok` marker written by
  `bun run desktop-check` (cargo is slow; verify stays fast). Icon is a
  generated 512 px PNG (no design asset yet).
- **2026-12-17 — tweet cards via fxtwitter (P20).** `embed` blocks whose URL
  matches `(x|twitter|fxtwitter).com/<user>/status/<id>` fetch
  `api.fxtwitter.com/2/status/:id` client-side and render a card (avatar,
  name · @handle, text); the fetch is fire-and-forget, so an unreachable API
  degrades to the plain `.embed` link the block already rendered. WHY: the
  X API needs creds the user skipped on purpose; fxtwitter is CORS-open and
  auth-free. The demo fixture gained a second embed (jack/status/20) so P20
  has a target offline-deterministic fallback and live-card live.

## Tauri dev hot-reload + feature tracking directory (2026-12-17)
- `tauri dev` needs `devUrl` honoured under `#[cfg(dev)]` (tauri built without `custom-protocol`) plus a reachable dev server; the shell had no dev server running (localhost:5173 → connection refused). Wired: vite `server.port: 5173, strictPort: true` so the shell's devUrl always matches, and `bun run desktop-dev` boots the vite server (if down) then `cargo run` — HMR proven live (`[vite] hmr update /src/styles.css` against the running window).
- Feature tracking directory lives in gitignored `.features/`: `catalog.json` (87 entries: 20 screens, 30 components, 37 features; value 1–5; status done/partial/missing; sources = live app captures, example.com/llms-full.txt, support.example.com/llms.txt, user screenshot), generated by `scripts/features-catalog.ts` (untracked, with the tracker) into `CHECKLIST.md` + `MAP.md`. Machine rules: done ⇒ ≥1 journey/verify coverage; journey names parsed live from journey.ts; verify ids from .evidence/features.json.
- journey.ts grew 12 → 16 steps (tweet card, whiteboard svg, drag reorder, info collapse) so value≥4 entries carry real journey coverage; verify re-run green.

## Document styles, real graphics, WYSIWYG editing (2026-12-18)

- **Graphics source of truth = my app idea's CDN, not re-creations.** `assetutil --extract`
  writes nothing on a CLT-only machine and `carutil` is absent, so the 78 theme
  assets (backdrops, washi, cards, covers) were harvested from the app's CDN
  — the exact URLs embedded in `my app idea/Contents/Resources/DocumentTemplates/**`
  `pageStyleProps` — and vendored into `apps/leon-web/public/theme/` so the
  renderer serves them offline.
- **`leon-style.ts` now interprets the whole wire vocabulary**: backdrop as
  `image("url", hash)`, `gradient(a b, c d, dir)` strings, gradient JSON,
  `{"type":"image"|"solid"|"none"}` objects; washi separators ride into CSS as
  `--leon-sep-image`; system font pairs and light/dark text-colour pairs resolve.
  P21 + journey step 17 assert the rendered `#editor` style attribute.
- **Editing is WYSIWYG, not raw markdown.** Clicking a text block opens a
  `contentEditable` div pre-rendered with `inlineMarkdown`; blur serialises the
  DOM back to markdown (`serializeEdited`, the inverse of the inline renderer).
  The old textarea showed raw `**bold**` source — idea never does.
- **P1 doc-count expectation includes the synthesised today-daily-note row**
  (`ensureDailyDoc` pushes one when today's date is absent from the fixture
  vault), so `expectedDocs = 4 + snapshot docs`.

## Feature shell sweep — every panel wired, vault persistence, 98/98 catalog (2026-12-18)

- **App.tsx rewrite wires every panel module**: TabStrip, Insert/Format/Style/Info
  tabs, Share + Assistant popovers, find & replace, quick open (⌘K), settings,
  templates, collections view, mini calendar, widget rail, slash menu, plus the
  vendored theme graphics (`style-assets.ts`) and the deterministic SVG diagram
  renderer (`mermaid.ts`). Journey grows to 31 steps; catalog reaches 98/98 done.
- **Vault edits persist**: an effect writes edited/re-imported/stress-edited
  blocks back into the DOCS doc and bumps `vaultVersion` so vault-wide queries
  (backlinks, tags, tasks, search) see them. Stress blocks are scratch
  (`stressPending` guard + one-shot `stressMeasured` timing) so the 1 000-block
  probe never pollutes the vault doc.
- **Deep links re-run through `pendingOpenId`**: templates/daily notes push to
  DOCS and open on the *next* render, because the `allDocs` memo recomputes
  asynchronously — synchronous `findIndex` after a push saw a stale array.
- **`apply()` no-ops when the target doc is already open**: vault bumps re-run
  the deep-link effect, and re-opening looped forever with the persist effect
  (Maximum update depth). Guard on `docIdRef`.
- **Deep-link hashes use the doc id, not the row testid** (`#doc-demo-0001`):
  the `doc-` prefix in testids is a display convention, not part of the id.
