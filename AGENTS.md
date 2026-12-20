# AGENTS.md

Guidance for AI agents working in this repository.

## What this is

A read-only Power Platform ToolBox (PPTB) tool: the **Operations Metadata Browser**. It browses
Dynamics 365 Finance & Operations OData metadata through the host's `window.financeOperationsAPI`.
Read `docs/operations-metadata-browser-design.md` and `docs/provider-contract.md` first.

## Hard rules

- **Read-only tool.** GET requests only. Never call create/update/delete or execute
  actions/functions. Never acquire tokens or make direct cross-origin calls to F&O.
- **Isolate host calls.** Every `window.toolboxAPI` / `window.financeOperationsAPI` access must
  go through `src/infrastructure/pptb/`. Nothing else may touch the globals directly.
- **Never edit** `D:\repos\pptb-desktop-app` (the reference app). It is read-only reference.
- No secrets in code, logs or exports. Treat labels/annotations as untrusted text.
- Reject DTDs/external entities in XML parsing. Escape CSV formula/delimiter characters.

## Commands

```bash
npm install
npm run typecheck   # tsc --noEmit   — must pass
npm test            # vitest run     — must pass
npm run build       # emits dist/    — must pass
npm run lint        # eslint (if configured)
```

Run `npm run typecheck` and `npm test` before reporting work complete.

## Architecture boundaries

Keep these separate (see design section 5):

- `src/infrastructure/pptb/` — host + provider adapter. Only place that reads host globals.
- `src/metadata/` — pure TypeScript: sources, CSDL parser, model, enrichment, search, export.
  No React, no PPTB imports.
- `src/state/` — connection + load lifecycle (generation guards, stale-data rules).
- `src/features/`, `src/components/`, `src/app/` — presentation.

## Conventions

- TypeScript strict mode; no `any` in exported signatures.
- Prefer small pure modules with typed boundaries; parsers/exporters are pure and unit-tested.
- Tests live under `tests/` (unit + integration) with sanitised fixtures in `tests/fixtures/`.
- Use the `@/` alias for `src/` imports.
