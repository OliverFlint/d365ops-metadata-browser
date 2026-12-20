# Operations Metadata Browser

> High-level design and implementation plan for the Power Platform ToolBox (PPTB).

| Document property | Value |
| --- | --- |
| Version | 0.1 |
| Status | Proposed |
| Date | 20 December 2026 |
| Target release | Initial PPTB Dynamics 365 Operations provider release |
| Target platform | Dynamics 365 Finance & Operations (F&O) |
| Proposed tool name | Operations Metadata Browser |
| Proposed repository | `operations-metadata-browser` |

## 1. Overview

The Operations Metadata Browser is a read-only PPTB tool for discovering and understanding the integration-facing metadata of a connected Dynamics 365 Finance & Operations environment.

The tool will launch alongside the new PPTB Operations API provider, providing an immediately useful developer experience and a reference implementation for other tool makers adopting the provider.

It will expose the OData service model through a searchable, navigable interface, optionally enriched with information from the standard F&O REST metadata service. No custom X++ package or additional F&O deployment will be required for the initial release.

### 1.1 Objectives

- Make F&O integration metadata accessible without manually inspecting large XML documents.
- Help developers identify entity collection names, fields, types, composite keys, navigation properties and exposed operations.
- Provide a familiar experience for existing Dataverse and PPTB users.
- Demonstrate host-managed authentication, connection lifecycle and authenticated Operations requests.
- Establish a reusable metadata model that can support future schema comparison, code generation and AOT-related tooling.

### 1.2 Intended users

| Persona | Typical use case |
| --- | --- |
| Integration developer | Discover entity endpoints, key fields, request types and relationships. |
| F&O technical consultant | Inspect standard and custom integration-facing entity definitions. |
| Dataverse developer | Understand F&O data entities and the contracts used in cross-platform integrations. |
| Solution architect | Investigate exposed data contracts and produce integration documentation. |
| PPTB tool maker | Learn how to consume the Operations provider through a working example. |

## 2. Scope

### 2.1 Initial release (MVP)

| ID | Capability | Priority |
| --- | --- | --- |
| MB-01 | Connect using the PPTB Operations API provider and display the active environment. | Must |
| MB-02 | Retrieve and parse OData CSDL metadata, including multiple namespaces and containers. | Must |
| MB-03 | Browse and search exposed entity sets, entity types, properties and enum types. | Must |
| MB-04 | Display field types, nullability, available facets and declared OData keys. | Must |
| MB-05 | Browse navigation properties, target types and declared navigation bindings. | Must |
| MB-06 | Browse exposed actions and functions, where present, including parameters and return types. | Must |
| MB-07 | Browse complex types and their properties, where present. | Must |
| MB-08 | Inspect raw service metadata and copy entity names, field names and relative endpoints. | Must |
| MB-09 | Cache metadata in memory and support explicit refresh and connection changes. | Must |
| MB-10 | Export selected metadata in JSON, CSV and Markdown formats. | Must |
| MB-11 | Integrate with PPTB themes, notifications and host-supported file export. | Must |
| MB-12 | Enrich the entity catalogue using `/Metadata/DataEntities`, where supported and permitted. | Should |
| MB-13 | Resolve explicitly referenced label IDs through the REST metadata service, where available. | Should |
| MB-14 | Provide a diagnostics view showing retrieval, parsing and enrichment status. | Should |

### 2.2 Out of scope for MVP

- Creating, updating or deleting F&O records, or executing OData actions/functions.
- Data preview, OData query execution and query builder functionality.
- Direct SQL access, physical database schema discovery or full Application Object Tree (AOT) inspection.
- X++ source browsing, table/EDT discovery, cross-reference analysis and security role inspection.
- Environment comparison, persistent metadata snapshots and code generation.
- Dataverse virtual table and dual-write mapping discovery.
- Any dependency on an optional F&O companion package.

These exclusions keep the initial release focused on the new provider and minimise deployment and security barriers.

## 3. Metadata sources and discovery

All requests are authenticated by the PPTB host and relative to the selected Operations environment. The browser uses GET requests only.

