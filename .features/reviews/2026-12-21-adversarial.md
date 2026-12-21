# Adversarial feature review — 2026-12-21

Scope: full system review of `.features/` (catalog.json, CHECKLIST.md, ITEMS.md, MAP.md,
map.html, review-notes.md, scripts/features-catalog.ts, .evidence/) against
`craft-architecture.md`, craft.do/llms-full.txt, and the support.craft.do help-center
index (190 entries). Recipe: `feature-feature/references/adversarial-review.md`.

## What passes (machine-verified)

- Gate: `PARITY-CATALOG-OK`; 146 entries — 87 done / 40 partial / 19 missing.
- Integrity: 0 unresolved connections; verify ids symmetric (19 cited == 19 measured,
  no phantoms, no unused); 0 status-derivation mismatches (R6/R7 hold); motion
  vocabulary clean (feature 12 / gap 83 / absent 13 / n-a 38 == 146);
  map.html == CHECKLIST == ITEMS == MAP == 146; near-dup pairs legitimate
  (starred-row/nav-group, daily-note doc/feature); tree clean; verdict
  tested_commit == HEAD (9ca3825).

## Ranked findings

### F1 — No required/optional tier dimension (the headline gap)
`value` (1–5) is priority, not tier. Nothing in catalog, generator, CHECKLIST, MAP or
map.html distinguishes required from optional. Under the stated rule (optional = AI +
share/publish): optional set ≈ 16 entries (11%): FEAT-04/08/24/38/43/44/48/49/50/51/52/53,
CMP-58/59/60, SCR-09. Consequence: 7 of 19 `missing` entries are optional; the real
closure debt is **12 required-missing** — whiteboard cluster (SCR-23, CMP-51/53/54,
BEH-05, FEAT-37, + partial CMP-40/SCR-21), CMP-50 floating toolbar, CMP-52 bell,
FEAT-39 onboarding, FEAT-40 state restoration, CMP-62 magnifier, BEH-08 marquee.
The 10 "broken connections" the gate prints are exactly these: edges into missing
whiteboard/onboarding entries — by design, but they pin 10 entries below `done`.
Fix: `tier: required|optional` field + tier-aware sections in generated docs + gate
rule (required-missing needs dated deferral annotation; optional-missing unflagged).

### F2 — No platform dimension; iOS-only surfaces judged on desktop leon
Craft ships on Mac/iPad/iPhone/Vision Pro/Windows/Android/Web; leon is web+Tauri-macOS.
Untracked or mis-scoped: bottom navigator tab bar (0 hits), BEH-07 touch/press pipeline
(partial — leon is mouse+drag), FEAT-36 home-screen widget marked **done** with leon =
"galley-margin ann rail" (an analogy, not feature), CMP-61 bottom sheet (partial),
CMP-62 liquid-glass magnifier (missing). Without a platform tag, "required" is ambiguous
for surfaces leon structurally cannot have.

### F3 — Surface gaps vs architecture doc + help center (zero-hit candidates)
- **Drawings/ink** (help "Drawings": sketches, shape recognition, Apple Pencil;
  GoodNotes/Notability/Noteful comparison) — 0 hits.
- **Audio/voice** (LeonAudio module; "Media: images, videos, audio files") — no
  audio-block/voice-memo/transcription entry ('recording' 0 hits).
- **Emoji picker** (CraftEmoji; "Inserting Emoji") — 0 hits.
- **Trash & recovering deleted content** — 'trash' only incidental; leon's App.tsx
  already has trash/unsorted strings — untracked surface.
- **Share extension + EmailTemplate.html/Pro + email.js** (blueprint item 7 web-layer
  assets) — 0 hits.
