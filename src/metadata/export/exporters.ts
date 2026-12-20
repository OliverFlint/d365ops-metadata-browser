import { allObjects, findById } from "@/metadata/model";
import type { MetadataGraph, MetadataSource } from "@/metadata/model";
import { buildObjectView } from "./exportView";
import type { ExportObjectView } from "./exportView";

/**
 * Export service (design section 10). Pure and deterministic apart from explicit snapshot
 * metadata such as the generation timestamp.
 *
 * Output mirrors what the detail panel and its tabs display for the selected object (overview,
 * keys, fields with the recognised F&O annotation columns, navigation and bindings, enum members,
 * operation parameters and related operations). A catalogue export contains one such view per
 * object. Output contains schema only: never credentials, tokens or business record values. CSV
 * cells are protected against spreadsheet formula/delimiter injection and Markdown cells against
 * table delimiters and control characters.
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
    /** Raw CSDL document, included only when `includeRaw` is set. */
    rawXml?: string;
    /** Set true to append the raw CSDL document (the Raw metadata tab). Defaults to false. */
    includeRaw?: boolean;
}

export interface ExportResult {
    filename: string;
    content: string;
    mimeType: string;
}

const EXPORT_VERSION = "1.2.0";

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
    const views = scopedViews(request);
    switch (request.format) {
        case "json":
            return toJson(request, views);
        case "csv":
            return toCsv(views);
        case "markdown":
            return toMarkdown(request, views);
    }
}

function scopedViews(request: ExportRequest): ExportObjectView[] {
    if (request.scope.kind === "catalogue") return allObjects(request.graph).map((object) => buildObjectView(request.graph, object));
    const target = findById(request.graph, request.scope.id);
    return target ? [buildObjectView(request.graph, target)] : [];
}

function includeRaw(request: ExportRequest): boolean {
    return request.includeRaw === true && typeof request.rawXml === "string" && request.rawXml.length > 0;
}

function collectSources(views: ExportObjectView[]): MetadataSource[] {
    const seen = new Set<MetadataSource>();
    for (const view of views) {
        for (const source of view.provenance) seen.add(source);
    }
    return [...seen].sort();
}

function toJson(request: ExportRequest, views: ExportObjectView[]): string {
    const includeEnvironment = request.includeEnvironment === true && Boolean(request.environmentUrl);
    return JSON.stringify(
        {
            exportVersion: EXPORT_VERSION,
            modelVersion: request.graph.version,
            generatedAt: request.generatedAt ?? new Date().toISOString(),
            scope: request.scope,
            environmentUrl: includeEnvironment ? request.environmentUrl : undefined,
            provenance: {
                sources: collectSources(views),
                objectCount: views.length,
            },
            objects: views,
            diagnostics: request.graph.diagnostics,
            rawMetadata: includeRaw(request) ? request.rawXml : undefined,
        },
        null,
        2,
    );
}

/* ---------- CSV ---------- */

const CSV_HEADER = [
    "section",
    "object",
    "field",
    "type",
    "isCollection",
    "key",
    "declared",
    "requiredFno",
    "readOnlyFno",
    "nullable",
    "maxLength",
    "precision",
    "scale",
    "declaredIn",
    "partner",
    "value",
    "annotations",
] as const;

type CsvRow = Partial<Record<(typeof CSV_HEADER)[number], string>>;

function toCsv(views: ExportObjectView[]): string {
    const lines: string[] = [CSV_HEADER.join(",")];
    for (const view of views) {
        for (const row of rowsForView(view)) lines.push(csvLine(row));
    }
    return lines.join("\r\n");
}

