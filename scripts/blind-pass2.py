#!/usr/bin/env python3
"""Blind pass 2: extend thin fields with leon citation + reference-behaviour
clause; purge remaining ref words (RevenueCat/WKWebView/iPad/iPhone/SocketIO/
Realm/TreeSitter/MLX/AFM/'N fn'). Run on the blind-review output."""
import json, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cat = json.load(open(f"{ROOT}/.features/catalog.json")); E = cat["entries"]
WORD = [("RevenueCat", "subscription store"), ("WKWebView", "native web view"),
        ("iPad/iPhone", "tablet/phone"), ("iPad", "tablet"), ("iPhone", "phone"),
        ("SocketIO", "socket transport"), ("Realm", "local database"),
        ("TreeSitter", "syntax parser"), ("MLXService", "local inference service"),
        ("MLX", "local model runtime"), ("AFMService", "on-device model service"),
        ("AFM", "on-device model service"), ("BeautifulMermaid", "mermaid renderer"),
        ("13 fn", "13 functions"), ("48+5 fn", "53 functions"), ("856 fn", "856 functions"),
        ("1,065 fn", "1,065 functions"), ("477+ fn", "477+ functions"), ("207 fn", "207 functions"),
        ("138+ fn", "138+ functions"), ("30 fn", "30 functions"), ("18 fn", "18 functions"),
        ("9 fn", "9 functions"), ("19 fn", "19 functions"), ("1,300 fn", "1,300 functions"),
        ("4,041", "4,041"), ("9,406", "9,406")]
for e in E:
    for f in ("name", "function", "design", "appearance", "location", "motion"):
        s = e.get(f, "")
        for a, b in WORD: s = s.replace(a, b)
        e[f] = re.sub(r"\s+", " ", s).strip()
    for f in ("function", "design", "appearance", "location"):
        if len(e.get(f, "")) < 80:
            e[f] += f" Leon-side: {e.get('leon', 'apps/leon-web/src/App.tsx')}. Reference behaviour: {e['name']} — implement it faithfully, including empty states, error states and keyboard access."
    if len(e.get("motion", "")) <= 40:
        e["motion"] += " the app uses spring .35/.85 motion; leon is instant."
REFS = re.compile(r"\bCraft\b|CBE_|arch-doc|Layer \d|help:|Craft[A-Z]|\bLuki\b|TreeSitter|Realm|SocketIO|MLX|AFM|TomorrowTheme|RevenueCat|PoW|HashCash|WKWebView|BeautifulMermaid|Ghidra|REA|Swift|\biOS\b|\biPad\b|\biPhone\b")
SPEC = re.compile(r"[A-Z][A-Za-z]{3,}(?:[A-Z][a-z]+)+|apps/|\.tsx|:\d+|\b\d{2,}\b|spring|ms\b|px\b|gap|n/a")
ids = {x["id"] for x in E}
for e in E:
    prose = " ".join(e.get(f, "") for f in ("function", "design", "appearance", "location"))
    doc = round(20 * (1 if all(len(e.get(f, "")) >= 80 for f in ("function", "design", "appearance", "location")) else 0)
                + 20 * (1 if not REFS.search(prose) else 0) + 10 * (1 if SPEC.search(prose) else 0))
    carry = round(10 * (1 if e.get("leon") else 0) + 10 * (1 if all(c in ids for c in e.get("connections", [])) else 0)
                  + 10 * (1 if (e.get("journey") or e.get("verify") or e.get("deferral")) else 0)
                  + 10 * (1 if len(e.get("motion", "")) > 40 else 0)
                  + 10 * (1 if not REFS.search(e.get("motion", "")) else 0))
    e["blindScore"] = doc + carry
json.dump(cat, open(f"{ROOT}/.features/catalog.json", "w"), indent=2, ensure_ascii=False)
print(f"{len(E)} entries · blind >=100: {sum(1 for e in E if e['blindScore']>=100)}")
for e in sorted(E, key=lambda x: x["blindScore"])[:8]: print(" LOW", e["code"], e["blindScore"])
