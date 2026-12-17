# Craft Docs — symbol & module map (reference findings)

Method: `strings -n 8` over the 298 MB universal binary → parse Swift-mangled
references (`$s<digitLen><ModuleName>…`) → count module prefixes → demangle
samples with `swift-demangle`. `nm` times out (>180 s) on this binary, so this
is a strings-first proxy: **a lower bound** on real symbol counts.

**Stats:** 1,532 first-party mangled references across **52 Craft modules**; 95 distinct modules total (arm64 slice has 176,014 symbols; strtab 10.6 MB; unstripped).

## First-party Craft modules (by mangled-reference count)

| refs | module | role |
|---:|---|---|
| 438 | `Craft` | main app target ( umbrella symbols ) |
| 140 | `CraftDataAPI` | REST/MCP API client |
| 122 | `CraftUICore` | shared UI primitives |
| 90 | `CraftDataModel` | persistence models (Realm-adjacent) |
| 86 | `CraftObjectsUI` | collections / databases UI |
| 66 | `CraftSharePanel` | share + collaborate panel |
| 60 | `CraftThemeUI` | theming |
| 54 | `CraftAppShell` | navigation / app shell |
| 52 | `CraftAIChat` | AI assistant chat |
| 34 | `CraftBlockEditor` | the block editor |
| 32 | `CraftTasksUI` | tasks UI |
| 24 | `CraftSettingsPage` | settings |
| 24 | `CraftCardStyle` | card/page styling |
| 22 | `CraftSharePageAnalytics` | share-page analytics |
| 22 | `CraftSubscriptionFlows` | RevenueCat/IAP flows |
| 20 | `CraftInsertPanel` | insert (slash) panel |
| 20 | `CraftCalendarUI` | calendar / date UI |
| 20 | `CraftAgent` | Craft Agents integration |
| 18 | `CraftUtilities` | utilities |
| 14 | `CraftTrialPaywall` | trial paywall |
| 12 | `CraftMacFormatPopover` | Mac format popover |
| 10 | `CraftTagsUI` | tags UI |
| 10 | `CraftImportBridge` | import pipeline (docx/md/html bridging) |
| 8 | `CraftQuickEntryUI` | quick entry |
| 8 | `CraftRemindersUI` | reminders UI |
| 8 | `CraftNotificationsInbox` | notification inbox |
| 8 | `CraftTableFormulaPicker` | table formula picker |
| 8 | `CraftImagePicker` | image picker |
| 8 | `CraftAIChatInteractiveWidgets` | AI chat interactive widgets (newest) |
| 6 | `CraftDataModelBlock` | block model specifically |
| 6 | `CraftAuthorisation` |  |
| 6 | `CraftDataModelCommon` |  |
| 6 | `CraftEmoji` |  |
| 6 | `CraftColorPicker` |  |
| 6 | `CraftImagineUI` |  |
| 6 | `CraftCodeEditor` |  |
| 6 | `CraftCreateScreen` |  |
| 4 | `CraftMarkdown` |  |
| 4 | `CraftMicroServicesModel` |  |
| 4 | `CraftImageEditor` |  |
| 4 | `CraftTeamFlows` |  |
| 4 | `CraftReact` |  |
| 4 | `CraftBlockDetailsScreenComponents` |  |
| 4 | `CraftAppLoginViews` |  |
| 4 | `CraftAIAssistant` |  |
| 2 | `CraftHTMLToMarkdown` |  |
| 2 | `CraftConfiguration` |  |
| 2 | `CraftMicroServicesData` |  |
| 2 | `CraftMicroServices` |  |
| 2 | `CraftTreeView` |  |
| 2 | `CraftImportExportCommonBridge` |  |
| 2 | `CraftSpaceAvatarGenerator` |  |

## Dependency modules (mangled-reference counts)

| refs | module | role |
|---:|---|---|
| 240 | `RevenueCat` | subscriptions/IAP |
| 54 | `Alamofire` | HTTP client |
| 50 | `Runestone` | source-code editor |
| 40 | `Starscream` | WebSocket client (sync/collab) |
| 34 | `Sentry` | crash reporting |
| 32 | `Telegraph` | Vapor HTTP/WS lib → Vapor backend |
| 26 | `Defaults` | preferences |
| 24 | `Yams` | YAML |
| 18 | `Atomics` | atomics |
| 18 | `Combine` | reactive |
| 14 | `Tokenizers` | swift-transformers (on-device AI) |
| 12 | `UnsplashPhotoPicker` | cover images |
| 12 | `SwiftUI` | UI framework |
| 12 | `Foundation` | stdlib |
| 4 | `ZIPFoundation` | zip |
| 2 | `TensorUtils` | swift-transformers |
| 2 | `UIKit` | UI framework |
| 0 | `Realm` |  |
| 0 | `SVGKit` |  |
| 0 | `GoogleSignIn` |  |
| 0 | `Amplitude` |  |
| 0 | `AppAuth` |  |
| 0 | `AppAuthCore` |  |
| 0 | `CocoaLumberjack` |  |
| 0 | `TOCropViewController` |  |
| 0 | `TreeSitterLanguages` |  |