function rowsForView(view: ExportObjectView): CsvRow[] {
    const rows: CsvRow[] = [];
    rows.push({ section: "object", object: view.qualifiedName, field: view.name, type: view.kind, declaredIn: view.namespace ?? "" });
    for (const entry of view.overview) rows.push({ section: "overview", object: view.qualifiedName, field: entry.label, value: entry.value });
    for (const key of view.keys ?? []) {
        rows.push({ section: "key", object: view.qualifiedName, field: key.name, type: key.type, key: "yes", declared: key.declared });
    }
    for (const field of view.fields ?? []) {
        rows.push({
            section: "field",
            object: view.qualifiedName,
            field: field.name,
            type: field.type,
            isCollection: bool(field.isCollection),
            key: field.isKey ? "yes" : "",
            requiredFno: flag(field.fnoRequired),
            readOnlyFno: flag(field.fnoReadOnly),
            nullable: bool(field.nullable),
            maxLength: field.maxLength === undefined ? "" : String(field.maxLength),
            precision: field.precision === undefined ? "" : String(field.precision),
            scale: field.scale === undefined ? "" : String(field.scale),
            declaredIn: field.declaredIn ?? "",
            annotations: field.fnoAnnotations.map((entry) => `${entry.label}: ${entry.value}`).join("; "),
        });
    }
    for (const navigation of view.navigation ?? []) {
        rows.push({
            section: "navigation",
            object: view.qualifiedName,
            field: navigation.name,
            type: navigation.target,
            isCollection: bool(navigation.isCollection),
            nullable: bool(navigation.nullable),
            partner: navigation.partner ?? "",
            value: navigation.constraints.map((constraint) => `${constraint.property} -> ${constraint.referencedProperty}`).join(", "),
        });
    }
    for (const binding of view.navigationBindings ?? []) {
        rows.push({ section: "navigationBinding", object: view.qualifiedName, field: binding.path, value: binding.target });
    }
    for (const member of view.members ?? []) {
        rows.push({ section: "enumMember", object: view.qualifiedName, field: member.name, value: member.value, annotations: summariseAnnotations(member.annotations) });
    }
    for (const parameter of view.parameters ?? []) {
        rows.push({
            section: "parameter",
            object: view.qualifiedName,
            field: parameter.name,
            type: parameter.type,
            isCollection: bool(parameter.isCollection),
            nullable: bool(parameter.nullable),
            value: parameter.isBinding ? "bindingParameter" : "",
        });
    }
    for (const operation of view.relatedOperations ?? []) {
        rows.push({ section: "relatedOperation", object: view.qualifiedName, field: operation.name, value: operation.kind });
    }
    for (const annotation of view.annotations) {
        rows.push({ section: "annotation", object: view.qualifiedName, field: annotation.term, value: `${annotation.label}: ${annotation.value}`, declaredIn: annotation.vocabulary });
    }
    return rows;
}

function csvLine(row: CsvRow): string {
    return CSV_HEADER.map((key) => csvCell(row[key] ?? "")).join(",");
}

function summariseAnnotations(annotations: ExportObjectView["annotations"]): string {
    return annotations.map((annotation) => `${annotation.label}: ${annotation.value}`).join("; ");
}

function bool(value: boolean | undefined): string {
    return value === undefined ? "" : String(value);
}

function flag(value: boolean | undefined): string {
    return value === undefined ? "" : value ? "Yes" : "No";
}

/** Escape spreadsheet-formula and delimiter characters so cells cannot be interpreted as formulas. */
function csvCell(value: string): string {
    let text = value;
    // Neutralise formula triggers, including after leading whitespace Excel trims.
    if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
    if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
    return text;
}

/* ---------- Markdown ---------- */

function toMarkdown(request: ExportRequest, views: ExportObjectView[]): string {
    const includeEnvironment = request.includeEnvironment === true && Boolean(request.environmentUrl);
    const lines: string[] = ["# Operations metadata export", "", `Generated: ${sanitiseText(request.generatedAt ?? new Date().toISOString())}`, `Scope: ${request.scope.kind}`];
    if (includeEnvironment) lines.push(`Environment: ${sanitiseText(request.environmentUrl ?? "")}`);
    lines.push("");

    for (const view of views) {
        lines.push(`## ${sanitiseText(view.kind)}: ${sanitiseText(view.qualifiedName)}`, "");
        markdownOverview(lines, view);
        markdownKeys(lines, view);
        markdownFields(lines, view);
        markdownNavigation(lines, view);
        markdownBindings(lines, view);
        markdownMembers(lines, view);
        markdownParameters(lines, view);
        markdownRelatedOperations(lines, view);
        markdownAnnotations(lines, view);
    }

    if (includeRaw(request)) {
        lines.push("## Raw metadata (CSDL)", "", "```xml", request.rawXml ?? "", "```", "");
    }

    return lines.join("\n");
}

function markdownOverview(lines: string[], view: ExportObjectView): void {
    if (view.overview.length === 0) return;
    lines.push("### Overview", "");
    for (const entry of view.overview) lines.push(`- ${sanitiseText(entry.label)}: ${mdCell(entry.value)}`);
    lines.push("");
}

