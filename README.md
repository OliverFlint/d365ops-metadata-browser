# Operations Metadata Browser

A read-only Power Platform ToolBox (PPTB) tool for discovering and understanding the
integration-facing metadata of a connected Dynamics 365 Finance & Operations (F&O) environment.

It is built for the PPTB **Operations provider** and consumes the host-managed
`window.financeOperationsAPI` for authenticated OData access. The tool never acquires its own
tokens, never stores credentials, and issues GET requests only.

- Design: [`docs/operations-metadata-browser-design.md`](docs/operations-metadata-browser-design.md)
- Validated host contract: [`docs/provider-contract.md`](docs/provider-contract.md)
- Live-validation plan and results: [`docs/wp0-live-validation.md`](docs/wp0-live-validation.md)
- Developer guide: [`docs/developer-guide.md`](docs/developer-guide.md)

## Features

- Connect through the Operations provider and show the active F&O environment.
- Retrieve and parse OData CSDL metadata (`/data/$metadata`) into a normalised metadata graph,
  off the main thread so large documents do not freeze the UI.
- Browse and search entity sets, entity types, fields, keys, navigation properties, enums,
  complex types, actions and functions.
- **Tabbed main panel** — each object opens in its own tab; selecting an already-open object
  switches to its existing tab.
- Recognise the `Microsoft.Dynamics.OData.Core.V1` annotation vocabulary: required, read-only,
  allow-edit, label, AX type, configuration key, lookup and dimension terms are shown on fields
  and in the annotation lists.
- Inspect the raw CSDL, and copy names, keys and relative endpoints via the host clipboard.
- Export the selected object (or the catalogue) as JSON, CSV or Markdown, mirroring the detail
  panel and its tabs, with an optional raw-CSDL section.
- Optional REST metadata enrichment (`/Metadata/DataEntities`, labels) and a diagnostics view.

## Install and load in PPTB

```bash
npm install
npm run build      # emits dist/ ; dist/index.html is the PPTB entry point
```

The manifest declares `features.connectionTypes: ["financeOperations"]` and
`features.minAPI: "1.3.0"`, so PPTB only offers F&O connections to this tool. Load the built
package through the PPTB tool loader (or point PPTB at this folder during development).

## Supported hosts

| Host | Status |
| --- | --- |
| PPTB desktop with the Operations provider (`minAPI` 1.3.0+) | Supported and validated (see `docs/wp0-live-validation.md`) |
| PPTB builds without the Operations provider | The tool reports that no compatible connection is selected |
| Dataverse-only connections | Not offered — the manifest requires an F&O connection |

## Limitations

- **Read-only.** The tool never creates, updates, deletes or executes anything, and never calls
  actions or functions.
- **Raw metadata is the whole document.** The Raw metadata tab shows the full CSDL; there is no
  per-object fragment yet.
- **Enrichment is usually unavailable.** The Operations provider only permits `/data`-relative
  paths, so the separate REST metadata service (`/Metadata/...`) cannot normally be reached. It is
  therefore opt-in (off by default) and attempted at most once per connection.
- **Catalogue export is large.** Exporting the whole catalogue writes one detailed view per
  object; select a single object for a smaller file.
- **Curated fixtures.** The committed CSDL fixtures are curated subsets of a real capture, so
  they contain deliberate unresolved references (see the fixture provenance files).

## Troubleshooting

| Symptom | Cause / action |
| --- | --- |
| "No Operations connection" guidance is shown | Assign an F&O connection to the tool in PPTB, or the active connection is Dataverse |
| Enrichment shows "Not attempted" | Expected: enrichment is opt-in and usually unreachable through this provider |
| Enrichment shows "Unavailable" | The provider refused the `/Metadata/...` request; core browsing is unaffected |
| Stale-data banner after a refresh | The last refresh failed; the previous snapshot is still shown. Use Refresh to retry |
| A type shows "not present in this metadata snapshot" | The entity set references a type that was not returned (curated fixture or a partial document) |
| Very large environment feels slow to open | Parsing happens off-thread; the first load still has to transfer and parse the document |

## Development

```bash
npm run dev        # Vite dev server
npm run typecheck  # tsc --noEmit across the project
npm test           # Vitest unit/integration tests
npm run build      # emits dist/
npm run validate   # PPTB manifest validation (see note below)
npm run perf       # opt-in search-latency harness (needs PERF=1)
```

Live-validation helpers (see `docs/wp0-live-validation.md`):

```bash
npm run wp0:generate   # write a large synthetic CSDL for offline checks
npm run wp0:sanitize   # strip comments, scan for secrets, write a provenance stub
npm run wp0:curate     # curate a verbatim excerpt from a capture
npm run wp0:smoke      # parse a captured $metadata with the real parser (needs WP0_CAPTURE)
```

### Packaging notes

- `configurations.repository` and `configurations.readmeUrl` are **placeholders** and must point at
  the real, publicly reachable repository and a README URL that is *not* hosted on `github.com`
  (for example a `raw.githubusercontent.com` URL). The validator reports them as inaccessible until
  they are set.
- `npm run validate` currently reports one **false positive**: `features.connectionTypes` is
  rejected by the published `pptb-validate` 1.0.5, which predates Operations-provider support. The
  F&O-capable host accepts it (see `docs/provider-contract.md`), so the key is kept.
- The icon is `public/icon.svg`, copied into `dist/` by Vite.

## Project layout

```text
src/
  app/                     Application shell, tab strip, status bar, theming
  infrastructure/pptb/     Host + Operations provider adapter (isolates all host calls)
  infrastructure/workers/  Off-thread CSDL parse + search-index worker
  metadata/
    sources/               Metadata acquisition and orchestration
    csdl/                  XML parsing, annotations and reference resolution
    model/                 Normalised types, identities and the F&O vocabulary
    enrichment/            Optional REST metadata and labels
    search/                Index and ranking
    export/                Export view model and JSON/CSV/Markdown formatters
  features/                explorer, entities, types, operations, raw-metadata, diagnostics, export
  state/                   Connection and load lifecycle
  components/              Shared UI components
tests/
  fixtures/                Sanitised synthetic and real-world CSDL/REST samples
  unit/ integration/       Unit and integration tests
```

## Security

- GET-only. The tool does not create, update, delete, or execute actions/functions.
- No tokens, passwords or secrets are read, logged or exported.
- All host-global access is isolated in `src/infrastructure/pptb/`.
- XML parsing rejects DTDs and external entities; CSV export escapes spreadsheet-formula and
  delimiter characters; Markdown export escapes table delimiters and control characters.
- Labels and annotations are treated as untrusted text.

## License

MIT. See [LICENSE](LICENSE).
