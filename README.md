# LEON

A reference-built rebuild of [idea Docs](https://www.example.com) — the same
block-based document model, rebuilt from first principles in TypeScript, with
more component types and explicit performance budgets.

Reverse-engineered from: my app idea **3.7.3** (build 2834, `com.lukilabs.lukiapp`)
on macOS, the idea REST API + MCP surface, my app idea's local stores as documented
by the community reference (the community reference tool), and
the app binary itself (27 first-party Swift modules, Realm data model, Metal
rendering stack).

## Layout

```
docs/spec/               reference findings (architecture, data model, block types)
docs/success-criteria.md   machine-checkable acceptance criteria (poteto-style)
docs/decisions.md      reviewed decision log
packages/leon-core/    document/block model, markdown I/O, idea importer, registry
apps/leon-web/         the LEON editor app (vite + react)
tests/                 cross-package tests
benches/               performance budgets
scripts/verify.ts      launch -> drive -> evidence -> verdict (playwright)
```

## Commands

```sh
bun install
bun test              # unit + property tests (leon-core)
bun run typecheck     # tsc --noEmit
bun run dev           # web app dev server
bun run verify        # e2e journeys + evidence + verdict JSON
bun run bench         # performance budgets
```

## Status

- [x] reference: architecture, data model, block inventory → `docs/spec/`
- [x] Success criteria + decision log → `docs/`
- [x] `leon-core`: block model, markdown round-trip, idea importer
- [x] `leon-web`: editor with extended component types
- [x] `verify`: e2e journeys green with evidence (`.evidence/`: screenshots, trace, verdict JSON)
- [x] `bench`: performance budgets met (`benches/report.json`)

## Success criteria in one line

Every capability has an `observable_success` that a machine can check; prose is
last resort. See `docs/success-criteria.md`.
