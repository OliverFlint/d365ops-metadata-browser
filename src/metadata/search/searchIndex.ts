import type { MetadataGraph, MetadataKind } from "@/metadata/model";

/**
 * Lightweight search index (design section 4.3). Pure and React/PPTB-free.
 *
 * Ownership: "Metadata Engine" workstream. This skeleton exposes the contract and returns
 * no hits so the UI can compile before the index is implemented.
 */

export interface SearchEntry {
    /** Object id (see `metadata/model/ids`). */
    id: string;
    kind: MetadataKind;
    /** Simple object name (entity set, type, operation, or owning type for fields). */
    name: string;
    qualifiedName: string;
    /** Field / enum-member / navigation name when the entry is a member rather than an object. */
    field?: string;
    /** Resolved label, when enrichment supplied one. */
    label?: string;
}

export interface SearchIndex {
    entries: SearchEntry[];
}

export interface SearchHit extends SearchEntry {
    score: number;
    /** Which part matched: object name, field name or label. */
    matchedOn: "name" | "field" | "label";
}

export interface SearchOptions {
    limit?: number;
    kinds?: MetadataKind[];
}

export function buildSearchIndex(_graph: MetadataGraph): SearchIndex {
    return { entries: [] };
}

export function querySearchIndex(_index: SearchIndex, _query: string, _options: SearchOptions = {}): SearchHit[] {
    return [];
}
