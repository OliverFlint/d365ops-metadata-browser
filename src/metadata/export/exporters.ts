import { allObjects, findById } from "@/metadata/model";
import type { EntitySetMetadata, EntityTypeMetadata, MetadataGraph, MetadataObject, PropertyMetadata } from "@/metadata/model";

/**
 * Export service (design section 10). Pure and deterministic apart from explicit snapshot
 * metadata such as the generation timestamp.
 *
 * Ownership: "Host Integration & Data Services" workstream. This baseline covers the common
 * cases; harden escaping and scope handling as the model grows.
 */

export type ExportFormat = "json" | "csv" | "markdown";

export type ExportScope =
    | { kind: "catalogue" }
    | { kind: "entitySet"; id: string }
    | { kind: "entityType"; id: string }
    | { kind: "enumType"; id: string }
    | { kind: "operation"; id: string };

export interface ExportRequest {
    format: ExportFormat;
    scope: ExportScope;
    graph: MetadataGraph;
    generatedAt?: string;
    environmentUrl?: string;
}

export interface ExportResult {
    filename: string;
    content: string;
    mimeType: string;
}

const MIME: Record<ExportFormat, string> = {
    json: "application/json",
    csv: "text/csv",
    markdown: "text/markdown",
};

export function exportMetadata(request: ExportRequest): ExportResult {
    const extension = request.format === "markdown" ? "md" : request.format;
    return {
        filename: `operations-metadata-${request.scope.kind}.${extension}`,
        content: serialise(request),
        mimeType: MIME[request.format],
    };
}

function serialise(request: ExportRequest): string {
    const objects = scopedObjects(request);
    switch (request.format) {
        case "json":
            return toJson(request, objects);
        case "csv":
            return toCsv(objects);
        case "markdown":
            return toMarkdown(request, objects);
    }
}

function scopedObjects(request: ExportRequest): MetadataObject[] {
    if (request.scope.kind === "catalogue") return allObjects(request.graph);
    const target = findById(request.graph, request.scope.id);
    return target ? [target] : [];
}

function toJson(request: ExportRequest, objects: MetadataObject[]): string {
    return JSON.stringify(
        {
            exportVersion: "1.0.0",
            modelVersion: request.graph.version,
            generatedAt: request.generatedAt ?? new Date().toISOString(),
            scope: request.scope,
            environmentUrl: request.environmentUrl,
            objects,
            diagnostics: request.graph.diagnostics,
        },
        null,
        2,
    );
}

function toCsv(objects: MetadataObject[]): string {
    const header = ["entitySet", "entityType", "field", "type", "isCollection", "key", "nullable", "maxLength", "precision", "scale"];
    const rows: string[][] = [header];
    for (const object of objects) {
        if (object.kind === "entitySet") {
            rows.push([object.name, object.entityType, "", "", "", "", "", "", "", ""]);
        } else if (object.kind === "entityType") {
            for (const property of object.properties) {
                rows.push(rowForProperty(object, property));
            }
        }
    }
    return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function rowForProperty(type: EntityTypeMetadata, property: PropertyMetadata): string[] {
    return [
        "",
        type.name,
        property.name,
        property.type.qualifiedName,
        String(property.type.isCollection),
        String(type.effectiveKeys.includes(property.name)),
        property.nullable === undefined ? "" : String(property.nullable),
        property.maxLength === undefined ? "" : String(property.maxLength),
        property.precision === undefined ? "" : String(property.precision),
        property.scale === undefined ? "" : String(property.scale),
    ];
}

/** Escape spreadsheet-formula and delimiter characters so cells cannot be interpreted as formulas. */
function csvCell(value: string): string {
    let text = value;
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
    return text;
}

function toMarkdown(request: ExportRequest, objects: MetadataObject[]): string {
    const lines: string[] = ["# Operations metadata export", "", `Generated: ${request.generatedAt ?? new Date().toISOString()}`, ""];
    for (const object of objects) {
        lines.push(`## ${object.kind}: ${object.qualifiedName}`, "");
        if (object.kind === "entitySet") {
            lines.push(`- Endpoint: \`/data/${escapeMd((object as EntitySetMetadata).relativeEndpoint)}\``);
            lines.push(`- Entity type: \`${escapeMd(object.entityType)}\``, "");
        }
        if (object.kind === "entityType") {
            const entityType = object as EntityTypeMetadata;
            lines.push(`- Keys: ${entityType.effectiveKeys.map((key) => `\`${escapeMd(key)}\``).join(", ") || "none"}`, "");
            lines.push("| Field | Type | Key | Nullable |", "| --- | --- | --- | --- |");
            for (const property of entityType.properties) {
                lines.push(`| ${escapeMd(property.name)} | ${escapeMd(property.type.qualifiedName)} | ${entityType.effectiveKeys.includes(property.name) ? "yes" : ""} | ${property.nullable === false ? "no" : "yes"} |`);
            }
            lines.push("");
        }
    }
    return lines.join("\n");
}

function escapeMd(value: string): string {
    return value.replace(/[\\`|*_{}[\]()#+\-.!]/g, (match) => `\\${match}`);
}