| Source | Purpose | MVP handling |
| --- | --- | --- |
| `GET /data/$metadata` | XML CSDL: entity sets, entity types, properties, keys, enums, complex types, navigation properties, actions/functions and annotations where exposed. | Required; authoritative for the OData contract. |
| `GET /data/` | OData service document listing available collections. | Optional; verify or enrich the catalogue. |
| `GET /Metadata/DataEntities` | REST metadata service entity catalogue. | Optional; enrich by matching verified identifiers, following service pagination if present. |
| `GET /Metadata/Labels(Id='…',Language='…')` | Retrieve individual labels using an explicit ID and language. | Optional; lazy lookup and caching. |

The standard OData service exposes public-enabled data entities. The REST metadata service has a separate catalogue and may expose different information. An entity listed there must not be presented as having an OData endpoint unless its entity set is confirmed in the OData model.

### 3.1 Interpretation rules

- Distinguish the public entity collection name, fully qualified OData type name and internal entity name (when available). Never derive one from another by pluralisation or naming convention alone.
- Preserve fully qualified names, namespace aliases and object kind. Identically named entities and enums must not overwrite each other.
- Resolve entity sets to types using CSDL references, including inherited properties and keys where declared.
- Display declared keys in order, including all parts of composite keys. Do not describe them as physical SQL primary keys.
- Present explicit navigation properties and their cardinality/constraints where defined; do not infer physical table relationships from field names.
- Show `dataAreaId` and any documented company-related metadata without assuming its presence establishes the complete company access or storage model.
- Distinguish explicit values, CSDL-defined defaults and unknown/unavailable information. Nullability is not proof of business-requiredness; metadata is not proof of CRUD permission.
- Preserve unrecognised annotations and unresolved references for inspection rather than silently inventing values.
- Functions and actions are discoverable only to the extent that the environment publishes them. An empty collection is valid.

## 4. User experience

### 4.1 Layout

```text
+----------------------------------------------------------------------------+
| Operations Metadata Browser               Environment: F&O Sandbox [Ready] |
| [Refresh] [Export]                         [Search all metadata...........] |
+--------------------------+-------------------------------------------------+
| EXPLORER                 | CustomersV3                                    |
|                          | /data/CustomersV3                      [Copy]   |
| Data entities            |-------------------------------------------------|
|   CustomersV3            | Overview | Fields | Keys | Navigation | Raw     |
|   VendorsV2              |                                                 |
|   SalesOrderHeadersV2    | Field               Type           Key Nullable |
|                          | CustomerAccount     Edm.String      Yes No      |
| Enum types               | dataAreaId          Edm.String      Yes No      |
| Complex types            | CurrencyCode        Edm.String       No Yes     |
| Actions                  |                                                 |
| Functions                |                                                 |
+--------------------------+-------------------------------------------------+
| Metadata retrieved: [timestamp]          OData: Ready | Enrichment: Optional|
+----------------------------------------------------------------------------+
```

*Illustrative layout and schema values; they are not a verified definition of CustomersV3.*

### 4.2 Explorer and detail views

| View | Information and interactions |
| --- | --- |
| Entity overview | Collection and type names, relative endpoint, base type, available internal name/label, annotation summary and related operations. |
| Fields | Name, qualified type, collection flag, key indicator, nullability, maximum length, precision, scale and available annotations; link to enum/complex types. |
| Keys | Ordered key properties, types and copyable field names. |
| Navigation | Target type, target collection if bound, collection/single value, partner, referential constraints where declared; navigate to target. |
| Enum | Qualified name, underlying type, flags indicator and member values; resolve labels only where available. |
| Complex type | Base type, structural properties and declared navigation properties. |
| Action/function | Qualified name, overload signature, binding type, parameters, return type and annotations; no execution control. |
| Raw metadata | Original XML document and selected object fragments where supported; searchable, copyable, read-only. |
| Diagnostics | Active source, load durations, object counts, warnings, last successful refresh and optional-source failures. |

### 4.3 Search and interaction

- Case-insensitive global search by collection, type, field, enum member and operation name; include labels when resolved.
- Group results by object kind, rank exact matches above partial matches and navigate directly to matching objects/fields.
- Support field sorting/filtering, keyboard navigation, virtualised lists and accessible focus states.
- Show meaningful loading, disconnected, empty, partial failure and stale-data states.
- Copy names and relative endpoints through PPTB's supported clipboard API.
- Exports operate on the selected object or explicitly selected scope; preview counts before exporting the entire catalogue.

