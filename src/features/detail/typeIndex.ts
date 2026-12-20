import type { MetadataGraph, MetadataKind } from "@/metadata/model";

export interface TypeIndexEntry {
    id: string;
    kind: MetadataKind;
}

/**
 * Maps a fully qualified type name to its navigable object id, so fields can link to enum,
 * complex and entity type detail views. Unknown types are simply absent (no invented links).
 */
export function buildTypeIndex(graph: MetadataGraph): Map<string, TypeIndexEntry> {
    const map = new Map<string, TypeIndexEntry>();
    for (const type of graph.entityTypes) map.set(type.qualifiedName, { id: type.id, kind: "entityType" });
    for (const type of graph.complexTypes) map.set(type.qualifiedName, { id: type.id, kind: "complexType" });
    for (const type of graph.enumTypes) map.set(type.qualifiedName, { id: type.id, kind: "enumType" });
    return map;
}
