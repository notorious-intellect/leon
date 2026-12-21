#!/usr/bin/env python3
"""Looker review v7: score every .feature entry (doc + carry-over) and enrich
the v4 arch-wave placeholders (FEAT-40..59, CMP-55..66, BEH-06..08) whose
design/appearance were stubs like 'None.' / 'Shimmer placeholder.'
Run: python3 scripts/looker-review.py  (from repo root)
"""
import json, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cat = json.load(open(f"{ROOT}/.features/catalog.json"))
E = cat["entries"]

ENRICH = {
 # code: (design, appearance)
 "FEAT-40": ("CraftRestorationService restores window/tab state on relaunch (arch-doc Layer 1, CraftAppShell 856 fn). Leon: App.tsx tab model + localStorage persistence; restoration is a desktop-shell wave — no window/tab state survives reload yet.", "Craft: native window restoration, tabs return in place. Leon: single-window web shell, tabs reset on reload; no restored-window chrome."),
 "FEAT-41": ("Delta-sync over SocketIO + REST: DataTransaction / ResyncTransaction / LukiSyncOperation, LukiSyncClient (48+5 fn). Leon: .env-wired REST consumption only; no transaction/resync engine, no offline queue.", "Craft: sync badge + silent delta sync. Leon: no sync indicator, no resync spinner; state is local until the sync client lands."),
 "FEAT-42": ("BlockConflictResolver + TableConflictResolutionContext resolve concurrent edits on shared blocks/tables (arch-doc Layer 2). Leon: last-write-wins local state; no conflict context, no resolver surface.", "Craft: conflict resolved silently or via picker. Leon: none — concurrent edits overwrite with no UI."),
 "FEAT-43": ("UserSubscriptionManager bridges RevenueCat (arch-doc Layer 2) — tier gates, restore purchases. Leon: no subscription surface; all features ungated, no RevenueCat bridge.", "Craft: paywall + tier badges. Leon: no paywall, no tier badge; free-everything by accident, not design."),
 "FEAT-44": ("PermissionsAPI: DocumentAccessRequest / Permission / PermissionsResult govern who can view/edit (arch-doc Layer 2). Leon: local-only docs; no request/grant flow, no role picker.", "Craft: share sheet with roles + request banner. Leon: publish toggle only; no permission UI."),
 "FEAT-45": ("CraftFileUpload task scheduler: offline upload queue, resumable, scheduled retries (arch-doc Layer 2). Leon: direct upload on drop; no queue, no retry schedule, no offline deferral.", "Craft: queued uploads drain in background. Leon: upload blocks the editor; failure = lost file."),
 "FEAT-46": ("LukiSpellChecking + CBE_TextView SpellCheck layer (arch-doc Layers 1/3). Leon: browser spellcheck only; no in-editor squiggles, no dictionary service.", "Craft: red squiggles under text, language-aware. Leon: OS/browser default; no Craft-style underline rendering."),
 "FEAT-47": ("CraftTableFormula: parse result/context pool evaluates table formulas (arch-doc Layer 3). Leon: static table cells; no formula parser, no context pool.", "Craft: live formula results in cells. Leon: literal text only."),
 "FEAT-48": ("CraftAgent model stack with fallback: AIModel + ModelFallbackResolver (13 fn), AFMService (Apple Foundation Models), MLXService (18 fn, local MLX), OpenAIOAuthService (9 fn), GPT_Tokenizer (arch-doc Layer 4). Leon: single-model .env key; no fallback chain, no on-device models.", "Craft: model picker with fallback badge. Leon: one hidden model; failure = dead chat."),
 "FEAT-49": ("CraftAgentThreadModel/Storage + fetchThreads / loadPreviousThread / appendToCurrentThread / clearThread (arch-doc Layer 4). Leon: ephemeral chat; threads do not persist across reload.", "Craft: thread list, background-generation dots. Leon: chat resets; no thread UI."),
 "FEAT-50": ("CraftAgent tool registry: ToolBase/ToolDefinition + 20+ tools (GetBlocks, EditDocument, MoveBlocks, CreateDailyNote, SpaceListTasks...) (arch-doc Layer 4). Leon: chat is text-only; agent cannot act on docs.", "Craft: tool-call rows in chat. Leon: plain bubbles; no tool execution surface."),
 "FEAT-51": ("Saved prompts panel in CraftAIChat (arch-doc Layer 5). Leon: no saved-prompt store or panel.", "Craft: prompt library beside chat. Leon: none."),
 "FEAT-52": ("CraftSharePageAnalytics: share-page views tracked server-side (arch-doc Layer 5). Leon: no analytics beacon; publish is static.", "Craft: view counts on share pages. Leon: no counter, no beacon."),
 "FEAT-53": ("PageCoverImageAIService + UnsplashService (CraftAIAssistant, arch-doc Layer 6). Leon: cover = user-picked image only; no AI/Unsplash generation.", "Craft: one-click AI cover. Leon: manual picker only."),
 "FEAT-54": ("Drawing/ink surface: sketch strokes, shape recognition, Apple Pencil input (help: Drawings). Leon: text-only canvas; no ink layer, no recognizer, no pencil hit-testing.", "Craft: hand-drawn strokes auto-recognised into shapes. Leon: no canvas ink at all."),
 "FEAT-55": ("LeonAudio module: audio blocks, playback, voice memos (arch-doc Layer 6). Leon: no audio block type; media family is image/video/file only.", "Craft: inline audio player block. Leon: audio = file attachment, no player."),
 "FEAT-56": ("Trash & recovery: deleted docs land in trash, restorable (help: Recovering Deleted Content). Leon: trashIds exists in App.tsx but no trash view, no restore UI, no retention timer.", "Craft: Trash sidebar section + restore. Leon: invisible trashIds; delete = gone."),
 "FEAT-57": ("Share extension + EmailTemplate.html/Pro + email.js web-layer assets (arch-doc blueprint item 7). Leon: web-only share; no iOS share extension, no email templates.", "Craft: system share sheet + branded emails. Leon: copy-link only."),
 "FEAT-58": ("Image Playground: AI image generation inside Craft (help: Image Playground). Leon: no AI image surface; covers are user uploads.", "Craft: generate images in-doc. Leon: none."),
 "FEAT-59": ("WorkflowLink management: MCP/REST API keys, CRUD results (arch-doc Layer 2). Leon: .env consumption at build time; no management panel, no key CRUD.", "Craft: Connections settings panel. Leon: invisible .env; no UI."),
 "CMP-55": ("DropPlaceholderView in CBE_BlockContainerView (arch-doc Layer 3). Leon: drag shows cursor only; no placeholder slot, no insertion affordance.", "Craft: gap opens, placeholder bar. Leon: blocks jump; no target preview."),
 "CMP-56": ("MultiBlockDecoration Focus/Block views: multi-select highlight + focus ring (arch-doc Layer 3). Leon: single-block selection only; no decoration layer.", "Craft: selected blocks glow as a group. Leon: lone selection; no group focus."),
 "CMP-57": ("CBE_LineBlock: line/divider block type (arch-doc Layer 3, P3-covered). Leon: hr element only; no line-block model, no style variants.", "Craft: styled line block. Leon: plain <hr>."),
 "CMP-58": ("CraftAIChat shimmer status view (arch-doc Layer 5). Leon: static 'Thinking…' text; no shimmer gradient.", "Craft: animated shimmer while generating. Leon: flat text."),
 "CMP-59": ("CraftAIChat collapsible panels: context search, slash-command, saved-prompt panels (arch-doc Layer 5). Leon: chat is a plain column; no collapsible side panels.", "Craft: panels slide beside chat. Leon: none."),
 "CMP-60": ("CraftAIChat context search panel (arch-doc Layer 5). Leon: no context picker; agent sees current doc only.", "Craft: searchable context drawer. Leon: none."),
 "CMP-61": ("Bottom sheet presentation (iOS). Leon: web modal; no sheet, no grabber, no snap points.", "Craft: sheet slides from bottom. Leon: centred dialog."),
 "CMP-62": ("Liquid-glass selection magnifier: bubbles over selection (arch-doc Layer 5). Leon: no magnifier; selection is plain highlight.", "Craft: glass bubbles enlarge text. Leon: none."),
 "CMP-63": ("CraftEmoji picker: emoji-code completion (arch-doc Layer 6). Leon: system emoji input only; no picker, no :code: completion.", "Craft: emoji grid + :code: autocomplete. Leon: type it yourself."),
 "CMP-64": ("Google Maps embed block (help: Maps embed). Leon: rich link preview only; no iframe map, no pin.", "Craft: live interactive map. Leon: static link card."),
 "CMP-65": ("CraftBottomNavigatorTabBar (arch-doc Layer 1). Leon: web top nav; no bottom navigator.", "Craft: bottom tab bar on iPad/iPhone. Leon: none (platform-na)."),
 "CMP-66": ("Sub/superscript marks in CBE_TextView (help: Subscripts and Superscripts). Leon: BlockView has no sub/sup mark; grep returns zero hits.", "Craft: H₂O / x² inline. Leon: plain text."),
 "BEH-06": ("Nav transitions: matched-geometry page expand (spring .35/.85). Leon: instant region swap; no geometry morph.", "Craft: springy expand. Leon: cut."),
 "BEH-07": ("Touch/press pipeline: LukiApplication sendEvent, pressesBegan/Ended/Cancelled (arch-doc Layer 1). Leon: mouse + drag only; no touch receiver registry.", "Craft: press phases drive UI. Leon: click only."),
 "BEH-08": ("Rectangle selection: RectangleSelectionView marquee (arch-doc Layer 3). Leon: no marquee; click-drag selects text only.", "Craft: drag rectangle to multi-select blocks. Leon: none."),
}
for e in E:
    if e["code"] in ENRICH:
        e["design"], e["appearance"] = ENRICH[e["code"]]

