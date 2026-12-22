# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

idea-like users generally — people who want a local-first home for documents,
notes, tasks and knowledge across devices. The first confirmed instance is
Tim on macOS, working over his real idea space.

## Product Purpose

A local-first document and knowledge app that matches my app idea's document
experience — styling, WYSIWYG editing, daily notes, collections, tasks,
wiki-links — over the user's own vault. Success means measured coverage
of idea: every screen, component and feature checked off by machine gates.

## Positioning

Feature is measured, not claimed: each surface carries a feature row, a journey
step or a catalog entry, and a verdict belongs to the tested commit. Real idea
theme graphics are vendored from my app idea's CDN, never AI-substituted. The vault is
the single source of truth — edits, re-imports and backlinks all flow through
it.

## Operating Context

bun monorepo (`packages/leon-core` + `apps/leon-web`) with a Tauri 2 desktop
shell on macOS; idea REST/MCP sync for live space data. `bun run verify` is the
single trigger for the P-criteria (P1–P21 documented; 19 measured as features.json
metrics — P2 rides journey step 12, P4 the bun-test sweep) and the 40-step
browser journey;
`.features/catalog.json` tracks element-level closure.

## Capabilities and Constraints

Offline-first: fixture vaults and vendored theme assets; deterministic
mermaid-subset diagram rendering; WYSIWYG contentEditable editing with markdown
serialisation; no AI-generated graphics; performance budgets (1 000 blocks
rendered < 250 ms, vault import < 100 ms, parse ≥ 200k blocks/s); strict
TypeScript (`noUncheckedIndexedAccess`).

## Evidence on Hand

`.features/screens/*` (idea and leon captures), `apps/leon-web/public/theme/**`
(harvested from the theme CDN), `packages/leon-core/tests/fixtures/vault/*`,
`apps/leon-web/public/leon-live.json` (live space snapshot),
`docs/success-criteria.md`, `docs/decisions.md`.

## Product Principles

1. Feature measured by gates — a criterion passes only when the harness proves
   it on the tested commit.
2. Real assets over substitutes — vendored idea graphics; deterministic
   renderers over heavy engines.
3. One source of truth — vault mutations flow through the version bus; derived
   views recompute from it.
4. Performance is a budget — render, import and parse budgets are checked on
   every wave, not sampled.
5. Narrow, not weak — selectors and assertions get sharpened, never loosened.
