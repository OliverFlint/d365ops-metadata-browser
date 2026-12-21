# Developer guide

How the Operations Metadata Browser is put together, and how to extend it. Read
`docs/operations-metadata-browser-design.md` for the product design and
`docs/provider-contract.md` for the host contract this code targets.

## Boundaries (do not cross)

| Layer | Path | Rules |
| --- | --- | --- |
| Host adapter | `src/infrastructure/pptb/` | The **only** place that reads `window.toolboxAPI` / `window.financeOperationsAPI`. GET-only. |
| Worker | `src/infrastructure/workers/` | Off-thread parse + index. Imports only pure metadata modules. |
| Metadata | `src/metadata/` | Pure TypeScript. No React, no host globals. Parsers and exporters are pure and unit-tested. |
| State | `src/state/` | Connection and load lifecycle, generation guards, enrichment cache. |
| Presentation | `src/app/`, `src/features/`, `src/components/` | React only; talks to the host through `src/infrastructure/pptb/`. |

Run `npm run typecheck` and `npm test` before reporting work complete.

## Data flow

```
transport.get("$metadata")            src/infrastructure/pptb/pptbTransport.ts
  -> loadODataMetadata(...)            src/metadata/sources/metadataSource.ts
       -> parse engine (worker)        src/infrastructure/workers/parseEngine.ts
            -> parseCsdl(...)          src/metadata/csdl/parseCsdl.ts   -> MetadataGraph
            -> buildSearchIndex(...)   src/metadata/search/searchIndex.ts
  -> store (generation-guarded)        src/state/store.ts
       -> React shell                  src/app/App.tsx
            -> explorer / tab strip / detail views
```

`loadODataMetadata` accepts an optional `parser` so the store can run parsing off-thread while the
pure path (`parseCsdl` in-process) stays trivially testable.

## Adding a UI view

1. Add a tab id + label to the component's `TABS` array (for example `EntityDetail.tsx`).
2. Render a `<div className="detail__panel" role="tabpanel" id={`tabpanel-${id}`} aria-labelledby={`tab-${id}`}>`.
3. If the view contains a table, wrap it in `<div className="table-scroll">` (or use
   `PropertyTable`). The panel is a flex column and the scroll wrapper owns the scrollbar so the
   sticky column header stays above the scrolling rows — do **not** put `overflow` on the panel
   itself for tables.
4. The tab's active view is reported through `onSectionChange` so the shell can restore it when the
   tab is revisited.

## Adding an F&O annotation term

1. Add a `define("TermName", "Friendly label", "flag" | "enum" | "text", "description")` entry to
   `FNO_TERMS` in `src/metadata/model/fnoAnnotations.ts`.
2. The parser already treats anything in `Microsoft.Dynamics.OData.Core.V1` as recognised, so no
   parser change is needed. Recognised terms stop producing `csdl-unknown-annotation` diagnostics.
3. Surface it with `readFnoFlag` / `readFnoValue` / `summariseFnoAnnotations`, or add a column in
   `src/features/entities/PropertyTable.tsx`.
4. Add a case to `tests/fixtures/csdl/fno-annotations.xml` and to
   `tests/unit/metadata/fnoAnnotations.test.ts`.

## Exports

`src/metadata/export/exportView.ts` builds a tab-shaped view of an object (overview, keys, fields,
navigation, bindings, members, parameters, related operations, annotations). `exporters.ts`
serialises that view to JSON, CSV (sectioned rows) and Markdown. Derived F&O values are named
`fnoRequired` / `fnoReadOnly` so they are never mistaken for OData facts.

## Testing

- Unit tests live under `tests/unit/**`; integration tests under `tests/integration/**`.
- Fixtures live under `tests/fixtures/**`. Prefer sanitised synthetic fixtures; the curated
  real-world excerpt is `tests/fixtures/csdl/sandbox-excerpt.xml` (see its provenance file).
- Opt-in tests are gated by an environment variable so `npm test` stays fast:
  - `WP0_CAPTURE=<path>` runs `tests/integration/live/metadata-capture.smoke.test.ts`.
  - `PERF=1` runs the search-latency harness in `tests/integration/perf/`.
- Use `resolve(process.cwd(), "tests/fixtures/...")` for fixture paths — `import.meta.url` is not a
  file URL under Vitest.

## Live validation

See `docs/wp0-live-validation.md`. The capture helpers are `scripts/sanitize-csdl.mjs` (comment
stripping + secret/URL scan + provenance stub), `scripts/curate-csdl.mjs` (verbatim excerpt) and
`scripts/generate-large-fixture.mjs` (synthetic large document). Raw captures must stay outside the
repository (`.wp0-captures/`, git-ignored).
