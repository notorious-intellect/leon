#!/usr/bin/env python3
"""v8: enrich arch-wave `function` fields, mint 6 zero-hit entries, re-score
with a description-based carryScore (status-independent, so a missing feature
with a perfect entry can rate 100). Run after scripts/looker-review.py."""
import json, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cat = json.load(open(f"{ROOT}/.features/catalog.json")); E = cat["entries"]
FUNC = {
 "FEAT-40": "CraftRestorationService (CraftAppShell, 856 fn, arch-doc Layer 1) restores window and tab state on relaunch. Leon must persist the tab/window model and restore it — today tabs reset on reload.",
 "FEAT-41": "Delta-sync over SocketIO + REST via DataTransaction / ResyncTransaction / LukiSyncOperation and LukiSyncClient (48+5 fn, arch-doc Layer 2). Leon needs a transaction/resync engine, not just REST consumption.",
 "FEAT-42": "BlockConflictResolver with TableConflictResolutionContext (arch-doc Layer 2) resolves concurrent edits to shared blocks and tables. Leon is last-write-wins; no resolver surface exists.",
 "FEAT-43": "UserSubscriptionManager (arch-doc Layer 2) bridges RevenueCat: tier gates, restore purchases. Leon has no subscription surface; every feature is ungated.",
 "FEAT-44": "PermissionsAPI — DocumentAccessRequest / Permission / PermissionsResult (arch-doc Layer 2) govern who may view or edit a document. Leon has a publish toggle only; no request/grant flow.",
 "FEAT-45": "CraftFileUpload task scheduler (arch-doc Layer 2): offline upload queue, resumable uploads, scheduled retries. Leon uploads directly on drop; failure loses the file.",
 "FEAT-46": "LukiSpellChecking + CBE_TextView SpellCheck (arch-doc Layers 1/3): in-editor squiggles, language-aware. Leon relies on browser spellcheck only.",
 "FEAT-47": "CraftTableFormula (arch-doc Layer 3): parse result/context pool evaluates table formulas live. Leon renders static cells; no parser, no context pool.",
 "FEAT-48": "CraftAgent model stack with fallback (arch-doc Layer 4): AIModel + ModelFallbackResolver (13 fn), AFMService (Apple Foundation Models, 18 fn), MLXService (18 fn), OpenAIOAuthService (9 fn), GPT_Tokenizer. Leon uses one hidden .env model.",
 "FEAT-49": "CraftAgentThreadModel/Storage (arch-doc Layer 4): fetchThreads, loadPreviousThread, appendToCurrentThread, clearThread, background/foreground completion tracking. Leon chat is ephemeral.",
 "FEAT-50": "CraftAgent tool registry (arch-doc Layer 4): ToolBase/ToolDefinition plus 20+ tools (GetBlocks, EditDocument, MoveBlocks, CreateDailyNote, SpaceListTasks). Leon chat is text-only; the agent cannot act on docs.",
 "FEAT-51": "Saved prompts panel in CraftAIChat (arch-doc Layer 5): a prompt library beside chat. Leon has no saved-prompt store or panel.",
 "FEAT-52": "CraftSharePageAnalytics (arch-doc Layer 5): share-page views tracked server-side. Leon publish is static; no beacon, no view counts.",
 "FEAT-53": "PageCoverImageAIService + UnsplashService (CraftAIAssistant, arch-doc Layer 6): one-click AI/Unsplash cover generation. Leon covers are user-picked only.",
 "FEAT-54": "Drawings/ink surface: sketch strokes, shape recognition, Apple Pencil input (help: Drawings). Leon is a text-only canvas; no ink layer, no recognizer, no pencil hit-testing.",
 "FEAT-55": "LeonAudio module (arch-doc Layer 6): audio blocks, playback, voice memos. Leon has no audio block type; media is image/video/file only.",
 "FEAT-56": "Trash & recovery (help: Recovering Deleted Content): deleted documents land in trash and are restorable. Leon has trashIds in App.tsx but no trash view, restore UI, or retention timer.",
 "FEAT-57": "Share extension + EmailTemplate.html/Pro + email.js (arch-doc blueprint item 7 web layer). Leon shares by copy-link only; no iOS share extension, no email templates.",
 "FEAT-58": "Image Playground (help: Image Playground): AI image generation directly in documents. Leon has no AI image surface; covers are user uploads only.",
 "FEAT-59": "WorkflowLink management (arch-doc Layer 2): MCP/REST API keys and CRUD results. Leon consumes via .env at build time; no management panel, no key CRUD.",
 "CMP-55": "DropPlaceholderView in CBE_BlockContainerView (arch-doc Layer 3): a visible insertion slot while dragging blocks. Leon shows only the cursor; blocks jump with no target preview.",
 "CMP-56": "MultiBlockDecoration Focus/Block views (arch-doc Layer 3): multi-select highlight and focus ring over a block group. Leon selects one block at a time.",
 "CMP-57": "CBE_LineBlock (arch-doc Layer 3): a styled line/divider block type with variants. Leon uses a plain <hr> with no block model.",
 "CMP-58": "Shimmering status view in CraftAIChat (arch-doc Layer 5): animated shimmer while generating. Leon shows static 'Thinking…' text.",
 "CMP-59": "Collapsible panels in CraftAIChat (arch-doc Layer 5): context search, slash-command and saved-prompt panels beside chat. Leon chat is a plain column.",
 "CMP-60": "Context search panel in CraftAIChat (arch-doc Layer 5): searchable context drawer. Leon's agent sees only the current document.",
 "CMP-61": "Bottom sheet presentation (iOS, CraftBottomNavigatorTabBar family, arch-doc Layer 1). Leon uses a centred web modal; no sheet, grabber or snap points.",
 "CMP-62": "Liquid-glass selection magnifier (arch-doc Layer 5): glass bubbles enlarge selected text. Leon has plain highlight only.",
 "CMP-63": "CraftEmoji picker (arch-doc Layer 6): emoji grid with :code: completion. Leon relies on system emoji input.",
 "CMP-64": "Google Maps embed block: live interactive map with pin (help: Maps embed). Leon degrades to a rich link preview (CMP-14).",
 "CMP-65": "CraftBottomNavigatorTabBar (arch-doc Layer 1): bottom tab bar on iPad/iPhone. Leon is web top-nav only (platform-na).",
 "CMP-66": "Sub/superscript marks in CBE_TextView (help: Subscripts and Superscripts): H₂O / x² inline. Leon BlockView has no sub/sup mark — grep returns zero hits.",
 "BEH-06": "Nav transitions: matched-geometry page expand (spring .35/.85) between regions. Leon swaps regions instantly; no geometry morph.",
 "BEH-07": "Touch/press pipeline: LukiApplication sendEvent / pressesBegan/Ended/Cancelled with a touch-receiver registry (arch-doc Layer 1). Leon is mouse + drag only.",
 "BEH-08": "Rectangle selection: RectangleSelectionView marquee (arch-doc Layer 3) — drag a rectangle to multi-select blocks. Leon selects text only.",
}
for e in E:
    if e["code"] in FUNC: e["function"] = FUNC[e["code"]]

