import type { TypeReference } from "@/metadata/model";

/**
 * CSDL type-reference parsing and namespace/alias resolution.
 *
 * Unqualified names resolve against the enclosing schema namespace; `Alias.Type` references
 * resolve through the schema alias map. `Edm.*` primitives are left untouched. No external
 * document is ever consulted.
 */

export interface TypeReferenceContext {
    aliases: Record<string, string>;
    namespace?: string;
}

const COLLECTION_PATTERN = /^Collection\s*\((.*)\)$/i;

export function resolveQualifiedName(name: string, context: TypeReferenceContext): string {
    const trimmed = name.trim();
    if (trimmed.length === 0) return trimmed;
    const dot = trimmed.indexOf(".");
    if (dot < 0) {
        return context.namespace ? `${context.namespace}.${trimmed}` : trimmed;
    }
    const prefix = trimmed.slice(0, dot);
    const remainder = trimmed.slice(dot + 1);
    const mapped = context.aliases[prefix];
    return mapped ? `${mapped}.${remainder}` : trimmed;
}

export function parseTypeReference(raw: string | undefined, context: TypeReferenceContext): TypeReference | undefined {
    if (raw === undefined) return undefined;
    const text = raw.trim();
    if (text.length === 0) return undefined;
    const collection = COLLECTION_PATTERN.exec(text);
    if (collection) {
        const inner = parseTypeReference(collection[1], context);
        if (!inner) return undefined;
        return { qualifiedName: inner.qualifiedName, isCollection: true };
    }
    return { qualifiedName: resolveQualifiedName(text, context), isCollection: false };
}

export function formatTypeReference(reference: TypeReference): string {
    return reference.isCollection ? `Collection(${reference.qualifiedName})` : reference.qualifiedName;
}
