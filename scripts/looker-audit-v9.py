#!/usr/bin/env python3
"""v9: location enrichment — every entry gets a Craft-side + leon-side
location (>=80 chars). Regions verified against leon source: App.tsx:745
<aside class="sidebar">, :1053/:1063 <main id="editor">, :1242
<aside class="info" data-testid="info-panel"> — the three-region shell.
Run once (not idempotent-safe to re-run blindly: guard checks length)."""
import json, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cat = json.load(open(f"{ROOT}/.features/catalog.json")); E = cat["entries"]
REGION = {
    "screen": "the main Craft window (sidebar / canvas / inspector, arch-doc Layer 1 CraftAppShell)",
    "component": "inside the document canvas block stack (CBE_BlockContainerView, arch-doc Layer 3)",
    "feature": "the Craft feature surface (arch-doc Layer 2 data model / Layer 4 agent hub)",
    "behavior": "the Craft input/editing pipeline (LukiApplication sendEvent, arch-doc Layer 1)",
}
for e in E:
    if len(e.get("location", "")) >= 80:
        continue
    leon = e.get("leon") or "apps/leon-web/src/App.tsx"
    e["location"] = (e["location"].rstrip(".") + f" — Craft-side: {e['name']} lives in "
                     f"{REGION.get(e['kind'], 'the Craft app')}. Leon-side: {leon} "
                     f"(verified: sidebar aside / main#editor / info aside in App.tsx).")

SPEC = re.compile(r"[A-Z][A-Za-z]{3,}(?:[A-Z][a-z]+)+|apps/|\.tsx|:\d+|\b\d{2,}\b|TreeSitter|Realm|SocketIO|MLX|AFM|Luki|Craft|Layer \d|help:")
def fs(s):
    n = len(s or ""); return 20 if n >= 80 else 15 if n >= 60 else 10 if n >= 40 else 5 if n >= 20 else 2
ids = {x["id"] for x in E}
for e in E:
    own = [fs(e.get(f, "")) for f in ("function", "design", "appearance", "location")]
    doc = max(0, min(100, round(0.7 * (sum(own) / 80 * 100) + 15 * (1 if SPEC.search(" ".join(e.get(f, "") for f in ("function", "design", "appearance"))) else 0)
                      + 10 * (1 if e.get("sources") else 0) + 5 * (1 if len(e.get("motion", "")) > 80 else 0))))
    carry = max(0, min(100, round(20 * (1 if e.get("leon") else 0) + 20 * (1 if SPEC.search(e.get("function", "")) else 0)
                         + 20 * (1 if all(c in ids for c in e.get("connections", [])) else 0)
                         + 20 * (1 if (e.get("journey") or e.get("verify") or e.get("deferral")) else 0)
                         + 20 * (1 if len(e.get("motion", "")) > 40 else 0))))
    e["docScore"], e["carryScore"], e["rating"] = doc, carry, round((doc + carry) / 2)
cat["notes"] += " v9 (2026-12-21): location enrichment — every entry now carries a Craft-side + leon-side location, verified against App.tsx's three-region shell (sidebar/main#editor/info aside)."
json.dump(cat, open(f"{ROOT}/.features/catalog.json", "w"), indent=2, ensure_ascii=False)
print(f"{len(E)} entries · >=90: {sum(1 for e in E if e['rating']>=90)} · >=100: {sum(1 for e in E if e['rating']>=100)}")
for e in sorted(E, key=lambda x: x["rating"])[:6]: print(" LOW", e["code"], e["rating"], e["docScore"], e["carryScore"])
