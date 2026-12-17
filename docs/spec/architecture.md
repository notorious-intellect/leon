# Craft Docs — architecture (reference findings)

Evidence base: `/Applications/Craft.app` 3.7.3 (build 2834), bundle id
`com.lukilabs.lukiapp`, Lukilabs (Budapest; founded 2019, Balint Orosz).
460 MB bundle; 298 MB universal Mach-O (x86_64 + arm64), **unstripped** —
176,014 symbols in the arm64 slice, 10.6 MB strtab.

## Platform & process model

- **Mac Catalyst** Swift app (`DTPlatformName = macosx`, `DTSDKName = macosx27.2`,
  Xcode 27.2, min OS 12.0) — shared iOS codebase on macOS. UIKit/SwiftUI
  conformances dominate the symbol table (`SwiftUI4ViewP`, `UIKit15UITextSearchingP`).
- Main app + 4 extensions: `CraftShareExtension`, `CraftWidgetExtension`,
  `CraftNotificationExtension`, `SelectDocumentIntent` (App Intents/Shortcuts).
- Sandbox + app group `group.com.lukilabs.lukiapp.share`; URL scheme
  `craftdocs://`; associated domains `open.luki.io`, `open.craft.do`,
  `docs.craft.do`, `docs.luki.io`, `staff.craft.do`; push (aps production);
  audio input; Setapp + Google sign-in.

## UI & rendering

- **Custom text/layout engine on Metal** — 1,864 `METAL` + 1,132 `metal` string
  hits; zero hits for prosemirror/yjs/crdt/electron/flutter. No public docs for
  this layer (the hardest reference target).
- `CraftCodeEditor` + `Craft.TreeSitterLanguages` — tree-sitter queries bundled
  for Ada, Bash, C, CPP, CSharp, CSS, Dockerfile, Groovy, HTML, Kotlin, ObjC,
  PHP, Prolog, Scala, Swift, XML → code-block syntax highlighting.
- `Runestone` (source editor), `SVGKit` (vector), `TOCropViewController`
  (image crop), `UnsplashPhotoPicker` (cover images).
- Data-driven UI: `DocumentTemplates/index.json`, `ThemePresets/` (174 KB),
  `Localization/` (14 languages), `OnDeviceAssets/index.json`.

## First-party modules (30 Craft-prefixed bundles in Contents/Resources)

Craft.AIChat (+ `Craft.AIChat.InteractiveWidgets` — newest), Craft.AppShell,
Craft.AppLoginViews, Craft.Audio, Craft.BlockEditor,
Craft.BlockDetailsScreenComponents, Craft.CalendarUI, Craft.CreateScreen,
Craft.Data.API, Craft.DocxExport, Craft.Emoji, Craft.ImagineUI,
Craft.InsertPanel, Craft.MacFormatPopover, Craft.ObjectsUI, Craft.RemindersUI,
Craft.SettingsPage, Craft.SharePageAnalytics, Craft.SharePanel,
Craft.SpaceAvatarGenerator, Craft.TagsUI, Craft.TasksUI, Craft.ThemeUI,
Craft.TrialPaywall, Craft.UICore, Craft.TreeSitterLanguages, CraftAgent,
CraftCodeEditor, CraftSubscriptionFlows, AppKitGlue.

Full symbol counts per module: `docs/spec/symbols.md`.

## Dependencies (from binary strings)

| Dependency | Role in Craft |
|---|---|
| **Realm** | primary persistence (`LukiMain_*.realm`); 2,030 realm string hits |
| **Telegraph** | Vapor's HTTP/WebSocket lib → Vapor backend (server is a black box) |
| **Starscream** | WebSocket client (collab/sync) |
| **swift-transformers** (Tokenizers, TensorUtils) | on-device AI (Craft Agents / Imagine) |
| **RevenueCat** | subscriptions (Setapp/IAP) |
| Alamofire, AppAuth, GoogleSignIn | HTTP, OAuth, Google |
| Amplitude, Sentry | analytics, crash reporting |
| Yams, Defaults, Atomics, ZIPFoundation | YAML, prefs, atomics, zip |
| SVGKit, Runestone, tree-sitter | rendering/editing |
| CocoaLumberjack | logging |

## Storage layout (container)

```
LukiMain_{spaceId}_{deviceId}.realm      primary store (4.7 MB here; 52 MB in
                                         the craft-cli author's main space)
Search/SearchIndex_{spaceId}.sqlite      derived FTS5 search index (+ .version)
PlainTextSearch/document_{id}.json       derived per-doc full text + markdown
Tags/ TagRules/ CollaboratorsCache/      tag stats, regex tag rules, collaborators
CraftAgentThreads/                       AI assistant threads
DocumentTemplates/ Localization/         templates, 14 languages
NotificationInbox/ Reminders/            tasks w/ deadlines + deeplinks
QuickSearch/ ThemePresets/               icon stats, themes
UserKeyValueStore/ Logs/                 per-space settings, app logs
```

Realm = full block tree + hierarchy + styles + sync state. SQLite/JSON are
**derived** indexes lagging ~1 s (craft-cli measured: local reads ~1 ms vs
API writes ~500 ms+). Details: `docs/spec/data-model.md`.

## Server side

Vapor (Swift) behind `open.craft.do` / REST API + MCP (`connect.craft.do`).
Not needed for LEON: the REST block-JSON schema is the contract, and the local
stores carry the full document model.

## reference difficulty ranking (feasibility verdict)

| Layer | Solved | Notes |
|---|---|---|
| Data / persistence | ~90% | Realm classes + FTS5 + PlainTextSearch schemas documented |
| Interfaces (API/MCP/URL schemes) | high | public docs + craft-cli OpenAPI types |
| Code structure | med-high | unstripped symbols, 30 module bundles |
| Document/editor model | medium | block JSON schema known; editor internals opaque |
| Renderer/typography | **hardest** | custom Metal engine, zero public docs |
| Sync/collab | partial | Telegraph/Starscream present; protocol opaque |