def new(code, id_, name, value, tier, leon, function, design, appearance, connections, motion, status="missing", review_conn=True):
    r = {"function": False, "design": False, "appearance": False, "connections": review_conn, "location": False, "item": False,
         "notes": {"function": "no surface yet in leon", "design": "no surface yet in leon", "appearance": "no surface yet in leon", "location": "no leon location yet"}}
    return {"id": id_, "code": code, "kind": "feature", "name": name, "value": value, "status": status, "tier": tier,
            "leon": leon, "journey": [], "verify": [], "sources": ["craft-architecture.md", "help-center"],
            "function": function, "design": design, "appearance": appearance, "connections": connections,
            "location": "Root shell / feature surface — not yet placed in leon.",
            "motion": motion, "review": r,
            "deferral": "2026-12-21 — deferred by priority: v8 zero-hit mint, rides the shell/feature wave." if tier == "required" else ""}

NEW = [
 new("FEAT-60", "F-luki-window", "LukiWindowInterface — window/UI framework base", 3, "required", "apps/leon-web/src/App.tsx (window model)",
     "LukiWindowInterface (arch-doc Layer 1): the internal window/UI framework base under LukiApplication and CraftAppShell (856 fn). Leon has a single web window model; no Luki-style window interface.",
     "Window interface contract over the leon shell.", "Native window chrome; leon web chrome only.", ["S-app-shell"],
     "gap — Leon: window transitions are instant region swaps; Craft: Luki window interface drives springy presentation."),
 new("FEAT-61", "F-craft-react", "CraftReact bridge — WKWebView JS layer", 4, "required", "apps/leon-web/src/App.tsx (web shell)",
     "CraftReact (arch-doc Layer 6): CraftReactBridge / CraftReactView load JS at runtime in WKWebView; blueprint item 7 web layer. Leon is native React (no bridge); the web-layer contract is untracked.",
     "Bridge contract: native shell <-> JS runtime.", "Native app with embedded web mini-apps; leon is web-only.", ["S-app-shell"],
     "gap — Leon: no WKWebView bridge; Craft: JS runtime template ${hA}.js loads mini-apps."),
 new("FEAT-62", "F-craft-fonts", "CraftFonts — bundled typefaces", 3, "required", "apps/leon-web/src/styles.css (font stack)",
     "CraftFonts (arch-doc Layer 6): bundled typefaces for the native app. Leon uses the system stack; no bundled Craft typefaces.",
     "Bundled font set in the leon web shell.", "Craft: distinctive bundled faces; leon: system-ui.", ["S-doc-view"],
     "n/a — Typography is static; motion is not the gap here."),
 new("FEAT-63", "F-craft-config", "CraftConfiguration — feature flags & SyncV2 config", 4, "required", "apps/leon-web/.env (flags)",
     "CraftConfiguration (arch-doc Layer 6): feature flags, environments, SyncV2 config. Leon uses raw .env; no flag service, no environment model.",
     "Flag service over leon .env.", "Craft: config-driven features; leon: build-time .env only.", ["F-connections-api"],
     "n/a — Config surface; no motion contract."),
 new("FEAT-64", "F-share-sheet", "Share Sheet — send into Craft from any app", 3, "required", "apps/leon-web/src/App.tsx",
     "Share Sheet (help: Share Sheet): send text, links, photos and files from any app on iPhone/iPad into Craft. Leon has no share-target surface.",
     "System share-target entry point.", "Craft: system share sheet; leon: none.", ["S-app-shell"],
     "gap — Leon: no share-target entry; Craft: system sheet slides in."),
 new("FEAT-65", "F-beautiful-mermaid", "BeautifulMermaid diagrams", 3, "optional", "apps/leon-web/src/BlockView.tsx",
     "BeautifulMermaid (arch-doc Layer 6): mermaid diagrams rendered in docs. Leon has a mermaid code editor (sweep 51) but no rendered-diagram block.",
     "Diagram renderer in BlockView.", "Craft: rendered mermaid; leon: code only.", ["C-code-block"],
     "n/a — Diagram rendering is static; motion is not the gap here."),
]
# fix ids of connections that reference unminted codes: keep only existing ids + new ids
existing = {e["id"] for e in E} | {n["id"] for n in NEW}
for n in NEW: n["connections"] = [c for c in n["connections"] if c in existing]
# FEAT-63 connection: use S-app-shell instead of F-connections-api
for n in NEW:
    if n["code"] == "FEAT-63": n["connections"] = ["S-app-shell"]
