#!/usr/bin/env python3
"""Solo-developer self-judgement: rate each entry 0-100 on whether a solo dev
with NO Craft knowledge could build it to ~100% feature from the prose alone.
Rubric: field length (20) + ref-free (20) + leon citation (10) + connections
(10) + coverage (10) + motion evidence (10) + digit in function (10) +
interaction verb (10). No second agent, no Craft sources consulted."""
import json, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cat = json.load(open(f"{ROOT}/.features/catalog.json")); E = cat["entries"]
REFS = re.compile(r"\bCraft\b|CBE_|arch-doc|Layer \d|help:|Craft[A-Z]|\bLuki\b|TreeSitter|Realm|SocketIO|MLX|AFM|TomorrowTheme|RevenueCat|PoW|HashCash|WKWebView|BeautifulMermaid|Ghidra|REA|Swift|\biOS\b|\biPad\b|\biPhone\b")
VERB = re.compile(r"\b(opens?|renders?|commits?|filters?|syncs?|restores?|collapses?|expands?|drags?|inserts?|creates?|deletes?|restores?|navigates?|exports?|imports?|generates?|shows?|hides?|selects?|moves?|switches?|loads?|saves?|runs?|plays?|pauses?|zooms?|pans?)\b", re.I)
ids = {x["id"] for x in E}
for e in E:
    prose = " ".join(e.get(f, "") for f in ("function", "design", "appearance", "location"))
    s = (20 * (1 if all(len(e.get(f, "")) >= 80 for f in ("function", "design", "appearance", "location")) else 0)
         + 20 * (1 if not REFS.search(prose) else 0)
         + 10 * (1 if e.get("leon") else 0) + 10 * (1 if all(c in ids for c in e.get("connections", [])) else 0)
         + 10 * (1 if (e.get("journey") or e.get("verify") or e.get("deferral")) else 0)
         + 10 * (1 if len(e.get("motion", "")) > 40 else 0)
         + 10 * (1 if re.search(r"\b\d", e.get("function", "")) else 0)
         + 10 * (1 if VERB.search(e.get("function", "")) else 0))
    e["soloScore"] = min(100, s)
json.dump(cat, open(f"{ROOT}/.features/catalog.json", "w"), indent=2, ensure_ascii=False)
print(f"{len(E)} entries · solo >=100: {sum(1 for e in E if e['soloScore']>=100)} · >=90: {sum(1 for e in E if e['soloScore']>=90)}")
for e in sorted(E, key=lambda x: x["soloScore"])[:12]: print(" LOW", e["code"], e["soloScore"], "|", e["function"][:90])
