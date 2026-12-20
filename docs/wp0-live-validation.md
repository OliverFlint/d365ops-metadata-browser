# WP0 — live provider validation (F&O sandbox)

Design reference: `docs/operations-metadata-browser-design.md` §11 (WP0), §3, §6.1, §8.2, §12.1.

WP0 is the release gate that the contract in `docs/provider-contract.md` is confirmed against a real
Dynamics 365 Finance & Operations environment through the PPTB Operations provider. Until WP0
passes, the tool is validated only against synthetic fixtures.

## Prerequisites

- PPTB host with Operations (F&O) support, `minAPI >= 1.3.0` (record the exact host version).
- One F&O sandbox connection, plus a **second distinct** Operations connection for isolation tests.
- A custom data entity exposed publicly, if one is available.
- Signed-in identity with permission to read OData metadata (no elevated role required).

## Safety rules

- **No business records.** Only GET `/data/$metadata`, `/data/`, `/Metadata/DataEntities` and
  `/Metadata/Labels(...)`. Never query an entity set for rows.
- **No secrets in evidence.** Redact tokens, tenant/subscription ids, stack traces and any
  commercially sensitive custom schema names before committing anything.
- Treat captured labels/annotations as untrusted text.

## Capture procedure

1. Open the tool against the sandbox connection.
2. `Raw metadata` tab → **Copy** to take the CSDL (curate an excerpt if the document is large; the
   full document is typically tens of MB).
3. `Diagnostics` → **Copy report** for counts, timings and warnings (this is the primary evidence).
4. For the service document and REST enrichment samples, use the host dev tools or the request log
   if available; otherwise record the observed outcome (available / denied / unsupported).
5. Save raw captures outside the repo (e.g. `.wp0-captures/`, which is git-ignored) and keep the
   file path for the smoke test below.

## Automated checks you can run locally

```bash
# 0. No capture yet? Generate a large synthetic document to exercise the pipeline offline.
npm run wp0:generate -- --sets 1500
# -> .wp0-captures/synthetic-large-metadata.xml (git-ignored)

# 1. Parse a captured $metadata with the real parser and print counts/timings/warnings.
$env:WP0_CAPTURE = "D:\wp0-captures\sandbox-metadata.xml"
npm run wp0:smoke

# 2. Strip comments, scan for secret/URL leakage, and write a provenance stub.
npm run wp0:sanitize -- --in "D:\wp0-captures\sandbox-metadata.xml" `
    --out "tests/fixtures/csdl/sandbox-metadata.xml" `
    --provenance "tests/fixtures/csdl/sandbox-metadata.md" `
    --label "F&O sandbox"
```

The synthetic document from step 0 is **not** a substitute for a real capture; it only proves the
parser/search pipeline handles scale. `wp0:smoke` fails on fatal parse diagnostics
(`csdl-invalid-xml`, `csdl-doctype-rejected`, `csdl-missing-dataservices`, `csdl-no-schemas`,
`csdl-empty-document`) and reports object counts, parse duration and warning counts. Compare the
counts with the `Diagnostics` copy-report.

## Validation matrix

| ID | Check | Method | Expected | Evidence | Result |
| --- | --- | --- | --- | --- | --- |
| V-01 | Connection detection | Tool launch with F&O connection selected | Environment shown; no request issued before a valid connection | Diagnostics report | ☐ |
| V-02 | Core metadata GET | `Refresh` | `/data/$metadata` retrieved; status Ready; entity sets listed | Diagnostics report, Raw tab | ☐ |
| V-03 | Raw XML fidelity | Compare a displayed field/key with the Raw CSDL | Values match the CSDL exactly; namespaces preserved | Raw excerpt | ☐ |
| V-04 | Large response | Time the load on the full document | Document retrieved and parsed; no truncation; record size/time | `wp0:smoke` summary | ☐ |
| V-05 | Search performance | Search a common field name | Results under 200 ms (p95) on the reference desktop | Timing notes | ☐ |
| V-06 | Service document | Observe `/data/` attempt | Available → used to verify; denied/unsupported → core browsing unaffected | Diagnostics "Optional source failures" | ☐ |
| V-07 | REST enrichment | Observe `/Metadata/DataEntities` | Enrichment `complete`/`partial`/`unavailable`; never overwrites OData facts | Diagnostics enrichment row | ☐ |
| V-08 | Label lookup | Resolve a referenced label id | Label shown, or `unavailable` with no error | Diagnostics | ☐ |
| V-09 | Auth failure (401/403) | Use an identity/connection without metadata permission | Guidance shown; no empty-catalogue-as-success; stale snapshot preserved | Screenshot/report | ☐ |
| V-10 | Throttling (429) | If reproducible | `Retry-After` honoured with bounded backoff | Diagnostics | ☐ |
| V-11 | Unsupported endpoint | Deny an optional endpoint | Partial-result banner; core browsing intact | Diagnostics | ☐ |
| V-12 | Invalid content | (If reachable) non-XML body | Sanitised diagnostic; same-connection stale snapshot kept | Diagnostics | ☐ |
| V-13 | Connection switch | Switch to the second connection mid-session | Previous view/cache/index cleared; no cross-environment leakage | Two reports | ☐ |
| V-14 | Late response | Switch connection while a load is in flight | Superseded result discarded | Diagnostics | ☐ |
| V-15 | Same-connection failure | Make one refresh fail, then succeed | Failed refresh keeps snapshot with stale warning; success replaces it | Screenshots | ☐ |
| V-16 | Export correctness | Export JSON/CSV/Markdown for one entity and the catalogue | Selected scope only; no credentials or record data | Exported files | ☐ |
| V-17 | Themes & a11y | Toggle light/dark; keyboard-only navigation | Readable; focus visible; status not colour-only | Screenshots | ☐ |

## Exit criteria (WP0)

- [ ] Authenticated `$metadata` retrieved through the host with no workarounds (V-02, V-03).
- [ ] Full-size document parsed; size and duration recorded (V-04).
- [ ] Optional sources degrade gracefully and never block core browsing (V-06–V-08, V-11).
- [ ] Real error behaviour confirmed for 401/403 (and 429 if reproducible) (V-09, V-10).
- [ ] Connection switch/late-response isolation confirmed against two environments (V-13, V-14).
- [ ] At least one sanitised capture committed as a fixture with provenance (below).

## Sanitisation and fixture workflow

1. Run `npm run wp0:sanitize` to strip comments and flag secrets/URLs. It writes the cleaned XML and
   a provenance stub. It does **not** rewrite schema content.
2. Manually curate a representative excerpt (a handful of entity sets, one enum, one complex type,
   one bound action/function) if the full document is large; keep `Metadata/DataEntities` and
   `Labels` samples small.
3. Fill in the provenance stub and complete the review checklist (redactions, no secrets).
4. Place committed fixtures under `tests/fixtures/csdl/` (CSDL) and `tests/fixtures/rest/` (JSON),
   following the existing naming. See `tests/fixtures/csdl/live/README.md`.
5. Re-run `npm test` so the fixtures are exercised by the parser/search tests.

## Sign-off

| Field | Value |
| --- | --- |
| Validated by | |
| Date | |
| PPTB host + version | |
| Environments (names) | |
| Full metadata size / parse time | |
| Open issues | |
