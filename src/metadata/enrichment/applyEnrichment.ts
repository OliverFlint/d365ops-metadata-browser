import type { Annotation, Diagnostic, EntitySetMetadata, MetadataGraph } from "@/metadata/model";
import type { RestEntityInfo, RestMetadataResult } from "./types";

/**
 * Merge optional REST metadata into the authoritative OData graph (design section 3.1).
 *
 * Only verified identifiers are matched (the entity-set name). Authoritative OData facts are
 * never overwritten: enrichment only fills values the CSDL did not provide (for example an
 * internal entity name) and records `rest-metadata` provenance. The input graph is not mutated.
 */

export interface AppliedEnrichment {
    graph: MetadataGraph;
    /** Number of entity sets that were matched and enriched. */
    matched: number;
    diagnostics: Diagnostic[];
}

export function applyRestMetadata(graph: MetadataGraph, result: RestMetadataResult): AppliedEnrichment {
    const byEntitySetName = new Map<string, RestEntityInfo>();
    for (const entity of result.entities) {
        if (!byEntitySetName.has(entity.entitySetName)) byEntitySetName.set(entity.entitySetName, entity);
    }

    let matched = 0;
    let changed = false;
    const entitySets = graph.entitySets.map((entitySet) => {
        const info = byEntitySetName.get(entitySet.relativeEndpoint) ?? byEntitySetName.get(entitySet.name);
        if (!info) return entitySet;
        matched += 1;
        const enriched = enrichEntitySet(entitySet, info);
        if (enriched !== entitySet) changed = true;
        return enriched;
    });

    const diagnostics: Diagnostic[] = [
        {
            severity: "info",
            code: "rest-metadata-applied",
            message: `REST metadata matched ${matched} of ${graph.entitySets.length} entity sets; OData facts were not overwritten.`,
            source: "rest-metadata",
        },
    ];

    return {
        graph: changed ? { ...graph, entitySets } : graph,
        matched,
        diagnostics,
    };
}

function enrichEntitySet(entitySet: EntitySetMetadata, info: RestEntityInfo): EntitySetMetadata {
    const next: EntitySetMetadata = { ...entitySet };
    let touched = false;

    // Never overwrite an existing (authoritative) internal name.
    if (next.internalName === undefined && info.internalName) {
        next.internalName = info.internalName;
        touched = true;
    }
    if (info.labelId && !next.annotations.some((annotation) => annotation.term === "RestMetadata.LabelId")) {
        next.annotations = [...next.annotations, labelAnnotation(info.labelId)];
        touched = true;
    }
    if (!next.provenance.includes("rest-metadata")) {
        next.provenance = [...next.provenance, "rest-metadata"];
        touched = true;
    }
    return touched ? next : entitySet;
}

function labelAnnotation(labelId: string): Annotation {
    return {
        term: "RestMetadata.LabelId",
        value: labelId,
        kind: "unknown",
        provenance: "rest-metadata",
    };
}
