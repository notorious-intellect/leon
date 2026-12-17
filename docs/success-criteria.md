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
