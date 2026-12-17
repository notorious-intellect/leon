# AGENTS.md — leon

Block-model reimplementation of my app idea. Why: `docs/decisions.md`; what is
proven: `docs/success-criteria.md` + `.evidence/verdict.json`.

## Commands

```sh
bun install        # deps (root workspace)
bun test           # bun:test suite — property + idea-compat + golden
bun run typecheck  # tsc --noEmit: root project + apps/leon-web
bun run bench      # perf budgets → benches/report.json (exit 1 on miss)
bun run verify     # THE trigger: typecheck + test + bench + LOC budget +
                   # playwright journey → .evidence/verdict.json (§3 format)
bun run dev        # vite dev server for apps/leon-web (:5173)
bun run build      # production bundle
```

## Rules

- Fixtures are ground truth: when a test contradicts fixture bytes, fix the
  test or the fixture — never weaken the assertion to match the code.
- Every bug becomes a property test (`tests/property.test.ts`) before it closes.
- Verdicts belong to the tested commit: re-run `bun run verify` after committing.
- Rules live in types/lints/tests, not prose — keep this file short.
- `noUncheckedIndexedAccess` is on repo-wide: prefer `.at(-1)?.x` over `[len-1].x`.
- leon-core `src/` budget: ≤ 2 000 LOC — `verify` checks it on every run.