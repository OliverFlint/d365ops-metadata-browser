import type { MetadataGraph, MetadataKind, MetadataObject } from "./types";

/**
 * Stable identifiers. Entity sets include their container; operations distinguish overloads.
 * These helpers are the single source of truth for id shapes across parser, search and export.
 */
export function nodeId(kind: MetadataKind, qualifiedName: string, overloadKey?: string): string {
    return overloadKey ? `${kind}:${qualifiedName}${overloadKey}` : `${kind}:${qualifiedName}`;
}

export function entitySetId(containerName: string, name: string): string {
    return nodeId("entitySet", `${containerName}.${name}`);
}

export function splitQualifiedName(qualifiedName: string): { namespace: string; name: string } {
    const lastDot = qualifiedName.lastIndexOf(".");
    if (lastDot < 0) return { namespace: "", name: qualifiedName };
    return { namespace: qualifiedName.slice(0, lastDot), name: qualifiedName.slice(lastDot + 1) };
}

export function allObjects(graph: MetadataGraph): MetadataObject[] {
    return [...graph.entitySets, ...graph.entityTypes, ...graph.complexTypes, ...graph.enumTypes, ...graph.operations];
}

export function findById(graph: MetadataGraph, id: string): MetadataObject | undefined {
    return allObjects(graph).find((object) => object.id === id);
}
