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

## What it does

- Connects through the Operations provider and shows the active F&O environment.
- Retrieves and parses OData CSDL metadata (`/data/$metadata`) into a normalised metadata graph,
  off the main thread so large documents do not freeze the UI.
- Browses and searches entity sets, entity types, fields, keys, navigation properties, enums,
  complex types, actions and functions.
- Opens each object in its **own tab** in the main panel; selecting an already-open object
  switches to its existing tab.
- Recognises the `Microsoft.Dynamics.OData.Core.V1` annotation vocabulary — required, read-only,
  allow-edit, label, AX type, configuration key, lookup and dimension terms are shown on fields
  and in the annotation lists.
- Shows the raw CSDL, and copies names, keys and relative endpoints via the host clipboard.
- Exports the selected object (or the catalogue) as JSON, CSV or Markdown, mirroring the detail
  panel and its tabs, with an optional raw-CSDL section.
- Offers optional REST metadata enrichment (`/Metadata/DataEntities`, labels) and a diagnostics
  view.

## Screenshots

![Operations Metadata Browser showing the explorer, open-object tabs and a Fields grid](docs/images/overview.png)

Additional images and capture guidance: [`docs/images/README.md`](docs/images/README.md).

## Install and load in PPTB

```bash
npm install
npm run build      # emits dist/ ; dist/index.html is the PPTB entry point
```

The manifest declares `features.connectionTypes: ["financeOperations"]` and
`features.minAPI: "1.3.0"`, so PPTB only offers F&O connections to this tool. Load the built
package through the PPTB tool loader, or point PPTB at this folder during development
(`npm run dev` for the Vite dev server).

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
- **Curated fixtures.** The committed CSDL fixtures are curated subsets of a real capture, so they
  contain deliberate unresolved references (see the fixture provenance files).
- **Live validation is partial.** Core retrieval, large-document handling and graceful
  degradation are validated; authentication failures, throttling and two-environment isolation
  are still open (see `docs/wp0-live-validation.md`).

## What this tool changes

**Nothing.** This tool performs no destructive operations: it does not create, update or delete
data or metadata, does not execute actions or functions, and does not modify the environment in
any way. There is no "What this tool changes" list to maintain because the tool only reads.

## Data and network use

- **No external endpoints.** The tool declares **no `cspExceptions`**. It talks only to the host
  through `window.financeOperationsAPI`, which the host routes to the selected F&O environment's
  `/data` endpoint. There are no publisher-controlled endpoints.
- **No telemetry.** Nothing is sent to the publisher or any third party. No analytics, no usage
  reporting, no lead capture.
- **No credentials.** The tool never reads, stores, logs or exports tokens or secrets; the host
  owns authentication.
- **Metadata only.** Exports contain schema information. The environment URL is included only when
  the user explicitly ticks "Include environment URL". Business record values are never queried.

## Troubleshooting

| Symptom | Cause / action |
| --- | --- |
| "No Operations connection" guidance is shown | Assign an F&O connection to the tool in PPTB, or the active connection is Dataverse |
| Enrichment shows "Not attempted" | Expected: enrichment is opt-in and usually unreachable through this provider |
| Enrichment shows "Unavailable" | The provider refused the `/Metadata/...` request; core browsing is unaffected |
| Stale-data banner after a refresh | The last refresh failed; the previous snapshot is still shown. Use Refresh to retry |
| A type shows "not present in this metadata snapshot" | The entity set references a type that was not returned (curated fixture or a partial document) |
| A very large environment feels slow to open | Parsing happens off-thread; the first load still has to transfer and parse the document |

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

`npm install` uses the committed `.npmrc` (`legacy-peer-deps=true`): npm's peer resolver crashes
on this dependency graph, and legacy peer handling installs the same tree deterministically.

### Packaging notes

- `configurations.repository` and `configurations.readmeUrl` are **placeholders** and must point at
  the real, publicly reachable repository and a README URL that is *not* hosted on `github.com`
  (for example a `raw.githubusercontent.com` URL). The validator reports them as inaccessible until
  they are set.
- `npm run validate` currently reports one **false positive**: `features.connectionTypes` is
  rejected by the published `pptb-validate` 1.0.5, which predates Operations-provider support. The
  F&O-capable host accepts it (see `docs/provider-contract.md`), so the key is kept.
- `@pptb/types` (and its `pptb-validate`) will be updated when the Operations-API-capable PPTB is
  released. At that point, replace the vendored host typings in `src/types/host.d.ts` with the
  published declarations (including `financeOperationsAPI.d.ts`) and re-run `npm run validate`.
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
- `npm audit` reports **0 vulnerabilities**; the dependency tree is kept current (Vite 7, Vitest 4,
  React 18, fast-xml-parser 5).

## Naming and attribution

- `displayName` is **Operations Metadata Browser** — it describes what the tool does, with no
  publisher branding, suite naming, implied endorsement or keyword stuffing.
- The npm package is scoped to the publisher: `@oliverflint/operations-metadata-browser`. The
  scope identifies the publisher; the `displayName` identifies the tool.
- This is an original tool, not a port of an XrmToolBox or other PPTB tool, so no port credits are
  required.
- Maintainer: **Oliver Flint** (`contributors`), reachable via the npm profile link in
  `package.json`.

## Verification readiness (Tool Maturity Model)

Status against the required reviewer checklist. See `docs/wp0-live-validation.md` for the
underlying validation evidence.

| Required item | Status |
| --- | --- |
| README quality (UI image, what it does, install/run) | ✅ Sections above; **a real screenshot still needs to be added** at `docs/images/overview.png` |
| CSP exceptions documented | ✅ No `cspExceptions` are declared — the tool needs none |
| No critical or high CVEs | ✅ `npm audit` reports 0 vulnerabilities |
| No deprecated PPTB APIs | ✅ Uses only the current Toolbox API, Operations provider API and file-system/clipboard utilities |
| Reacts to the PPTB app theme | ✅ Light and dark themes; status is never conveyed by colour alone |
| Has an icon | ✅ `public/icon.svg`, referenced by the top-level `icon` field and bundled under `dist/` |
| Version 1.0.0 or greater | ✅ `1.0.0` |
| Healthy bug response | ➖ Depends on the issue tracker once published |
| Active contributor | ✅ Named in `contributors` |
| Up to date with breaking changes | ✅ Toolchain current (Vite 7, Vitest 4, fast-xml-parser 5) |
| Meets 2 of 3 usage metrics (MAU, downloads, reviews) | ➖ Requires marketplace usage; a reviewer may waive this for a new tool |

## License

MIT. See [LICENSE](LICENSE).
