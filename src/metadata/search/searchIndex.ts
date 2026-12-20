import type { Annotation, MetadataGraph, MetadataKind } from "@/metadata/model";

/**
 * Lightweight search index (design section 4.3). Pure and React/PPTB-free.
 *
 * Objects and their members (fields, navigation properties, enum members) are indexed as
 * separate entries so a search can resolve to a specific field. Matching is case-insensitive:
 * exact matches rank above prefix matches, which rank above substring matches. Results are
 * ordered by score then grouped by object kind. `matchedOn` reports which part matched.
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

const DEFAULT_LIMIT = 100;

const KIND_ORDER: MetadataKind[] = ["entitySet", "entityType", "complexType", "enumType", "action", "function"];

const MATCHED_ON_ORDER: Record<SearchHit["matchedOn"], number> = { name: 0, field: 1, label: 2 };

const EXACT_SCORE = 100;
const PREFIX_SCORE = 60;
const SUBSTRING_SCORE = 30;

export function buildSearchIndex(graph: MetadataGraph): SearchIndex {
    const entries: SearchEntry[] = [];

    for (const set of graph.entitySets) {
        entries.push(objectEntry(set.id, set.kind, set.name, set.qualifiedName, set.annotations));
    }
    for (const type of graph.entityTypes) {
        entries.push(objectEntry(type.id, type.kind, type.name, type.qualifiedName, type.annotations));
        for (const property of type.properties) {
            entries.push(memberEntry(type.id, type.kind, type.name, type.qualifiedName, property.name, property.annotations));
        }
        for (const navigation of type.navigationProperties) {
            entries.push(memberEntry(type.id, type.kind, type.name, type.qualifiedName, navigation.name, navigation.annotations));
        }
    }
    for (const type of graph.complexTypes) {
        entries.push(objectEntry(type.id, type.kind, type.name, type.qualifiedName, type.annotations));
        for (const property of type.properties) {
            entries.push(memberEntry(type.id, type.kind, type.name, type.qualifiedName, property.name, property.annotations));
        }
        for (const navigation of type.navigationProperties) {
            entries.push(memberEntry(type.id, type.kind, type.name, type.qualifiedName, navigation.name, navigation.annotations));
        }
    }
    for (const type of graph.enumTypes) {
        entries.push(objectEntry(type.id, type.kind, type.name, type.qualifiedName, type.annotations));
        for (const member of type.members) {
            entries.push(memberEntry(type.id, type.kind, type.name, type.qualifiedName, member.name, member.annotations));
        }
    }
    for (const operation of graph.operations) {
        entries.push(objectEntry(operation.id, operation.kind, operation.name, operation.qualifiedName, operation.annotations));
    }

    return { entries };
}

export function querySearchIndex(index: SearchIndex, query: string, options: SearchOptions = {}): SearchHit[] {
    const normalised = (query ?? "").trim().toLowerCase();
    if (normalised.length === 0) return [];

    const limit = options.limit ?? DEFAULT_LIMIT;
    const kinds = options.kinds ? new Set(options.kinds) : undefined;

    const hits: SearchHit[] = [];
    for (const entry of index.entries) {
        if (kinds && !kinds.has(entry.kind)) continue;
        const match = matchEntry(entry, normalised);
        if (match) hits.push({ ...entry, score: match.score, matchedOn: match.matchedOn });
    }

    hits.sort(
        (a, b) =>
            b.score - a.score ||
            kindRank(a.kind) - kindRank(b.kind) ||
            a.name.localeCompare(b.name) ||
            (a.field ?? "").localeCompare(b.field ?? ""),
    );
    return hits.slice(0, limit);
}

function objectEntry(
    id: string,
    kind: MetadataKind,
    name: string,
    qualifiedName: string,
    annotations: Annotation[],
): SearchEntry {
    return withLabel({ id, kind, name, qualifiedName }, labelFromAnnotations(annotations));
}

function memberEntry(
    id: string,
    kind: MetadataKind,
    name: string,
    qualifiedName: string,
    field: string,
    annotations: Annotation[],
): SearchEntry {
    return withLabel({ id, kind, name, qualifiedName, field }, labelFromAnnotations(annotations));
}

function withLabel(entry: SearchEntry, label: string | undefined): SearchEntry {
    if (label) entry.label = label;
    return entry;
}

function labelFromAnnotations(annotations: Annotation[]): string | undefined {
    const annotation = annotations.find((item) => item.term.endsWith(".Description") && item.value !== undefined);
    return annotation?.value;
}

function matchEntry(entry: SearchEntry, query: string): { score: number; matchedOn: SearchHit["matchedOn"] } | undefined {
    const targets: Array<{ value: string; matchedOn: SearchHit["matchedOn"] }> = [];
    if (entry.field !== undefined) {
        targets.push({ value: entry.field, matchedOn: "field" });
    } else {
        targets.push({ value: entry.name, matchedOn: "name" });
    }
    if (entry.label) targets.push({ value: entry.label, matchedOn: "label" });

    let best: { score: number; matchedOn: SearchHit["matchedOn"] } | undefined;
    for (const target of targets) {
        const score = scoreValue(target.value, query);
        if (score === 0) continue;
        if (
            !best ||
            score > best.score ||
            (score === best.score && MATCHED_ON_ORDER[target.matchedOn] < MATCHED_ON_ORDER[best.matchedOn])
        ) {
            best = { score, matchedOn: target.matchedOn };
        }
    }
    return best;
}

function scoreValue(value: string, query: string): number {
    const normalised = value.toLowerCase();
    if (normalised === query) return EXACT_SCORE;
    if (normalised.startsWith(query)) return PREFIX_SCORE;
    if (normalised.includes(query)) return SUBSTRING_SCORE;
    return 0;
}

function kindRank(kind: MetadataKind): number {
    const index = KIND_ORDER.indexOf(kind);
    return index < 0 ? KIND_ORDER.length : index;
}