function markdownKeys(lines: string[], view: ExportObjectView): void {
    if (!view.keys || view.keys.length === 0) return;
    lines.push("### Keys", "", "| # | Key field | Type | Declared |", "| --- | --- | --- | --- |");
    for (const key of view.keys) lines.push(`| ${key.order} | ${mdCell(key.name)} | ${mdCell(key.type)} | ${key.declared} |`);
    lines.push("");
}

function markdownFields(lines: string[], view: ExportObjectView): void {
    if (!view.fields || view.fields.length === 0) return;
    lines.push(
        "### Fields",
        "",
        "| Field | Type | Collection | Key | Nullable | Max length | Precision | Scale | Declared in | Required (F&O) | Read-only | F&O annotations |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    );
    for (const field of view.fields) {
        lines.push(
            `| ${mdCell(field.name)} | ${mdCell(field.type)} | ${field.isCollection ? "yes" : ""} | ${field.isKey ? "yes" : ""} | ${
                field.nullable === false ? "no" : field.nullable === true ? "yes" : "unspecified"
            } | ${field.maxLength === undefined ? "" : mdCell(String(field.maxLength))} | ${field.precision === undefined ? "" : String(field.precision)} | ${
                field.scale === undefined ? "" : mdCell(String(field.scale))
            } | ${field.declaredIn ? mdCell(field.declaredIn) : ""} | ${flag(field.fnoRequired)} | ${flag(field.fnoReadOnly)} | ${
                field.fnoAnnotations.length === 0 ? "" : field.fnoAnnotations.map((entry) => mdCell(`${entry.label}: ${entry.value}`)).join("; ")
            } |`,
        );
    }
    lines.push("");
}

function markdownNavigation(lines: string[], view: ExportObjectView): void {
    if (!view.navigation || view.navigation.length === 0) return;
    lines.push("### Navigation", "", "| Navigation | Target | Cardinality | Partner | Constraints |", "| --- | --- | --- | --- | --- |");
    for (const navigation of view.navigation) {
        const constraints = navigation.constraints.length === 0 ? "" : navigation.constraints.map((constraint) => `${constraint.property} → ${constraint.referencedProperty}`).join(", ");
        lines.push(`| ${mdCell(navigation.name)} | ${mdCell(navigation.target)} | ${navigation.isCollection ? "Collection" : "Single"} | ${navigation.partner ? mdCell(navigation.partner) : ""} | ${mdCell(constraints)} |`);
    }
    lines.push("");
}

function markdownBindings(lines: string[], view: ExportObjectView): void {
    if (!view.navigationBindings || view.navigationBindings.length === 0) return;
    lines.push("### Navigation bindings", "", "| Path | Target |", "| --- | --- |");
    for (const binding of view.navigationBindings) lines.push(`| ${mdCell(binding.path)} | ${mdCell(binding.target)} |`);
    lines.push("");
}

function markdownMembers(lines: string[], view: ExportObjectView): void {
    if (!view.members || view.members.length === 0) return;
    lines.push("### Members", "", "| Member | Value |", "| --- | --- |");
    for (const member of view.members) lines.push(`| ${mdCell(member.name)} | ${mdCell(member.value)} |`);
    lines.push("");
}

function markdownParameters(lines: string[], view: ExportObjectView): void {
    if (!view.parameters || view.parameters.length === 0) return;
    lines.push("### Parameters", "", "| Parameter | Type | Collection | Nullable | Binding |", "| --- | --- | --- | --- | --- |");
    for (const parameter of view.parameters) {
        lines.push(
            `| ${mdCell(parameter.name)} | ${mdCell(parameter.type)} | ${parameter.isCollection ? "yes" : ""} | ${
                parameter.nullable === false ? "no" : parameter.nullable === true ? "yes" : "unspecified"
            } | ${parameter.isBinding ? "bindingParameter" : ""} |`,
        );
    }
    lines.push("");
}

function markdownRelatedOperations(lines: string[], view: ExportObjectView): void {
    if (!view.relatedOperations || view.relatedOperations.length === 0) return;
    lines.push("### Related operations", "");
    for (const operation of view.relatedOperations) lines.push(`- ${mdCell(operation.name)} (${operation.kind})`);
    lines.push("");
}

function markdownAnnotations(lines: string[], view: ExportObjectView): void {
    if (view.annotations.length === 0) return;
    lines.push("### Annotations", "", "| Annotation | Value | Vocabulary |", "| --- | --- | --- |");
    for (const annotation of view.annotations) lines.push(`| ${mdCell(annotation.label)} | ${annotation.value ? mdCell(annotation.value) : ""} | ${annotation.vocabulary} |`);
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