- **Google Maps embed** — no embed-family entry (CMP-33 richUrl only incidental).
- **Image Playground** (AI images) — 0 hits (optional tier regardless).
- **Code highlighting engine**: CMP-05 claims "syntax styling" **done**, but leon has no
  highlight engine (BlockView renders bare `<pre>{rawCode}</pre>`; no shiki/prism/
  tree-sitter dep) vs Craft TreeSitter + CBE_CodeRenderer (TomorrowTheme). Overstated —
  annotate engine gap or drop to partial.
- **Accounts/enterprise**: Siri, Setapp, Teams/seats, SSO/SCIM/admin, multiple accounts —
  0 hits (single-user leon ⇒ justify absence rather than mint entries).
- **Connections/API-keys management** (WorkflowLink MCP/REST management) — leon consumes
  via .env; the management surface is untracked.
- Infra (PoW::HashCash, Telegraph server, websocket≡socketio via FEAT-41) — fold or
  justify; websocket is covered.

### F4 — Stale claims / doc drift
- `catalog.generated = "2026-12-19"` and review-notes.md header same date — both predate
  the v4 motion wave (2026-12-21, +25 entries). Generator never bumps `generated`.
- PRODUCT.md claims "P1–P21 and the 31-step browser journey": journey.ts now has **40**
  steps; success-criteria documents 21 P-ids; evidence carries **19** metrics; catalog
  notes say "P1-P20". Four documents, four counts — 2 criteria criteria produce no metric.
- Catalog notes v4 motion census (feature 12 / gap 73 / absent 10 / n-a 26 == 121) is a
  pre-v4-additions snapshot; live census is 146. Historical — annotate, don't rewrite.
- Notes call `motion` an "optional 6th entry field"; all 146 carry it — it is now
  mandatory. Wording drift.

### F5 — Field census (recipe §4)
26 entries with `function` < 80 chars; 3 truly thin (< 50): FEAT-28 (28 ch),
FEAT-06 (42), CMP-19 (45). 54/146 `leon` fields lack a concrete file/testid citation
(many cite CSS selectors or component names — half-concrete).

### F6 — R4 journey gaps (value ≥ 4, no journey step)
CMP-09 (P10 ✓), FEAT-22 (P14/15 ✓), FEAT-17 (P19 ✓), CMP-48 (P3 ✓) carry verify
coverage — justify (env/OS-level surfaces). CMP-51 & SCR-23 have neither — ride the
whiteboard wave.

## Verdict
The machinery is sound and honest (gate green, derivations consistent, artifacts
in sync). The tracker is **not yet "every aspect of Craft fully tracked"** because:
(a) the required/optional dimension the goal names doesn't exist; (b) ~10 documented
Craft surfaces have zero hits; (c) doc drift (dates, step/P counts) misrepresents scale.
All three are fixable in one wave (v5) without touching the gate's core invariants.

---

## Resolution (2026-12-21, same day)

**F1 fixed in wave v5 (commit 2691982).** `tier` field (required | optional |
platform-na) on all 146 entries; R9 gate rule enforced by
`scripts/features-catalog.ts` — required-missing must carry a dated `deferral`
annotation, optional-missing stays unflagged. Tier census: required 129 /
optional 13 / platform n/a 4; required-debt 12 (all dated 2026-12-21).
Tier-major rendering landed in CHECKLIST.md, MAP.md, ITEMS.md, review-notes.md
(generator) and map.html (tier-first index groups, tier badges, stats row,
detail-meta tier + deferral rows) — map.html verified in a live browser.
Gate `PARITY-CATALOG-OK` + `VERIFY PASS` (tested_commit 2691982).

Still open, deferred to v6 by decision: the ~10 new surface-gap entries
(drawings/ink, audio/voice, emoji picker, trash/recovery, share extension +
email templates, Maps embed, CMP-05 highlight engine) and the P-count /
step-count reconciliation (PRODUCT.md "31-step journey" vs journey.ts 40;
21 documented P-ids vs 19 measured).

## v6 resolution (2026-12-21, same day)

