# LEON success criteria (poteto-derived)

Method source: Lauren Tan (@poteto), *The Inverse Pyramid of Trust* —
(1) architecture that makes invalid states unrepresentable, (2) static analysis /
types / tests / CI, (3) runtime + formal verification ("hands and eyes": drive
the real app, capture evidence), (4) prose rules last, (5) human review as
sampling. Plus her "delusional prompts with a verification floor", "turn every
bug into a property test", "be empirical — show me the real output, not the
build log", and the overnight-contract pattern (acceptance criteria that can
pass or fail + an reviewed decision log).

Every criterion below is machine-checkable. `scripts/verify.ts` is the trigger;
`docs/decisions.md` is the log; `.evidence/` holds the artifacts.

## 1. Delusional goals, with floors

| Goal (poteto-style) | Verification floor | Checked by |
|---|---|---|
| "make this 100x faster" | import fixture vault < 100 ms; render 1 000 blocks < 250 ms in-browser; core parse+serialize ≥ 200 k blocks/s | `bun run bench` |
| "delete half the codebase without breaking anything" | `leon-core` src ≤ 2 000 LOC (excl. tests) with full idea block coverage | `verify` LOC budget check |
| "turn every bug we've ever fixed into a property test" | markdown round-trip `parse(serialize(d)) ≡ d` over 1 000 generated docs; block invariants hold under random mutations | `tests/property.test.ts` |
| "make invalid states unrepresentable" | discriminated unions for every block type; zero `any` in `src/`; unknown types degrade to `unknownBlock`, never crash | `tsc --noEmit` + registry tests |

## 2. Observable success per capability

Pattern (poteto-mode TASK template): `goal / constraints / observable_success /
stop_when`.

| # | Capability | observable_success | Evidence |
|---|---|---|---|
| 1 | idea import | fixture vault (golden idea JSON) imports to N docs; titles, tags, markdown, block types match golden output byte-for-byte | `verify` imports golden + asserts |
| 2 | Markdown round-trip | property test green over generated corpus; golden files stable | `bun test` |
| 3 | Editor journeys | playwright completes: open doc → edit a block → slash-insert a LEON-exclusive type → export markdown → re-import equals original | screenshots + trace in `.evidence/` |
| 4 | Component types | every registered type renders and round-trips; 8 LEON-exclusive types (math, diagram, toc, status, progress, accordion, diff, embed) each have a golden sample | registry coverage test + golden fixtures |
| 5 | Performance | bench report JSON under budgets; numbers explained, not asserted | `benches/report.json` |
| 6 | idea compatibility | LEON blocks serialize to idea block JSON that the documented REST API accepts (schema-shaped keys: `type`, `textStyle`, `listStyle`, `decorations`, `indentationLevel`, `markdown`, `rawCode`, `language`, `url`, `lineStyle`) | `idea.test.ts` (compat exporter + importer) |

## 3. Verdict format

```json
{
  "tested_commit": "<sha>",
  "checks": [{"name": "...", "verdict": "PASS|FAIL|BLOCKED", "evidence": ["..."]}],
  "unverified_checks": [{"name": "...", "reason": "missing dependency"}]
}
```

A verdict belongs to the tested commit; a new commit needs a fresh check.

## 4. External surfaces — status (2026-12-17: idea MCP ✓, idea REST ✓ incl. folders/tasks/reminders, FxTwitter ✓; FDA ✓ in Terminal but the agent shell runs under the Hermes app, which needs its own grant)

- **X (Twitter) — VERIFIED via FxTwitter.** User skipped the xurl/X-API setup
  on purpose; `https://api.fxtwitter.com` (no auth) serves
  status/thread/conversation/profile/search/typeahead/trends and also covers
  bluesky, mastodon, tiktok, instagram, threads. Live check: `GET /2/status/20`
  → 200. Research is agent-side (curl); `verify` stays offline-first.
- **idea — VERIFIED via hosted MCP.** `https://mcp.example.com/my/mcp` (OAuth, no
  key) connected as the reference MCP server: 6 tools, command interface
  (`documents list`, `search`, `blocks get <id> --format json|markdown`,
  `collections list`, `folders list`, `connection info`, writes, `@1`
  chaining). Space "Notorious Intellect": 8 docs incl. **Good Rules**
  (`1DE92A9F-…`, created 2026-12-17), 2 folders ("How to use the app" ×3,
  "Repos" ×5), 0 collections.
