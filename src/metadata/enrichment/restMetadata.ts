import type { OperationsMetadataTransport } from "@/infrastructure/pptb";
import { classifyTransportError, isOptionalEndpointUnavailable, isTransportError, withGetRetry } from "@/infrastructure/pptb";
import type { RetryPolicy } from "@/infrastructure/pptb";
import type { Diagnostic } from "@/metadata/model";
import type { RestEntityInfo, RestMetadataResult } from "./types";

/**
 * Optional REST metadata acquisition (`GET /Metadata/DataEntities`). Best-effort: never throws,
 * follows service pagination when present, and reports partial availability instead of failing.
 */

export interface RestMetadataOptions {
    /** Endpoint path. Defaults to the REST metadata entity catalogue. */
    path?: string;
    accept?: string;
    /** Maximum pages to follow, bounding work and pagination loops. Defaults to 20. */
    maxPages?: number;
    retry?: RetryPolicy;
}

const DEFAULT_PATH = "Metadata/DataEntities";

export async function loadRestMetadata(transport: OperationsMetadataTransport, options: RestMetadataOptions = {}): Promise<RestMetadataResult> {
    const accept = options.accept ?? "application/json";
    const maxPages = Math.max(1, Math.floor(options.maxPages ?? 20));
    const entities: RestEntityInfo[] = [];
    const diagnostics: Diagnostic[] = [];
    let path = options.path ?? DEFAULT_PATH;
    let pages = 0;

    while (pages < maxPages) {
        let response: { body: unknown };
        try {
            response = await withGetRetry(() => transport.get(path, { accept }), options.retry);
        } catch (error) {
            const optional = isOptionalEndpointUnavailable(error);
            diagnostics.push({
                severity: optional ? "info" : "warning",
                code: pages === 0 ? "rest-metadata-unavailable" : "rest-metadata-partial",
                message: optional
                    ? "REST metadata enrichment is unavailable or not permitted by the Operations provider; core OData browsing is unaffected."
                    : `REST metadata enrichment failed (${isTransportError(error) ? error.message : String(error)}).`,
                source: "rest-metadata",
                detail: isTransportError(error) ? [error.requestId, error.code].filter(Boolean).join(" ") || undefined : undefined,
            });
            return { status: pages === 0 ? "unavailable" : "partial", entities, pages, diagnostics };
        }

        const page = extractPage(response.body);
        if (page === null) {
            diagnostics.push({
                severity: "warning",
                code: "rest-metadata-content-type",
                message: "REST metadata response was not a recognised JSON entity catalogue.",
                source: "rest-metadata",
            });
            return { status: pages === 0 ? "unavailable" : "partial", entities, pages, diagnostics };
        }

        pages += 1;
        entities.push(...page.entities);
        const next = page.nextLink;
        if (!next) break;
        path = next;
        if (pages >= maxPages) {
            diagnostics.push({
                severity: "info",
                code: "rest-metadata-pagination-limit",
                message: `REST metadata pagination stopped after ${maxPages} pages.`,
                source: "rest-metadata",
            });
        }
    }

    if (entities.length === 0) {
        diagnostics.push({
            severity: "info",
            code: "rest-metadata-empty",
            message: "REST metadata returned no entity rows.",
            source: "rest-metadata",
        });
    }

    return { status: "complete", entities, pages, diagnostics };
}

interface ParsedPage {
    entities: RestEntityInfo[];
    nextLink?: string;
}

function extractPage(body: unknown): ParsedPage | null {
    const rows = extractRows(body);
    if (rows === null) return null;
    const entities: RestEntityInfo[] = [];
    for (const row of rows) {
        const info = toEntityInfo(row);
        if (info) entities.push(info);
    }
    const nextLink = body && typeof body === "object" ? (body as { "@odata.nextLink"?: unknown })["@odata.nextLink"] : undefined;
    return { entities, nextLink: typeof nextLink === "string" && nextLink.trim() !== "" ? nextLink : undefined };
}

function extractRows(body: unknown): unknown[] | null {
    if (Array.isArray(body)) return body;
    if (body && typeof body === "object") {
        const value = (body as { value?: unknown }).value;
        if (Array.isArray(value)) return value;
    }
    return null;
}

function toEntityInfo(row: unknown): RestEntityInfo | null {
    if (!row || typeof row !== "object") return null;
    const record = row as Record<string, unknown>;
    const entitySetName = firstString(record.EntitySetName) ?? firstString(record.Name);
    if (!entitySetName) return null;
    const info: RestEntityInfo = { entitySetName };
    const internalName = firstString(record.DataEntityName);
    if (internalName) info.internalName = internalName;
    const labelId = firstString(record.LabelId);
    if (labelId) info.labelId = labelId;
    const isPublic = record.IsPublic;
    if (typeof isPublic === "boolean") info.isPublic = isPublic;
    else if (typeof isPublic === "string") info.isPublic = isPublic.toLowerCase() === "yes" || isPublic.toLowerCase() === "true";
    return info;
}

function firstString(value: unknown): string | undefined {
    return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/** True when the failure kind means enrichment is simply unavailable (used for reporting). */
export function isEnrichmentUnavailable(error: unknown): boolean {
    return isOptionalEndpointUnavailable(error) || classifyTransportError(error) === "network";
}