## 5. Solution architecture

The tool is a PPTB-hosted React/TypeScript web application. Keep host integration, metadata acquisition, parsing, domain modelling and presentation separate.

```mermaid
flowchart TD
    UI[React UI] --> APP[Application services and state]
    APP --> CACHE[Connection-scoped cache]
    APP --> INDEX[Search index]
    APP --> EXPORT[Export service]
    APP --> SRC[Operations metadata source]
    SRC --> ADAPTER[PPTB Operations adapter]
    ADAPTER --> HOST[PPTB host and Operations API provider]
    HOST --> FO[D365 Finance and Operations]
    SRC --> PARSER[CSDL parser and REST enrichment mapper]
    PARSER --> MODEL[Normalised metadata graph]
    MODEL --> CACHE
    MODEL --> INDEX
    MODEL --> EXPORT
```

| Component | Responsibility |
| --- | --- |
| PPTB adapter | Translate tool requests to the released Operations API contract; subscribe to host lifecycle events. |
| Operations metadata source | Retrieve core and optional metadata, validate response types and assemble source diagnostics. |
| CSDL parser | Parse XML safely and resolve aliases, inheritance, containers, references and operation overloads. |
| REST enrichment mapper | Correlate supplemental entity metadata and labels without overwriting authoritative OData facts. |
| Normalised model | Typed graph with stable identities, provenance and diagnostics; independent of React and PPTB. |
| Metadata store/cache | Maintain load state, active connection generation, last successful snapshot and refresh lifecycle. |
| Search index | Build a lightweight searchable index of entities, fields, types and operations. |
| Export service | Produce deterministic JSON, CSV and Markdown from the normalised graph. |
| Presentation | Explorer, detail views, search, export and status/diagnostics. |

### 5.1 Suggested technology choices

| Area | Recommendation |
| --- | --- |
| Scaffold/build | Official PPTB React scaffold, TypeScript, Vite |
| Host typings | Released PPTB SDK typings compatible with the Operations provider |
| UI | React; use PPTB-compatible theme and established component conventions |
| XML parsing | `fast-xml-parser` or equivalent after validating namespace handling and safe parser configuration |
| State | React context/reducer or Zustand; keep connection and load state explicit |
| Large lists | TanStack Virtual or equivalent; add a grid library only if needed |
| Testing | Vitest, React Testing Library, host-level smoke tests |

Dependency selections are proposals, not hard requirements. Avoid introducing large UI/editor dependencies unless justified by the MVP.

### 5.2 Proposed source layout

```text
operations-metadata-browser/
  src/
    app/                       # Application shell and providers
    infrastructure/pptb/       # Host and Operations API adapter
    metadata/
      sources/                 # OData CSDL and REST metadata acquisition
      csdl/                    # XML parsing and reference resolution
      model/                   # Normalised types and identities
      enrichment/              # Optional metadata merge and labels
      search/                  # Index and ranking
      export/                  # JSON, CSV and Markdown formatters
    features/
      explorer/
      entities/
      types/
      operations/
      raw-metadata/
      diagnostics/
    state/                     # Connection and load lifecycle
    components/                # Shared UI components
  tests/
    fixtures/                  # Sanitised synthetic CSDL/REST samples
    unit/
    integration/
  docs/
  package.json
  README.md
```

Start with a single tool repository and pure TypeScript metadata modules. Extract a shared npm library only when another tool has a concrete need for it. This avoids adding package publishing complexity to the launch release while preserving reuse.

## 6. PPTB Operations provider integration

The provider owns authentication, token acquisition/refresh, environment selection, authorised network access and host-side security policy. The tool must not acquire its own tokens, read credentials or make direct cross-origin requests to F&O.

The following interface is an **illustrative internal adapter**, not a claim about the public SDK names or signatures:

