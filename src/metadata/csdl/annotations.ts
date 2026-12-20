import type { Annotation, MetadataSource } from "@/metadata/model";
import { isFnoAnnotationTerm } from "@/metadata/model";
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
    if (isFnoAnnotationTerm(term)) return true;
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
    return collectionValue(node);
}

/** A `Collection` child (e.g. F&O `LookupGroup`) is flattened to a comma-separated value. */
function collectionValue(node: XmlNode): string | undefined {
    const collection = node["Collection"];
    if (collection === undefined || collection === null) return undefined;
    const values: string[] = [];
    for (const entry of toArray(collection)) {
        if (typeof entry === "string") {
            values.push(entry);
            continue;
        }
        if (!entry || typeof entry !== "object") continue;
        for (const [name, value] of Object.entries(entry)) {
            if (name.startsWith("@_") || name === "#text") continue;
            for (const item of toArray(value)) {
                const text = textOf(item);
                if (text !== undefined) values.push(text);
            }
        }
    }
    return values.length > 0 ? values.join(", ") : undefined;
}

function toArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [value];
}

function textOf(value: unknown): string | undefined {
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (value && typeof value === "object" && !Array.isArray(value)) {
        const text = (value as XmlNode)["#text"];
        if (typeof text === "string") return text;
    }
    return undefined;
}
