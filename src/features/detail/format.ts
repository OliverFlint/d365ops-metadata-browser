import type { TypeReference } from "@/metadata/model";

/**
 * Presentation-only formatting for metadata values. Every helper is explicit about unknown
 * values rather than inventing a default (design section 3.1).
 */

export function formatType(reference: TypeReference | undefined): string {
    if (!reference) return "Unspecified";
    return reference.isCollection ? `Collection(${reference.qualifiedName})` : reference.qualifiedName;
}

export function formatNullable(value: boolean | undefined): string {
    if (value === undefined) return "Unspecified";
    return value ? "Yes" : "No";
}

export function formatMaxLength(value: number | "max" | undefined): string {
    if (value === undefined) return "—";
    return value === "max" ? "max" : String(value);
}

export function formatScalar(value: number | string | undefined): string {
    return value === undefined ? "—" : String(value);
}

/** Tri-state flag display for a declared annotation: explicit Yes/No, or "—" when absent. */
export function formatFlag(value: boolean | undefined): string {
    if (value === undefined) return "—";
    return value ? "Yes" : "No";
}

/** Simple (unqualified) name for a fully qualified metadata name. */
export function simpleName(qualifiedName: string): string {
    const index = qualifiedName.lastIndexOf(".");
    return index < 0 ? qualifiedName : qualifiedName.slice(index + 1);
}

/** Locale timestamp for display, falling back to the raw value when unparseable. */
export function formatTimestamp(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString();
}