Zero-count notes: `Realm`, `Amplitude`, `AppAuth`, `SVGKit`, `GoogleSignIn`,
`CocoaLumberjack`, `TOCropViewController`, `TreeSitterLanguages` appear via
**bundle directories / plain strings**, not `$s`-mangled refs (statically
linked or ObjC-interfaced). Realm evidence: 2,030 `realm` string hits,
`LukiMain_*.realm` open in the running app (lsof), `.realm.management/` dir.

## Demangled samples (top modules)

- `Craft`: `Craft.SideNavigator_UserCollectionItemViewDelegate`
- `Craft`: `Craft.DocumentStatsContentViewDelegate`
- `Craft`: `Craft.CraftSharePanel_ExpirationDateContentViewDelegate`
- `CraftDataAPI`: `CraftDataAPI.EntityAPIResultBase`
- `CraftDataAPI`: `CraftDataAPI.BlockEntityAPIProtocol`
- `CraftDataAPI`: `CraftDataAPI.EntityAPIProtocol`
- `CraftUICore`: `CraftUICore.LukiStyleable`
- `CraftUICore`: `CraftUICore.LukiStyleableChainMember`
- `CraftUICore`: `CraftUICore.LukiTappableViewDelegate`
- `CraftDataModel`: `CraftDataModel.BlockStyleAccessor`
- `CraftDataModel`: `CraftDataModel.OptionalRawRepresentable`
- `CraftDataModel`: `CraftDataModel.FontAPIProtocol`
- `CraftObjectsUI`: `CraftObjectsUI.CO_CardCellDelegate`
- `CraftObjectsUI`: `CraftObjectsUI.CO_Gallery_SectionHeaderDelegate`
- `CraftObjectsUI`: `CraftObjectsUI.CO_Kanban_ColumnHeaderViewDelegate`
- `CraftSharePanel`: `CraftSharePanel.CSP_TopLevelSegmentedControlDelegate`
- `CraftSharePanel`: `CraftSharePanel.CSP_URLFieldWithActionDelegate`
- `CraftSharePanel`: `CraftSharePanel.CraftImaginePanel_BaseConfigViewDelegate`
- `CraftThemeUI`: `CraftThemeUI.CraftBentoBoxButtonDropDelegate`
- `CraftThemeUI`: `CraftThemeUI.CraftBentoBoxPanelContentViewDelegate`
- `CraftThemeUI`: `CraftThemeUI.CTUI_ColorPickerRowDelegate`
- `CraftAppShell`: `CraftAppShell.CraftBottomNavigatorTabBarDelegate`
- `CraftAppShell`: `CraftAppShell.CraftBottomNavigatorTabBarItemView_Delegate`
- `CraftAppShell`: `CraftAppShell.CraftDocumentSideBar_AttachmentsCollectionViewDelegateWaterfallLayout`
- `CraftAIChat`: `CraftAIChat.CraftAIChatContextViewModelDelegate`
- `CraftAIChat`: `CraftAIChat.CraftAIChatCollapsiblePanelViewDelegate`
- `CraftAIChat`: `CraftAIChat.CraftAIChatContentViewDelegate`
- `CraftBlockEditor`: `CraftBlockEditor.CraftBlockEditorAPIDelegate`
- `CraftBlockEditor`: `CraftBlockEditor.CBE_CommandDelegate`
- `CraftBlockEditor`: `CraftBlockEditor.CraftBlockEditorDelegate`

## Notable discoveries
- `CraftDataModelBlock` + `CraftDataModel` — the block/document model modules
  mirror the Realm `BlockDataModel`/`DocumentDataModel` classes.
- `CraftImportBridge` — Craft's own import pipeline (LEON's importer analog).
- `Craft.AIChat.InteractiveWidgets` bundle — newest module; Craft ships fast,
  so reference artifacts need periodic re-dumping (cheap: symbols are exposed).
- `CraftCodeEditor` + `Craft.TreeSitterLanguages` (17 language query bundles) —
  code blocks are tree-sitter highlighted.
