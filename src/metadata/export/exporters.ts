import { allObjects, findById } from "@/metadata/model";
import type {
    EntitySetMetadata,
    EntityTypeMetadata,
    ComplexTypeMetadata,
    EnumTypeMetadata,
    MetadataGraph,
    MetadataObject,
    MetadataSource,
    OperationMetadata,
    PropertyMetadata,
} from "@/metadata/model";

/**
 * Export service (design section 10). Pure and deterministic apart from explicit snapshot
 * metadata such as the generation timestamp.
 *
 * Ownership: "Host Integration & Data Services" workstream. Output contains schema only: never
 * credentials, tokens or business record values. CSV cells are protected against spreadsheet
 * formula/delimiter injection and Markdown cells against table delimiters and control characters.
 */

export type ExportFormat = "json" | "csv" | "markdown";

export type ExportScope =
    | { kind: "catalogue" }
    | { kind: "entitySet"; id: string }
    | { kind: "entityType"; id: string }
    | { kind: "complexType"; id: string }
    | { kind: "enumType"; id: string }
    | { kind: "operation"; id: string };

export interface ExportRequest {
    format: ExportFormat;
    scope: ExportScope;
    graph: MetadataGraph;
    generatedAt?: string;
    /** Environment identifier. Included only when the user explicitly selects it. */
    environmentUrl?: string;
    /** Set true to include the environment identifier in the export. Defaults to false. */
    includeEnvironment?: boolean;
}

export interface ExportResult {
    filename: string;
    content: string;
    mimeType: string;
}

const EXPORT_VERSION = "1.1.0";

const MIME: Record<ExportFormat, string> = {
    json: "application/json",
    csv: "text/csv",
    markdown: "text/markdown",
};

export function exportMetadata(request: ExportRequest): ExportResult {
    const extension = request.format === "markdown" ? "md" : request.format;
    const scopeId = request.scope.kind === "catalogue" ? "catalogue" : request.scope.id.replace(/[^\w.-]+/g, "_");
    return {
        filename: `operations-metadata-${request.scope.kind}-${scopeId}.${extension}`,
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
    const includeEnvironment = request.includeEnvironment === true && Boolean(request.environmentUrl);
    return JSON.stringify(
        {
            exportVersion: EXPORT_VERSION,
            modelVersion: request.graph.version,
            generatedAt: request.generatedAt ?? new Date().toISOString(),
            scope: request.scope,
            environmentUrl: includeEnvironment ? request.environmentUrl : undefined,
            provenance: {
                sources: collectSources(objects),
                objectCount: objects.length,
            },
            objects,
            diagnostics: request.graph.diagnostics,
        },
        null,
        2,
    );
}

function collectSources(objects: MetadataObject[]): MetadataSource[] {
    const seen = new Set<MetadataSource>();
    for (const object of objects) {
        for (const source of object.provenance) seen.add(source);
    }
    return [...seen].sort();
}

const CSV_HEADER = ["kind", "entitySet", "entityType", "field", "type", "isCollection", "key", "nullable", "maxLength", "precision", "scale"];

function toCsv(objects: MetadataObject[]): string {
    const rows: string[][] = [CSV_HEADER];
    for (const object of objects) {
        switch (object.kind) {
            case "entitySet":
                rows.push(["entitySet", object.name, object.entityType, "", "", "", "", "", "", "", ""]);
                break;
            case "entityType":
                for (const property of object.properties) rows.push(fieldRow(object, property));
                for (const navigation of object.navigationProperties) {
                    rows.push(["navigation", "", object.name, navigation.name, navigation.target.qualifiedName, String(navigation.target.isCollection), "", bool(navigation.nullable), "", "", ""]);
                }
                break;
            case "complexType":
                for (const property of object.properties) rows.push(fieldRow(object, property));
                break;
            case "enumType":
                for (const member of object.members) rows.push(["enumMember", "", object.name, member.name, String(member.value), "", "", "", "", "", ""]);
                break;
            case "action":
            case "function":
                for (const parameter of object.parameters) {
                    rows.push([parameter.bindingType ? "bindingParameter" : "parameter", "", object.name, parameter.name, parameter.type.qualifiedName, String(parameter.type.isCollection), "", bool(parameter.nullable), "", "", ""]);
                }
                break;
        }
    }
    return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

function fieldRow(type: EntityTypeMetadata | ComplexTypeMetadata, property: PropertyMetadata): string[] {
    const isKey = type.kind === "entityType" && type.effectiveKeys.includes(property.name);
    return [
        "field",
        "",
        type.name,
        property.name,
        property.type.qualifiedName,
        String(property.type.isCollection),
        isKey ? "yes" : "",
        bool(property.nullable),
        property.maxLength === undefined ? "" : String(property.maxLength),
        property.precision === undefined ? "" : String(property.precision),
        property.scale === undefined ? "" : String(property.scale),
    ];
}

function bool(value: boolean | undefined): string {
    return value === undefined ? "" : String(value);
}

/** Escape spreadsheet-formula and delimiter characters so cells cannot be interpreted as formulas. */
function csvCell(value: string): string {
    let text = value;
    // Neutralise formula triggers, including after leading whitespace Excel trims.
    if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
    if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
    return text;
}

function toMarkdown(request: ExportRequest, objects: MetadataObject[]): string {
    const includeEnvironment = request.includeEnvironment === true && Boolean(request.environmentUrl);
    const lines: string[] = [
        "# Operations metadata export",
        "",
        `Generated: ${sanitiseText(request.generatedAt ?? new Date().toISOString())}`,
        `Scope: ${request.scope.kind}`,
    ];
    if (includeEnvironment) lines.push(`Environment: ${sanitiseText(request.environmentUrl ?? "")}`);
    lines.push("");

    for (const object of objects) {
        lines.push(`## ${sanitiseText(object.kind)}: ${sanitiseText(object.qualifiedName)}`, "");
        switch (object.kind) {
            case "entitySet":
                markdownEntitySet(lines, object);
                break;
            case "entityType":
                markdownEntityType(lines, object);
                break;
            case "complexType":
                markdownComplexType(lines, object);
                break;
            case "enumType":
                markdownEnumType(lines, object);
                break;
            case "action":
            case "function":
                markdownOperation(lines, object);
                break;
        }
    }
    return lines.join("\n");
}

function markdownEntitySet(lines: string[], object: EntitySetMetadata): void {
    lines.push(`- Endpoint: \`/data/${mdCell(object.relativeEndpoint)}\``);
    lines.push(`- Entity type: \`${mdCell(object.entityType)}\``);
    if (object.internalName) lines.push(`- Internal name: \`${mdCell(object.internalName)}\``);
    if (object.navigationBindings.length > 0) {
        lines.push("", "| Navigation | Target |", "| --- | --- |");
        for (const binding of object.navigationBindings) lines.push(`| ${mdCell(binding.path)} | ${mdCell(binding.target)} |`);
    }
    lines.push("");
}

function markdownEntityType(lines: string[], object: EntityTypeMetadata): void {
    if (object.baseType) lines.push(`- Base type: \`${mdCell(object.baseType)}\``);
    lines.push(`- Keys: ${object.effectiveKeys.map((key) => `\`${mdCell(key)}\``).join(", ") || "none"}`, "");
    lines.push("| Field | Type | Collection | Key | Nullable | Max length | Precision | Scale |", "| --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const property of object.properties) {
        lines.push(
            `| ${mdCell(property.name)} | ${mdCell(property.type.qualifiedName)} | ${property.type.isCollection ? "yes" : ""} | ${
                object.effectiveKeys.includes(property.name) ? "yes" : ""
            } | ${property.nullable === false ? "no" : "yes"} | ${property.maxLength === undefined ? "" : mdCell(String(property.maxLength))} | ${
                property.precision === undefined ? "" : mdCell(String(property.precision))
            } | ${property.scale === undefined ? "" : mdCell(String(property.scale))} |`,
        );
    }
    markdownNavigation(lines, object);
    lines.push("");
}

function markdownComplexType(lines: string[], object: ComplexTypeMetadata): void {
    if (object.baseType) lines.push(`- Base type: \`${mdCell(object.baseType)}\``, "");
    lines.push("| Field | Type | Collection | Nullable |", "| --- | --- | --- | --- |");
    for (const property of object.properties) {
        lines.push(`| ${mdCell(property.name)} | ${mdCell(property.type.qualifiedName)} | ${property.type.isCollection ? "yes" : ""} | ${property.nullable === false ? "no" : "yes"} |`);
    }
    markdownNavigation(lines, object);
    lines.push("");
}

