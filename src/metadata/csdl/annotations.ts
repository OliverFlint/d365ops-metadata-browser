import type { Annotation, MetadataSource } from "@/metadata/model";
import { attr, getChildren, type XmlNode } from "./xml";

/**
 * Annotation extraction. Recognised vocabulary terms are marked `kind: "term"`; anything else
 * is preserved verbatim with `kind: "unknown"` rather than being reinterpreted. Annotations
 * without a `Term` are reported as malformed and skipped.
 */

const SCALAR_FACETS = [
    "String",
    "Bool",
    "Int",
    "Int64",
    "Float",
    "Decimal",
    "Date",
    "DateTimeOffset",
    "Duration",
    "Guid",
    "Binary",
    "AnnotationPath",
    "NavigationPropertyPath",
    "PropertyPath",
    "Path",
    "EnumMember",
    "UrlRef",
] as const;

const KNOWN_TERM_PREFIXES = [
    "Org.OData.Core.V1",
    "Org.OData.Capabilities.V1",
    "Org.OData.Measures.V1",
    "Org.OData.Validation.V1",
    "Org.OData.Authorization.V1",
    "Org.OData.JSON.V1",
    "Org.OData.Community.V1",
    "com.sap.vocabularies.Common.v1",
    "com.sap.vocabularies.UI.v1",
    "com.sap.vocabularies.Capabilities.v1",
] as const;

export function isKnownAnnotationTerm(term: string): boolean {
    return KNOWN_TERM_PREFIXES.some((prefix) => term === prefix || term.startsWith(`${prefix}.`));
}

export interface ParsedAnnotations {
    annotations: Annotation[];
    unknownTerms: string[];
    malformed: string[];
}

export function parseAnnotations(node: XmlNode, source: MetadataSource): ParsedAnnotations {
    const annotations: Annotation[] = [];
    const unknownTerms: string[] = [];
    const malformed: string[] = [];

    for (const annotationNode of getChildren(node, "Annotation")) {
        const term = attr(annotationNode, "Term");
        if (!term) {
            malformed.push(JSON.stringify(annotationNode));
            continue;
        }
        const known = isKnownAnnotationTerm(term);
        annotations.push({
            term,
            value: scalarValue(annotationNode),
            kind: known ? "term" : "unknown",
            raw: JSON.stringify(annotationNode),
            provenance: source,
        });
        if (!known) unknownTerms.push(term);
    }

    return { annotations, unknownTerms, malformed };
}

function scalarValue(node: XmlNode): string | undefined {
    for (const facet of SCALAR_FACETS) {
        const attributeValue = attr(node, facet);
        if (attributeValue !== undefined) return attributeValue;
    }
    for (const facet of SCALAR_FACETS) {
        const child = node[facet];
        if (typeof child === "string") return child;
        if (typeof child === "number" || typeof child === "boolean") return String(child);
        if (child && typeof child === "object" && !Array.isArray(child)) {
            const text = (child as XmlNode)["#text"];
            if (typeof text === "string") return text;
        }
    }
    return undefined;
}
