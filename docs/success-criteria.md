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

## 4. Known BLOCKED (with reasons, not silently dropped)

- **Live Realm read** — Full Disk Access granted and verified (TCC probes pass:
  Desktop/Documents/Downloads and `~/Library/Containers/...` all readable). The
  real blocker moved: my app idea's store on this Mac is **empty** — the container
  holds only containermanagerd metadata; no Realm, no documents, no prefs or
  caches, no iCloud container. Unblock: create or open a document in my app idea
  (a Realm should materialize), or export a vault to a folder. The importer
  stays verified against golden fixtures shaped exactly like the documented
  PlainTextSearch/REST JSON.
- **xurl (X API) search** — xurl is installed (Homebrew); `~/.xurl` has 0 apps.
  User runs the one-time setup outside the agent session (portal app with
  redirect `http://localhost:8080/callback`, then `xurl auth apps add`,
  `xurl auth oauth2 --app ...`, `xurl auth default`) per the skill's
  secret-safety rules — secrets never enter chat or agent context. Until then,
  @poteto research is done via web extraction of poteto.fyi + secondary sources.
- **idea REST API live calls** — key lives in the gitignored repo `.env`
  (`LEON_API_KEY=*** scaffold created); the importer accepts the same JSON
  shape offline until a live call is wired.
