import type { Diagnostic } from "@/metadata/model";

/**
 * Optional REST enrichment types (design section 3, WP5). Enrichment is best-effort and must
 * never overwrite authoritative OData facts; provenance and partial availability are tracked.
 */

export type EnrichmentStatus = "idle" | "loading" | "complete" | "partial" | "unavailable";

/** One entity catalogue row from `GET /Metadata/DataEntities`, normalised. */
export interface RestEntityInfo {
    /** Verified OData entity-set name used to match against the CSDL model. */
    entitySetName: string;
    /** Internal data-entity name (e.g. `CustCustomerV3Entity`), when supplied. */
    internalName?: string;
    /** Label id (e.g. `@SYS12345`), when supplied. */
    labelId?: string;
    isPublic?: boolean;
}

export interface RestMetadataResult {
    status: Exclude<EnrichmentStatus, "idle" | "loading">;
    entities: RestEntityInfo[];
    /** Number of pages successfully retrieved. */
    pages: number;
    diagnostics: Diagnostic[];
}

export interface LabelLookupResult {
    labelId: string;
    language: string;
    text: string | null;
}