```typescript
interface OperationsMetadataTransport {
  getConnection(): Promise<OperationsConnectionContext | null>;
  get(path: string, options?: {
    accept?: string;
  }): Promise<MetadataResponse>;
  onConnectionChanged(handler: () => void): () => void;
}

interface OperationsConnectionContext {
  connectionId: string;
  environmentUrl: string;
}

interface MetadataResponse {
  status: number;
  contentType?: string;
  body: string | unknown;
}
```

Adapt these methods to the actual host contract; if the SDK rejects HTTP errors rather than returning status codes, normalise those errors in the adapter. Add request cancellation only where the SDK supports it; otherwise discard responses from superseded connection generations.

### 6.1 Provider launch dependencies

| Dependency | Required behaviour |
| --- | --- |
| Connection context | Detect an Operations-enabled active connection and its stable identity. |
| HTTP GET | Send authenticated relative requests to the selected F&O environment. |
| Raw XML | Preserve XML text for `/data/$metadata` without forcing JSON deserialisation or corrupting namespaces. |
| JSON | Return parsed or parseable JSON for service documents and optional REST metadata. |
| Response/error contract | Distinguish authentication, authorisation, unsupported endpoints, throttling and connectivity failures; expose sufficient response details for diagnosis. |
| Lifecycle | Receive connection changes and tool disposal events or equivalent host-supported notifications. |
| Host utilities | Support theme, clipboard and approved export/file operations. |
| Registration | Declare the tool's Operations provider dependency and minimum compatible host version using the released manifest contract. |

**Release gate:** confirm the concrete Operations API signatures, manifest fields, host support, response-size limits and endpoint routing before implementation is locked. The tool must not ship using provisional global API names or unofficial bypasses.

## 7. Normalised metadata model

Use a versioned metadata graph rather than shaping the internal model around an explorer tree. An entity set and an entity type are separate objects; multiple sets may reference the same type. Keep unresolved links rather than losing source metadata.

```typescript
type MetadataKind = 'entitySet' | 'entityType' | 'complexType'
  | 'enumType' | 'action' | 'function';

type MetadataSource = 'odata-csdl' | 'odata-service-document' | 'rest-metadata';

interface MetadataNode {
  id: string;                 // kind + qualified name; signature for overloads
  kind: MetadataKind;
  name: string;
  qualifiedName: string;
  annotations: Annotation[];
  provenance: MetadataSource[];
}

interface TypeReference {
  qualifiedName: string;
  isCollection: boolean;
}

interface PropertyMetadata {
  name: string;
  type: TypeReference;
  nullable?: boolean;        // resolved CSDL value, not business validation
  maxLength?: number | 'max';
  precision?: number;
  scale?: number | string;
  annotations: Annotation[];
}

interface EntityTypeMetadata extends MetadataNode {
  kind: 'entityType';
  baseType?: string;
  declaredKeys: string[];
  properties: PropertyMetadata[];
  navigationProperties: NavigationMetadata[];
}

interface EntitySetMetadata extends MetadataNode {
  kind: 'entitySet';
  containerName: string;
  entityType: string;
  relativeEndpoint: string;
  navigationBindings: NavigationBinding[];
}
```

Supporting types such as `Annotation`, `NavigationMetadata`, `NavigationBinding`, enum members, complex types and operation signatures will be defined during detailed design. Model identifiers for entity sets must include their container; operation identifiers must distinguish overloads. Preserve declared versus effective inherited keys and properties. Track enrichment provenance at field level where sources can disagree, and retain raw values when they cannot be represented losslessly.

The internal model is intentionally extensible but will not attempt to represent all AOT concepts in the MVP. Future AOT tools can introduce separate source-specific models linked to the OData model using verified mappings.

## 8. Runtime behaviour

```mermaid
sequenceDiagram
    participant U as User
    participant T as Metadata Browser
    participant P as PPTB Operations Provider
    participant F as F&O
    U->>T: Launch tool
    T->>P: Get active connection
    P-->>T: Operations connection context
    T->>P: GET /data/$metadata
    P->>F: Authenticated GET
    F-->>P: XML CSDL
    P-->>T: Raw response
    T->>T: Parse, resolve references, index and render
    opt Optional REST enrichment
        T->>P: GET /Metadata/DataEntities
        P->>F: Authenticated GET
        F-->>P: JSON response or error
        P-->>T: Response or error
        T->>T: Enrich catalogue or report partial availability
    end
    U->>T: Search and browse
    T->>T: Use in-memory metadata
    U->>T: Refresh
    T->>T: Reload and replace snapshot on success
```

