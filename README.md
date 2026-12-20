# Operations Metadata Browser

A read-only Power Platform ToolBox (PPTB) tool for discovering and understanding the
integration-facing metadata of a connected Dynamics 365 Finance & Operations (F&O) environment.

It is built for the new PPTB **Operations provider** and consumes the host-managed
`window.financeOperationsAPI` for authenticated OData access. The tool never acquires its own
tokens, never stores credentials, and issues GET requests only.

See [`docs/operations-metadata-browser-design.md`](docs/operations-metadata-browser-design.md)
for the full design and [`docs/provider-contract.md`](docs/provider-contract.md) for the
validated host/provider contract this implementation targets.

## Features (MVP)

- Connect through the Operations provider and show the active F&O environment.
- Retrieve and parse OData CSDL metadata (`/data/$metadata`) into a normalised metadata graph.
- Browse and search entity sets, entity types, fields, keys, navigation properties, enums,
  complex types, actions and functions.
- Inspect the raw CSDL and copy names and relative endpoints via the host clipboard.
- Export selected metadata as JSON, CSV or Markdown through the host save dialog.
- Optional REST metadata enrichment (`/Metadata/DataEntities`) and diagnostics.

## Development

```bash
npm install
npm run dev        # Vite dev server
npm run typecheck  # tsc --noEmit across the project
npm test           # Vitest unit/integration tests
npm run build      # emits dist/ (dist/index.html is the PPTB entry point)
```

### Loading in PPTB

The built tool is loaded from `dist/index.html`. The manifest declares
`features.connectionTypes: ["financeOperations"]` and `features.minAPI: "1.3.0"`, so PPTB
will only offer F&O connections to this tool.

## Project layout

```text
src/
  app/                     Application shell and providers
  infrastructure/pptb/     Host + Operations provider adapter (isolates all host calls)
  metadata/
    sources/               Metadata acquisition and orchestration
    csdl/                  XML parsing and reference resolution
    model/                 Normalised types and identities
    enrichment/            Optional REST metadata merge and labels
    search/                Index and ranking
    export/                JSON, CSV and Markdown formatters
  features/                explorer, entities, types, operations, raw-metadata, diagnostics
  state/                   Connection and load lifecycle
  components/              Shared UI components
tests/
  fixtures/                Sanitised synthetic CSDL/REST samples
  unit/ integration/
```

## Security

- GET-only. The tool does not create, update, delete, or execute actions/functions.
- No tokens, passwords or secrets are read, logged or exported.
- XML parsing rejects DTDs and external entities.
- CSV export escapes spreadsheet-formula and delimiter characters.

## License

MIT. See [LICENSE](LICENSE).
