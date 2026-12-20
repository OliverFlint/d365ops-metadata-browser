import type { Annotation } from "./types";

/**
 * Dynamics 365 Finance & Operations annotation vocabulary (`Microsoft.Dynamics.OData.Core.V1`).
 *
 * The F&O `$metadata` document annotates its objects heavily with this vocabulary. We recognise
 * the terms that are useful to an integration developer, give them friendly labels and typed
 * values, and treat the rest as preserved-but-unrecognised (design section 3.1: preserve, never
 * invent). Pure data and helpers: no React, no PPTB, no parsing.
 */

export const FNO_ANNOTATION_NAMESPACE = "Microsoft.Dynamics.OData.Core.V1";

export type FnoValueKind = "flag" | "enum" | "text";

export interface FnoTermDefinition {
    /** Fully qualified term name. */
    term: string;
    /** Friendly label for display. */
    label: string;
    /** How the value is interpreted and formatted. */
    kind: FnoValueKind;
    description: string;
}

function define(shortName: string, label: string, kind: FnoValueKind, description: string): FnoTermDefinition {
    return { term: `${FNO_ANNOTATION_NAMESPACE}.${shortName}`, label, kind, description };
}

export const FNO_TERMS: readonly FnoTermDefinition[] = [
    define("AXType", "AX type", "enum", "X++ application object type of the field."),
    define("LabelId", "Label", "text", "Label id describing the object or field."),
    define("HelpTextId", "Help text", "text", "Help text label id."),
    define("ConfigurationKeyEnabled", "Configuration key enabled", "flag", "Whether the configuration key is enabled."),
    define("IsRequired", "Required", "flag", "Whether the field is required by the application (not the OData nullability)."),
    define("IsReadOnly", "Read-only", "flag", "Whether the field is read-only to the application."),
    define("AllowEdit", "Allow edit", "flag", "Whether the field may be edited."),
    define("AllowEditOnCreate", "Allow edit on create", "flag", "Whether the field may be set when creating a record."),
    define("FieldLookup", "Lookup field", "text", "Field used to resolve the value."),
    define("LookupGroup", "Lookup group", "text", "Fields that form the lookup group."),
    define("CountryRegionCodes", "Country/region codes", "text", "Country/region codes the field applies to."),
    define("IsDimension", "Dimension", "flag", "Whether the field participates in the dimension framework."),
    define("IsDynamicDimension", "Dynamic dimension", "flag", "Whether the field is a dynamic dimension."),
    define("DimensionRelation", "Dimension relation", "text", "Dimension relation name."),
    define("DimensionLegalEntityProperty", "Dimension legal entity property", "text", "Legal entity property used by the dimension."),
    define("DimensionTypeProperty", "Dimension type property", "text", "Dimension type property used by the dimension."),
];

const BY_TERM = new Map(FNO_TERMS.map((definition) => [definition.term, definition]));

export function isFnoAnnotationTerm(term: string): boolean {
    return term === FNO_ANNOTATION_NAMESPACE || term.startsWith(`${FNO_ANNOTATION_NAMESPACE}.`);
}

function lastSegment(value: string): string {
    const slash = value.lastIndexOf("/");
    if (slash >= 0) return value.slice(slash + 1);
    const dot = value.lastIndexOf(".");
    return dot >= 0 ? value.slice(dot + 1) : value;
}

export function formatFnoValue(definition: FnoTermDefinition, raw: string | undefined): string {
    if (raw === undefined || raw.length === 0) return "—";
    if (definition.kind === "flag") {
        const lower = raw.trim().toLowerCase();
        if (lower === "true" || lower === "1") return "Yes";
        if (lower === "false" || lower === "0") return "No";
        return raw;
    }
    if (definition.kind === "enum") return lastSegment(raw);
    return raw;
}

export function findFnoAnnotation(annotations: readonly Annotation[], shortName: string): Annotation | undefined {
    const term = `${FNO_ANNOTATION_NAMESPACE}.${shortName}`;
    return annotations.find((annotation) => annotation.term === term);
}

export function readFnoFlag(annotations: readonly Annotation[], shortName: string): boolean | undefined {
    const value = findFnoAnnotation(annotations, shortName)?.value;
    if (value === undefined) return undefined;
    const lower = value.trim().toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
    return undefined;
}

export function readFnoValue(annotations: readonly Annotation[], shortName: string): string | undefined {
    return findFnoAnnotation(annotations, shortName)?.value;
}

export interface FnoAnnotationSummaryEntry {
    term: string;
    label: string;
    value: string;
    description: string;
}

/** Recognised F&O annotations for an object, in registry order, with friendly labels and formatted values. */
export function summariseFnoAnnotations(annotations: readonly Annotation[]): FnoAnnotationSummaryEntry[] {
    if (annotations.length === 0) return [];
    // One pass over the annotations, then O(1) lookups per known term.
    const byTerm = new Map<string, Annotation>();
    for (const annotation of annotations) byTerm.set(annotation.term, annotation);

    const entries: FnoAnnotationSummaryEntry[] = [];
    for (const definition of FNO_TERMS) {
        const annotation = byTerm.get(definition.term);
        if (!annotation) continue;
        entries.push({
            term: definition.term,
            label: definition.label,
            value: formatFnoValue(definition, annotation.value),
            description: definition.description,
        });
    }
    return entries;
}

export interface AnnotationDescription {
    label: string;
    value: string | undefined;
    vocabulary: "fno" | "standard" | "unknown";
}

/** Display description for any annotation, recognising F&O terms and preserving everything else. */
export function describeAnnotation(annotation: Annotation): AnnotationDescription {
    const definition = BY_TERM.get(annotation.term);
    if (definition) {
        return { label: definition.label, value: formatFnoValue(definition, annotation.value), vocabulary: "fno" };
    }
    return {
        label: annotation.term,
        value: annotation.value,
        vocabulary: annotation.kind === "unknown" ? "unknown" : "standard",
    };
}