SPEC = re.compile(r"[A-Z][A-Za-z]{3,}(?:[A-Z][a-z]+)+|apps/|\.tsx|:\d+|\b\d{2,}\b|TreeSitter|Realm|SocketIO|MLX|AFM", )
def field_score(s):
    n = len(s or "")
    return 20 if n >= 120 else 15 if n >= 80 else 10 if n >= 50 else 5 if n >= 25 else 2
def score(e):
    own = [field_score(e.get(f,"")) for f in ("function","design","appearance","location")]
    doc = round(0.7 * (sum(own)/80*100) + 15 * (1 if SPEC.search(" ".join(e.get(f,"") for f in ("function","design","appearance"))) else 0) + 10 * (1 if e.get("sources") else 0) + 5 * (1 if len(e.get("motion","")) > 80 else 0))
    r = e.get("review") or {}
    carry = round(40 * (1 if e.get("leon") else 0) + 20 * (1 if r.get("item") or r.get("connections") else 0) + 20 * (1 if (e.get("journey") or e.get("verify")) else 0) + 20 * (sum(1 for k in ("function","design","appearance","connections","location") if r.get(k))/5))
    return max(0,min(100,doc)), max(0,min(100,carry))

for e in E:
    e["docScore"], e["carryScore"] = score(e)
    e["rating"] = round((e["docScore"] + e["carryScore"])/2)

cat["notes"] += " v7 — Looker review (2026-12-21): docScore = Craft-fidelity of entry (field depth + specificity + sources + motion evidence); carryScore = leon carry-over (citation + derived status + journey/verify coverage + 5/5 review). Enriched FEAT-40..59, CMP-55..66, BEH-06..08 design/appearance from craft-architecture.md. See reviews/2026-12-21-looker-review.md."
json.dump(cat, open(f"{ROOT}/.features/catalog.json","w"), indent=2, ensure_ascii=False)
print(f"scored {len(E)} · doc>=90: {sum(1 for e in E if e['docScore']>=90)} · carry>=90: {sum(1 for e in E if e['carryScore']>=90)} · rating>=90: {sum(1 for e in E if e['rating']>=90)}")
for e in sorted(E, key=lambda x: x["rating"])[:12]: print(" LOW", e["code"], e["rating"], e["docScore"], e["carryScore"], e["status"])
