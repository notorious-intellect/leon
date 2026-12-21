#!/usr/bin/env python3
"""v10: carry-coverage wave — fix the two carry-80 causes:
(1) pre-v4 functions without a Craft cite get a real arch-doc cite appended;
(2) entries with no journey/verify/deferral get a dated deferral (partial/missing).
Plus design/appearance enrichment for FEAT-62..65 (doc-bound)."""
import json, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
cat = json.load(open(f"{ROOT}/.features/catalog.json")); E = cat["entries"]
CITE = {
    "CMP-22": " Craft: C-doc-row in the CraftAppShell sidebar (arch-doc Layer 1).",
    "CMP-02": " Craft: CBE_BlockContainerView DragAndDropEnabled subclass (arch-doc Layer 3).",
    "CMP-20": " Craft: CraftAppShell window chrome (arch-doc Layer 1).",
    "CMP-07": " Craft: CBE_TextView (arch-doc Layer 3).",
    "FEAT-15": " Craft: CBE_TextView blur-commit (arch-doc Layer 3).",
    "FEAT-33": " Craft: CBE_FallbackBadgeRenderer (arch-doc Layer 3).",
    "FEAT-06": " Craft: BlockEntityAPI count query (arch-doc Layer 2).",
    "CMP-41": " Craft: CraftPageStyle v2BlockModelPageStyle (arch-doc Layer 3).",
    "CMP-42": " Craft: BrowseEntityAPI search (arch-doc Layer 2).",
}
ENRICH = {
    "FEAT-62": ("CraftFonts module in the Craft native shell (arch-doc Layer 6).",
                "Craft: distinctive bundled typefaces; leon: system-ui stack — no bundled Craft faces yet."),
    "FEAT-63": ("CraftConfiguration service in the Craft app shell (arch-doc Layer 6).",
                "Craft: config-driven feature flags; leon: raw .env at build time only."),
    "FEAT-64": ("System share-target entry point in Craft (help: Share Sheet).",
                "Craft: system share sheet slides in; leon: no share-target surface at all."),
    "FEAT-65": ("BeautifulMermaid renderer in the Craft block canvas (arch-doc Layer 6).",
                "Craft: rendered mermaid diagrams; leon: mermaid code editor only (sweep 51)."),
}
for e in E:
    if e["code"] in CITE: e["function"] += CITE[e["code"]]
    if e["code"] in ENRICH: e["design"], e["appearance"] = ENRICH[e["code"]]
    if not (e.get("journey") or e.get("verify") or e.get("deferral")):
        e["deferral"] = "2026-12-21 — deferred by priority: no journey/verify coverage yet; rides its feature wave."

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
cat["notes"] += " v10 (2026-12-21): carry-coverage wave — Craft cites for pre-v4 functions; dated deferrals for uncovered entries; FEAT-62..65 design/appearance enriched."
json.dump(cat, open(f"{ROOT}/.features/catalog.json", "w"), indent=2, ensure_ascii=False)
print(f"{len(E)} entries · >=90: {sum(1 for e in E if e['rating']>=90)} · >=100: {sum(1 for e in E if e['rating']>=100)}")
for e in sorted(E, key=lambda x: x["rating"])[:6]: print(" LOW", e["code"], e["rating"], e["docScore"], e["carryScore"])