### 8.1 Cache and connection lifecycle

- Store one current in-memory snapshot keyed by host connection identity and normalised environment URL. Do not persist metadata automatically in the MVP.
- On connection change, immediately clear the previous view, cache, search index and label lookups; start a new load only for a valid Operations connection.
- Tag asynchronous requests with a connection/load generation to prevent late responses or labels from populating the wrong environment.
- Reuse the snapshot during browsing; deduplicate concurrent loads and explicit label lookups.
- On same-connection refresh failure, keep the last successful snapshot visible with a prominent stale-data warning. Never reuse it for another connection.
- Release event subscriptions and discard pending results on disposal.

### 8.2 Failure handling

| Scenario | Expected outcome |
| --- | --- |
| No compatible connection | Show instructions to select an Operations connection; do not issue requests. |
| HTTP 401/403 | Show authentication/permission guidance; use host-supported reauthentication if available. |
| Required metadata endpoint missing | Report incompatibility or endpoint error; do not show an empty catalogue as success. |
| Optional endpoint unavailable or denied | Retain core OData browsing; report partial enrichment and allow retry. |
| HTTP 429 / transient 5xx | Honour `Retry-After` if available; use bounded backoff for safe GETs, coordinating with host retry behaviour. |
| Invalid XML / unexpected content | Reject invalid response; show sanitised diagnostic information and preserve same-connection stale snapshot if one exists. |
| Unresolved reference or unknown annotation | Retain unaffected objects and surface a parsing warning. |
| Superseded request | Ignore result and prevent cross-connection metadata leakage. |

## 9. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Security | GET-only tool adapter; host-managed authentication; no tokens, passwords or secrets in the UI, logs or exports. |
| Least privilege | Use the connected identity's actual permissions. Do not request system administrator privileges by default or imply metadata access grants record access. |
| Data handling | No record retrieval, external metadata transfer, or automatic disk persistence. Exports are user-initiated and may contain commercially sensitive custom schema names. |
| XML safety | Disable/reject DTDs and external entity processing; do not resolve external CSDL references by arbitrary network requests. Treat labels and annotations as untrusted text. |
| Export safety | Escape CSV cells that could be interpreted as spreadsheet formulas; escape Markdown table delimiters and control characters. |
| Performance | Parse once per refresh, index once per successful snapshot, virtualise large lists; move parsing/indexing off the UI thread if profiling warrants it and the host supports it. |
| UX performance target | Search response under 200 ms (p95) for an agreed representative large fixture on the reference desktop; measure rather than assume. |
| Compatibility | Verify each PPTB host that ships Operations support; use host abstractions, not Electron or Node-only APIs in the webview. |
| Accessibility | Keyboard-operable tree and grid, visible focus, sufficient contrast, status indicators that do not rely on colour alone. |
| Diagnostics | Record timing, endpoint category, status and parser warnings locally; avoid logging full metadata by default. |
| Maintainability | Pure parser/model/export modules, typed boundaries, sanitised regression fixtures and clear public provider usage examples. |

## 10. Export design

| Format | Intended use |
| --- | --- |
| JSON | Versioned, structured metadata for offline processing and future comparison tooling. Include export version, retrieval time, source/provenance and selected scope. |
| CSV | Tabular entity, field, key or enum-member inventory; use consistent columns and repeat entity identifiers for multi-entity exports. |
| Markdown | Human-readable entity contract with endpoint, field table, keys, navigation and available operations. |

Support a selected entity/type export and full catalogue export. Include the environment identifier only when explicitly selected by the user, and never include credentials or record values. Raw CSDL may be copied/saved separately via host utilities. Full exports should be deterministic apart from explicit snapshot metadata such as timestamps.

## 11. Implementation plan

The following work packages are ordered by dependency rather than fixed calendar dates. Prioritise end-to-end connectivity early because the tool is also a provider showcase.

