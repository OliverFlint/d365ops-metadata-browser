import { XMLParser } from "fast-xml-parser";
import type { Diagnostic, MetadataSource } from "@/metadata/model";

/**
 * Safe XML loading for CSDL documents.
 *
 * DTDs and entity declarations are rejected outright, entity processing is disabled in
 * `fast-xml-parser`, and parsing failures are turned into diagnostics rather than thrown.
 * External references are never fetched; only element/attribute content is read.
 */

export type XmlNode = Record<string, unknown>;

const DOCTYPE_PATTERN = /<!DOCTYPE/i;
const ENTITY_PATTERN = /<!ENTITY/i;

export interface XmlParseResult {
    root?: XmlNode;
    diagnostics: Diagnostic[];
}

function isPlainObject(value: unknown): value is XmlNode {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseXmlDocument(xml: string, source: MetadataSource): XmlParseResult {
    const diagnostics: Diagnostic[] = [];
    if (typeof xml !== "string" || xml.trim().length === 0) {
        diagnostics.push({ severity: "error", code: "csdl-empty-document", message: "The metadata document is empty.", source });
        return { diagnostics };
    }
    if (DOCTYPE_PATTERN.test(xml) || ENTITY_PATTERN.test(xml)) {
        diagnostics.push({
            severity: "error",
            code: "csdl-doctype-rejected",
            message: "Rejected the XML document because it declares a DOCTYPE or entity (DTD processing is disabled).",
            source,
        });
        return { diagnostics };
    }
    let parsed: unknown;
    try {
        const parser = new XMLParser({
            ignoreAttributes: false,
            attributeNamePrefix: "@_",
            removeNSPrefix: true,
            processEntities: false,
            trimValues: true,
            parseTagValue: false,
            parseAttributeValue: false,
            ignoreDeclaration: true,
            ignorePiTags: true,
            allowBooleanAttributes: true,
        });
        parsed = parser.parse(xml);
    } catch (error) {
        diagnostics.push({
            severity: "error",
            code: "csdl-invalid-xml",
            message: `Failed to parse the XML document: ${error instanceof Error ? error.message : String(error)}`,
            source,
        });
        return { diagnostics };
    }
    if (!isPlainObject(parsed)) {
        diagnostics.push({ severity: "error", code: "csdl-invalid-xml", message: "The XML document did not produce a usable root element.", source });
        return { diagnostics };
    }
    return { root: parsed, diagnostics };
}

export function asArray(value: unknown): unknown[] {
    if (value === undefined || value === null) return [];
    return Array.isArray(value) ? value : [value];
}

/** Child elements as `{ name, node }` pairs, skipping attributes and text nodes. */
export function childEntries(node: XmlNode): Array<{ name: string; node: XmlNode }> {
    const entries: Array<{ name: string; node: XmlNode }> = [];
    for (const [name, value] of Object.entries(node)) {
        if (name.startsWith("@_") || name === "#text") continue;
        for (const item of asArray(value)) {
            if (isPlainObject(item)) entries.push({ name, node: item });
        }
    }
    return entries;
}

export function getChild(node: XmlNode, name: string): XmlNode | undefined {
    return childEntries(node).find((entry) => entry.name === name)?.node;
}

export function getChildren(node: XmlNode, name: string): XmlNode[] {
    return childEntries(node)
        .filter((entry) => entry.name === name)
        .map((entry) => entry.node);
}

export function attr(node: XmlNode, name: string): string | undefined {
    const value = node[`@_${name}`];
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    return undefined;
}

export function boolAttr(node: XmlNode, name: string): boolean | undefined {
    const value = attr(node, name);
    if (value === undefined) return undefined;
    const lower = value.toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
    return undefined;
}