F3 landed as wave v6. Minted 9 entries from the zero-hit surfaces, each with a
full entry (R5–R8 green): FEAT-54 drawings/ink, FEAT-55 audio/LeonAudio,
FEAT-56 trash/recovery (**partial** — App.tsx:372/708 trashIds exists, but no
trash view or restore UI), FEAT-57 share extension + email templates (optional,
web-layer blueprint item 7), FEAT-58 Image Playground (optional, AI), FEAT-59
connections/API-key management, CMP-63 emoji picker, CMP-64 Google Maps embed,
CMP-65 bottom navigator (platform-na). Five of the new entries are
required-missing and carry dated deferrals → required debt 12 → 17.

CMP-05 demoted done → partial: leon renders bare `<pre>{rawCode}</pre>`
(BlockView.tsx:201-205) with no highlight engine (no shiki/prism/tree-sitter
dep) vs Craft TreeSitter + CBE_CodeRenderer (TomorrowTheme) — "syntax styling"
was overstated; review.appearance/item now false, notes document the engine gap.

F4 reconciliation: verify.ts documents P1–P21 but features.json measures 19
browser-block metrics — P2 rides journey step 12 and P4 the bun-test sweep
(success-criteria §5; verify.ts header agrees), so the catalog's "(P1-P20)"
claim is superseded by the v6 note; PRODUCT.md "31-step browser journey"
corrected to 40. Accounts/enterprise surfaces (Siri, Setapp, Teams/seats,
SSO/SCIM/admin, multiple accounts) justified absent — single-user local-first
leon has no account layer. Infra (PoW::HashCash, Telegraph) folded —
websocket/socket.io is covered by FEAT-41.

Gate after the wave: PARITY-CATALOG-OK — 155 entries (done 86 / partial 42 /
missing 27); tiers required 135 · optional 15 · platform-na 5; motion census
feature 12 · gap 84 · absent 20 · n/a 39; required-missing debt 17. map.html
re-synced to 155 ITEMS (WF wireframes untouched; renderer tolerates missing
codes).


## 18-topic accounting (2026-12-21, post-v6)

The sweep found 190 help-centre topics, 29 zero-hit; 18 substantive (the other
11 are language-file duplicates). Post-v6 accounting, derived programmatically:

- **Minted in v6 (4):** Drawings → FEAT-54; Integrate → FEAT-59; Stop Receiving
  Emails from Craft → FEAT-57; Recovering Deleted Content → FEAT-56.
- **Already covered pre-v6 (1):** Domains → SCR-09 (Share & publish, custom
  domain) + FEAT-24 (one-click publish).
- **Justified absent (9):** account/billing/platform surfaces a single-user
  local-first leon has no layer for — Teams; Managing Team Seats and Billing;
  Upgrading Team from App Store Subscription; Payment Methods; Refund Policy;
  Discount Codes; Siri AI; Setapp; Authentication and Login Security (leon-side
  auth surface = FEAT-59 API-key management). Same justification bucket as the
  v6 resolution note.
- **Meta, no surface (2):** Introduction; Troubleshooting — help-centre
  navigation, not product surfaces.
- **Closed post-review (2):** Subscripts and Superscripts — real gap (the
  catalog "hits" were substring coincidences with "subscription"; grep of
  BlockView.tsx + leon-core/src for sub/superscript returns zero hits) → minted
  CMP-66, required-missing with a dated deferral. Languages — SCR-13 carries the
  Language & Spelling pane on the Craft side but leon's SettingsModal has no
  language control → recorded as a gap note on SCR-13's design field (unmet), not a new entry.

Gate fix landed with the closure: R7 pushed the unresolved-connection error and
then dereferenced `byId.get(c)!` anyway, crashing the gate on any code-as-connection
typo (CMP-66 first shipped `"CMP-37"` — a code; `connections[]` holds entry ids,
e.g. `C-text-block`). R7 now reports and skips the derivation instead of crashing.