| WP | Work package | Key deliverables | Exit criteria |
| --- | --- | --- | --- |
| WP0 | Provider validation | Confirm SDK/manifest contract, test raw XML, service access, lifecycle and large responses in a real F&O sandbox. Capture sanitised fixtures. | Authenticated metadata can be retrieved through the host without workarounds. |
| WP1 | Foundation | Scaffold React tool, host adapter, connection states and development/test harness. | Tool launches and switches Operations connections correctly. |
| WP2 | Metadata engine | CSDL parser, normalised graph, reference resolution, diagnostics, fixtures and unit tests. | Core object kinds, keys, namespaces and references are parsed accurately. |
| WP3 | Explorer UX | Search, entity/type/operation details, cross-navigation, raw XML and virtualised lists. | Users can discover an entity and its integration contract without reading raw XML. |
| WP4 | Lifecycle and export | Refresh/cache behaviour, error states, clipboard, JSON/CSV/Markdown exports and performance profiling. | No stale cross-connection data; exports reflect selected metadata. |
| WP5 | Optional enrichment | REST entity catalogue, identifier matching, lazy label lookup and partial-failure UI. | Core browsing remains functional with REST metadata disabled or denied. |
| WP6 | Release readiness | Security review, live integration checks, supported-host testing, documentation and marketplace package. | Acceptance criteria met; tool and provider releases coordinated. |

WP5 may be deferred if the provider launch date or REST metadata availability makes enrichment impractical. It must not block the core OData browser. No effort estimate is committed until WP0 validates the provider and representative metadata sizes.

## 12. Test strategy and acceptance criteria

### 12.1 Test coverage

- **Unit:** multiple schemas and aliases; entity-set/type name differences; duplicate names across object kinds; inherited properties and composite keys; complex/collection types; enum values; bound/unbound operations and overloads; navigation bindings; invalid XML, unknown annotations and unresolved references; deterministic and safe exports.
- **Integration:** mock host adapter responses; delayed response during connection changes; failed refresh; missing/denied optional endpoints; pagination; label lookup cache; rate limits; content-type errors; host clipboard/export behaviours.
- **Live environment:** at least one F&O sandbox, including a custom entity if available, plus a second distinct Operations connection for isolation testing. Compare representative parsed definitions with original CSDL and verify the host's real error behaviour. Do not retrieve business records for these tests.
- **UI and performance:** keyboard navigation, light/dark themes, large metadata fixture, responsive layouts and repeated refresh/switch operations. Test each host advertised as supported by the release.

### 12.2 MVP acceptance criteria

- [ ] A user with a valid Operations connection can load metadata using the released PPTB API provider without installing an F&O package.
- [ ] The browser lists entity sets and correctly distinguishes them from their types and internal names.
- [ ] A user can search for a field or entity and inspect keys, types, nullability, navigation properties and exposed operations.
- [ ] Enum members, complex types and operation overloads are represented accurately where present.
- [ ] The original CSDL is inspectable and representative displayed values match it.
- [ ] JSON, CSV and Markdown exports contain the selected schema and no credentials or business record data.
- [ ] Browsing requires no repeated metadata network requests; explicit refresh replaces a successful snapshot.
- [ ] Connection switches, failed refresh and late responses do not expose another environment's metadata.
- [ ] Core functionality works when the optional REST metadata service is unavailable or forbidden.
- [ ] The agreed large-fixture search target is met, or a documented exception is accepted before release.
- [ ] The tool performs no mutation requests, does not execute actions/functions and does not bypass host authentication.
- [ ] Tool packaging, provider dependency, documentation and smoke tests are approved for the advertised PPTB hosts.

## 13. Risks and dependencies

| Risk / dependency | Impact | Mitigation |
| --- | --- | --- |
| Operations provider contract changes during development | Rework or launch incompatibility | Isolate SDK calls in one adapter; agree provider integration tests and release version together. |
| Large XML responses or webview message-size constraints | Slow startup or failed load | Validate early in WP0, profile parsing, assess transport limits and worker support. |
| Metadata varies across F&O application versions and customisations | Parser errors or misleading display | Use standards-aware parsing, multiple fixtures, warnings and live validation. |
| REST metadata fields or access vary | Incomplete enrichment | Treat enrichment as optional; expose source availability and match only verified identifiers. |
| Confusion between OData and AOT schema | Incorrect integration decisions | Label metadata as service contracts; explicitly exclude physical table/AOT claims. |
| Accidental cross-environment cache exposure | Disclosure of custom schema | Connection-scoped cache, generation guards, teardown and regression tests. |
| Host feature parity | Unsupported VS Code or desktop behaviour | Advertise only tested hosts with released Operations support; share host-compatible UI code. |
| Scope creep into data explorer or AOT browser | Delayed flagship release | Enforce MVP exclusions and maintain separate roadmap/backlog. |