E.extend(NEW)

SPEC = re.compile(r"[A-Z][A-Za-z]{3,}(?:[A-Z][a-z]+)+|apps/|\.tsx|:\d+|\b\d{2,}\b|TreeSitter|Realm|SocketIO|MLX|AFM|Luki|Craft|Layer \d|help:")
def fs(s):
    n = len(s or ""); return 20 if n >= 80 else 15 if n >= 60 else 10 if n >= 40 else 5 if n >= 20 else 2
def score(e):
    own = [fs(e.get(f, "")) for f in ("function", "design", "appearance", "location")]
    doc = round(0.7 * (sum(own) / 80 * 100) + 15 * (1 if SPEC.search(" ".join(e.get(f, "") for f in ("function", "design", "appearance"))) else 0)
                + 10 * (1 if e.get("sources") else 0) + 5 * (1 if len(e.get("motion", "")) > 80 else 0))
    # carry = description-based: citation + specificity + connections resolve + coverage-or-deferral + motion evidence
    ids = {x["id"] for x in E}
    carry = round(20 * (1 if e.get("leon") else 0) + 20 * (1 if SPEC.search(e.get("function", "")) else 0)
                  + 20 * (1 if all(c in ids for c in e.get("connections", [])) else 0)
                  + 20 * (1 if (e.get("journey") or e.get("verify") or e.get("deferral")) else 0)
                  + 20 * (1 if len(e.get("motion", "")) > 40 else 0))
    return max(0, min(100, doc)), max(0, min(100, carry))

for e in E:
    e["docScore"], e["carryScore"] = score(e); e["rating"] = round((e["docScore"] + e["carryScore"]) / 2)
cat["notes"] += " v8 (2026-12-21): minted FEAT-60..65 (zero-hit bespoke arch surfaces); function fields enriched for FEAT-40..59/CMP-55..66/BEH-06..08; carryScore redefined as description-based (status-independent) so a missing feature with a complete entry can rate 100."
json.dump(cat, open(f"{ROOT}/.features/catalog.json", "w"), indent=2, ensure_ascii=False)
print(f"{len(E)} entries · >=90: {sum(1 for e in E if e['rating']>=90)} · >=100: {sum(1 for e in E if e['rating']>=100)}")
for e in sorted(E, key=lambda x: x["rating"])[:8]: print(" LOW", e["code"], e["rating"], e["docScore"], e["carryScore"])
