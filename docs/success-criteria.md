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

## 4. External surfaces — status (2026-12-17: FDA ✓, idea MCP ✓, FxTwitter ✓)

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
  "Repos" ×5), 0 collections. idea is **cloud-first** on this Mac — container
  `Data/` is empty; nothing lives on disk unless marked "keep on device".
- **idea REST API — shape documented, key pending.** Base
  `https://connect.example.com/links/<id>/api/v1`, key `pdk_…` (idea →
  Connections → New API Connection). `GET /documents`; `GET /blocks?id=` with
  `Accept: application/json` (block properties) or `text/markdown` (idea
  extensions: `<page>`, `<callout>`, `==highlight==`, `$formula$`, `block://`
  links, 2-space indent = nesting). Limits: 50 req/10 s per IP, 100/60 s per
  space, 20 000 blocks/60 s. `.env` slots (`LEON_API_URL`, `LEON_API_KEY`)
  exist but are **empty** — the user's edit did not land; MCP covers live
  reads meanwhile. Structure documented in `.env.example`.
- **Live Realm read — deferred, not TCC-blocked.** Full Disk Access verified;
  the store is empty because docs are cloud-only until marked "keep on
  device". Marking one materializes the Realm + PlainTextSearch JSON for
  offline import path (a). The importer stays verified against golden
  fixtures shaped exactly like the documented PlainTextSearch/REST JSON.
