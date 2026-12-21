# Fixture provenance: F&O sandbox (ProjOps)

| Property | Value |
| --- | --- |
| Fixture file | `sandbox-excerpt.xml` |
| Source | PPTB Operations provider, `GET /data/$metadata` |
| Captured | 2026-12-20 |
| Environment | F&O sandbox (environment identifier withheld) |
| Host / PPTB version | PPTB desktop with the Operations provider (`features.minAPI` 1.3.0) |
| Size (capture) | 54,094,626 bytes (4,761 entity sets/types, 2,433 enums, 481 actions) |
| Size (excerpt) | 234,446 bytes |
| Reduction | Selected objects copied verbatim; all other schema content omitted |
| Redactions applied | None required: the CSDL carries no environment identifiers, credentials or record data |
| Entity sets | CustomersV3, CustomerGroups, SystemNotifications |
| Entity types | SystemNotification, CustomerGroup, CustomerV3 |
| Enum types | 29 referenced enums (NoYes, Timezone, SystemNotificationState, CustVendorBlocked, …) |
| Complex types | none (this environment exposes no `ComplexType`) |
| Operations | LedgerBalanceControlEntityCOAFieldCustomLookup |
| Review status | Reviewed — metadata only, no identifiers or record data |
| Known limitations | Curated subset. 52 `csdl-unresolved-reference` warnings are expected because the selected types reference omitted types (navigation targets and a few property types). |

## How it was produced

```powershell
# Raw capture kept outside the repo (git-ignored scratch)
robocopy "D:\wp0-captures" ".wp0-captures" "Untitled-1.xml"

# Curated, verbatim excerpt + this provenance stub
node scripts/curate-csdl.mjs --in ".wp0-captures/Untitled-1.xml" `
  --out "tests/fixtures/csdl/sandbox-excerpt.xml" `
  --provenance "tests/fixtures/csdl/sandbox-excerpt.md" `
  --label "F&O sandbox (ProjOps)" --sets 3 `
  --prefer CustomersV3,CustomerGroups,SystemNotifications
```

## Review checklist

- [x] No tokens, credentials, tenant/subscription ids or signed URLs are present.
- [x] The excerpt contains metadata only (no business record data).
- [x] Object names are public F&O schema names.
- [x] `npm test` passes with the excerpt in place (`tests/unit/metadata/sandboxExcerpt.test.ts`).