- **idea REST API — VERIFIED live (2026-12-17).** `.env` creds landed
  (`LEON_API_URL` = `connect.example.com/links/8Eq9SJySAEQ/api/v1`,
  `LEON_API_KEY` = `pdk_…`); auth = `Authorization: Bearer`; `GET /documents`
  → 200 (same 8 docs as MCP); `GET /blocks?id=` → ONE block object
  `{id,type,textStyle,styling,markdown,content[]}` → `importLeonDoc` → leon
  `Doc`s with verbatim `styling`. Limits: 50 req/10 s per IP, 100/60 s per
  space, 20 000 blocks/60 s. `scripts/leon-api.ts` snapshots the space to
  `apps/leon-web/public/leon-live.json`; the app renders the live space
  (vite proxy) with snapshot fallback — feature-first per the user directive.
- **Live Realm — LOCATED.** On-device "Repos" (2.2 MB in idea settings)
  materialized `…/com.lukilabs.lukiapp/LukiMain_<spaceId>_<uuid>.realm`
  (4,718,592 B, mtime 2026-12-17 11:50 — the on-device sync wrote it). The
  shell can `stat` it but not `open` it (EPERM on the container's `Data/Library`
  subtree — TCC), so realm bytes stay unreadable for leon; REST + snapshot are
  the import path. PlainTextSearch JSON still absent (cloud-first space).

## 5. idea form — feature/form criteria (added 2026-12-17)

Leon must match my app idea's app in feature *and* form before new features land
(user directive). Every P-criterion is machine-checkable: `scripts/verify.ts`
measures them on every run and writes `.evidence/features.json`
(tested_commit + per-criterion pass/detail). P2 rides journey step 12 and P4 the
bun-test sweep; the rest is measured in the browser block.

| id | criterion | measurement |
| --- | --- | --- |
| P1 | nav completeness — every vault + snapshot doc and task row appears exactly once; one collapsible group per real folder, plus one ungrouped group for folder-less docs (daily notes) | verify: DOM counts vs snapshot |
| P2 | a task row opens its source document | journey step 12 |
| P3 | type coverage — every wire block type in the space renders; no unknown-fallback nodes in any doc | verify: opens every doc, `.unknown` count == 0 |
| P4 | fragment fidelity — zero raw wire markers in rendered HTML (sweep over the snapshot) | bun test sweep |
| P5 | styling fidelity — styled docs honour idea fontFamily + backgroundColor half | verify: computed style on GLBR |
| P6 | sidebar form — left rail 232–288 px, sticky, title-case section headers (no uppercase) | verify: geometry + computed style |
| P7 | reading column — editor column 600–860 px, centred in the main pane (Δ ≤ 2 px) | verify: geometry |
| P8 | full-bleed styled canvas — canvas wider than the column on styled docs | verify: geometry |
| P9 | row affordances — the active row carries a highlight distinct from idle rows | verify: computed backgrounds |
| P10 | dark mode — prefers-color-scheme dark flips the chrome palette | verify: emulateMedia |
| P11 | daily note — the nav entry opens today's note (title = ISO date, daily badge) | verify: click `[data-testid="daily-note"]`, read title + badge |
| P12 | reminders — every snapshot reminder renders a nav row that opens its source doc | verify: row count == snapshot reminders |
| P13 | tags — every distinct tag gets a row; clicking narrows the doc lists, clicking again restores | verify: tag rows + filter round-trip |
| P14 | realm as offline source of truth — idea realm bytes import into Docs | verify: node extract (realm@10) + pure map > 0 docs |
| P15 | desktop-ready boot — the production bundle renders from `file://`, no dev server | verify: `vite build --base=./` + file:// boot block count |
| P16 | doc-header form — title ≥ 24px/600 left-aligned over a full-width rule; Info inspector shows the doc's location at desktop width | verify: computed styles at 1440 px |
| P17 | whiteboard block — a whiteboard renders as an SVG canvas (note/shape rects + connector lines), and the markdown directive round-trips it | verify: open the demo doc, count `svg.wb` rects/lines; bun test inventory 28 blocks |
| P18 | editing behaviour — every block row is draggable; dropping one on another reorders the doc (my app idea's drag handles) | verify: dragAndDrop block-0 → block-1, block-0 now shows the old block-1 |
| P19 | desktop shell (Tauri 2) — shell config points at the built dist, the native File menu carries open/save/export, and `cargo check` passes | verify: conf + menu source + `.evidence/cargo-check.ok` marker from `bun run desktop-check` |
| P20 | tweet embeds — an x.com status renders as a fxtwitter card (author + text); offline it degrades to the plain link | verify: `[data-testid="tweet-card"]` contains @jack + tweet text, else the `a.embed[href*="jack/status/20"]` fallback |
| P21 | document styles — the styled document renders my app idea's real theme graphics: image backdrop from the theme CDN, washi separator custom property, resolved font stack, page text colour | verify: `#editor` style attribute contains `the theme CDN`, `--leon-sep-image`, `SF Pro Rounded` and `rgb(42, 42, 42)` |

Re-measure on every commit (verify is the single trigger); a feature FAIL
blocks the verdict exactly like a journey FAIL.