function markdownNavigation(lines: string[], object: EntityTypeMetadata | ComplexTypeMetadata): void {
    if (object.navigationProperties.length === 0) return;
    lines.push("", "| Navigation | Target | Collection | Partner |", "| --- | --- | --- | --- |");
    for (const navigation of object.navigationProperties) {
        lines.push(`| ${mdCell(navigation.name)} | ${mdCell(navigation.target.qualifiedName)} | ${navigation.target.isCollection ? "yes" : ""} | ${navigation.partner ? mdCell(navigation.partner) : ""} |`);
    }
}

function markdownEnumType(lines: string[], object: EnumTypeMetadata): void {
    lines.push(`- Underlying type: \`${mdCell(object.underlyingType ?? "unknown")}\``);
    lines.push(`- Flags: ${object.isFlags ? "yes" : "no"}`, "");
    lines.push("| Member | Value |", "| --- | --- |");
    for (const member of object.members) lines.push(`| ${mdCell(member.name)} | ${mdCell(String(member.value))} |`);
    lines.push("");
}

function markdownOperation(lines: string[], object: OperationMetadata): void {
    lines.push(`- Bound: ${object.isBound ? "yes" : "no"}`);
    if (object.bindingType) lines.push(`- Binding type: \`${mdCell(object.bindingType.qualifiedName)}\``);
    if (object.returnType) lines.push(`- Return type: \`${mdCell(object.returnType.qualifiedName)}\``);
    lines.push("", "| Parameter | Type | Collection | Nullable |", "| --- | --- | --- | --- |");
    for (const parameter of object.parameters) {
        lines.push(`| ${mdCell(parameter.name)} | ${mdCell(parameter.type.qualifiedName)} | ${parameter.type.isCollection ? "yes" : ""} | ${parameter.nullable === false ? "no" : "yes"} |`);
    }
    lines.push("");
}

/** Remove control characters (except by replacing line/tab breaks with spaces) from untrusted text. */
function sanitiseText(value: string): string {
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/[\r\n\t]+/g, " ");
}

function mdCell(value: string): string {
    return escapeMd(sanitiseText(value));
}

function escapeMd(value: string): string {
    return value.replace(/[\\`|*_{}[\]()#+\-.!]/g, (match) => `\\${match}`);
}
