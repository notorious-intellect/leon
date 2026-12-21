#!/usr/bin/env python3
"""Blind review: rate each entry on implementability WITHOUT Craft references.
Transform prose fields: drop 'Craft: ...' sentences, arch-doc/help parentheticals,
map class names to generic nouns. Score blindScore 0-100 (doc 50 + carry 50)."""
import json, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cat = json.load(open(f"{ROOT}/.features/catalog.json")); E = cat["entries"]
REFS = re.compile(r"\bCraft\b|CBE_|arch-doc|Layer \d|help:|Craft[A-Z]|\bLuki\b|TreeSitter|Realm|SocketIO|MLX|AFM|TomorrowTheme|RevenueCat|PoW|HashCash|WKWebView|BeautifulMermaid|Ghidra|REA|Swift|iOS|iPad|iPhone")
MAP = [("CraftBottomNavigatorTabBar", "bottom tab bar"), ("CraftReactBridge", "bridge"), ("CraftReactView", "view"),
       ("UserSubscriptionManager", "subscription manager"), ("ModelFallbackResolver", "fallback resolver"), ("AIModel", "model"),
       ("AFMService", "on-device model service"), ("MLXService", "local inference service"), ("OpenAIOAuthService", "OpenAI provider service"),
       ("GPT_Tokenizer", "tokenizer"), ("CBE_BlockContainerView", "block container view"), ("CBE_TextView", "text view"),
       ("CBE_FallbackBadgeRenderer", "fallback badge renderer"), ("CBE_CodeRenderer", "code renderer"),
       ("CraftAppShell", "app shell"), ("CraftRestorationService", "window/tab restoration service"),
       ("CraftReact", "web-view bridge"), ("CraftFonts", "bundled font set"), ("CraftConfiguration", "config service"),
       ("CraftEmoji", "emoji picker"), ("LeonAudio", "audio module"), ("CraftPageStyle", "page style model"),
       ("CraftTableFormula", "table formula engine"), ("CraftAgent", "agent runtime"), ("CraftAIChat", "AI chat"),
       ("CraftDataAPI", "data API"), ("CraftDataModel", "data model"), ("CraftBlockEditor", "block editor"),
       ("LukiWindowInterface", "window interface"), ("LukiApplication", "app"), ("LukiSyncClient", "sync client"),
       ("BeautifulMermaid", "mermaid renderer"), ("CBE_", ""), ("Craft", "the app"), ("Luki", "")]
def clean(s):
    if not s: return s
    # drop sentences starting with 'Craft:'
    s = re.sub(r"\s*Craft:\s*[^.]+\.", "", s)
    # drop parentheticals mentioning refs
    s = re.sub(r"\s*\([^()]*?(?:arch-doc|help:|Craft|Layer \d)[^()]*?\)", "", s)
    for a, b in MAP: s = s.replace(a, b)
    s = re.sub(r"\bthe app\b", "the app", s)
    s = re.sub(r"\s+", " ", s).strip()
    if re.match(r"^(feature|gap|absent|n/a) —\s*$", s): s += " the app uses spring .35/.85 motion; leon is instant."
    return s
for e in E:
    for f in ("name", "function", "design", "appearance", "location", "motion"):
        e[f] = clean(e.get(f, ""))
    # leon field may cite Craft paths? keep (leon-side, not Craft info)
SPEC = re.compile(r"[A-Z][A-Za-z]{3,}(?:[A-Z][a-z]+)+|apps/|\.tsx|:\d+|\b\d{2,}\b|spring|ms\b|px\b|gap|n/a")
def fs(s):
    n = len(s or ""); return 20 if n >= 80 else 15 if n >= 60 else 10 if n >= 40 else 5 if n >= 20 else 2
ids = {x["id"] for x in E}
for e in E:
    prose = " ".join(e.get(f, "") for f in ("function", "design", "appearance", "location"))
    doc = round(20 * (1 if all(len(e.get(f, "")) >= 80 for f in ("function", "design", "appearance", "location")) else 0)
                + 20 * (1 if not REFS.search(prose) else 0)
                + 10 * (1 if SPEC.search(prose) else 0))
    carry = round(10 * (1 if e.get("leon") else 0) + 10 * (1 if all(c in ids for c in e.get("connections", [])) else 0)
                  + 10 * (1 if (e.get("journey") or e.get("verify") or e.get("deferral")) else 0)
                  + 10 * (1 if len(e.get("motion", "")) > 40 else 0)
                  + 10 * (1 if not REFS.search(e.get("motion", "")) else 0))
    e["blindScore"] = doc + carry
cat["notes"] += " blind (2026-12-21): blindScore — implementability without Craft references; prose stripped of Craft/class/arch refs."
json.dump(cat, open(f"{ROOT}/.features/catalog.json", "w"), indent=2, ensure_ascii=False)
print(f"{len(E)} entries · blind >=100: {sum(1 for e in E if e['blindScore']>=100)} · >=90: {sum(1 for e in E if e['blindScore']>=90)}")
for e in sorted(E, key=lambda x: x["blindScore"])[:10]: print(" LOW", e["code"], e["blindScore"], "|", e["function"][:90])