## 14. Roadmap

| Phase | Candidate enhancements |
| --- | --- |
| 1.0 — Launch | Core read-only Metadata Browser alongside the Operations provider. |
| 1.x — Developer productivity | Improved label/annotation support, endpoint examples, metadata snapshots and generated documentation. |
| 2.x — Schema management | Environment comparison, breaking contract detection, integration contract validation and reusable comparison engine. |
| Separate tooling | Operations OData Studio / Data Explorer for query execution and record inspection; Operations Type Generator for TypeScript and C# contracts. |
| Separate AOT initiative | Local package import or optional AOT metadata provider; table/EDT discovery, dependency analysis and verified links between AOT objects and OData entities. |

The initial browser should be designed for reuse by these tools, but a full AOT browser is not a dependency or a promised capability of the standard Operations provider.

## 15. Release and publication

- Publish an open-source repository (licence and npm scope to be agreed) with a PPTB-compliant package manifest and compatibility declarations.
- Include installation requirements, supported hosts, screenshots, limitations, example workflow and troubleshooting in the README.
- Include a short developer guide demonstrating provider usage, authentication boundaries, metadata GET requests and connection handling.
- Submit for PPTB marketplace review, coordinate release with the provider maintainers and publish a short demonstration showing entity discovery, keys, enums and export.
- Define success as a useful independent tool and a reproducible reference for other F&O tool developers, rather than maximum feature count at launch.

## 16. Decisions and open questions

| Topic | Proposed decision / open question |
| --- | --- |
| Tool naming | Operations Metadata Browser; confirm repository/package naming and publisher. |
| Architecture | Single React tool with reusable pure TypeScript metadata modules. |
| Scope | OData-first, read-only; REST enrichment optional; AOT deferred. |
| Provider contract | Confirm exact API namespace, SDK version, request/response shape, connection events and manifest declaration with the in-progress provider implementation. |
| Host support | Confirm whether desktop and VS Code releases both include Operations connectivity at launch. |
| REST metadata | Verify actual response shape, available properties, paging and permissions in target environments before mapping. |
| Performance | Agree fixture sizes, reference hardware and acceptable initial load time after measuring actual metadata. |
| Release ownership | Confirm review process, package scope, open-source licence and coordinated release target. |

## 17. References

- [Microsoft Learn — Service endpoints overview](https://learn.microsoft.com/dynamics365/fin-ops-core/dev-itpro/data-entities/services-home-page): standard REST metadata service and authentication.
- [Microsoft Learn — Open Data Protocol (OData)](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/data-entities/odata): public entities, keys, annotations and company behaviour.
- [Microsoft Learn — Data entities overview](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/data-entities/data-entities): data entity concepts and public API exposure.
- [Microsoft Learn — Entity modelling](https://learn.microsoft.com/en-us/dynamics365/fin-ops-core/dev-itpro/power-platform/entity-modeling): F&O entity and key considerations in cross-platform scenarios.
- [PPTB — Tool Development Guide](https://docs.powerplatformtoolbox.com/tool-development): host architecture and tool development conventions.
- [PPTB — API Reference](https://docs.powerplatformtoolbox.com/tool-development/api-reference): existing host utilities and API conventions.
- [PPTB — ToolBox Development](https://docs.powerplatformtoolbox.com/toolbox-development): desktop and VS Code host architecture.
- [PPTB — Tool scaffolding](https://github.com/PowerPlatformToolBox/generator-pptb): official tool generation workflow.

References reviewed on 20 December 2026. The in-progress Operations provider implementation and live F&O responses were not inspected for this design; proposed integration details must be validated in WP0.
