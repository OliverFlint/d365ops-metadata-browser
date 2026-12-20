import type { OperationsConnectionContext, OperationsMetadataTransport } from "@/infrastructure/pptb";
import { classifyTransportError, isOptionalEndpointUnavailable, isTransportError, withGetRetry } from "@/infrastructure/pptb";
import { parseCsdl } from "@/metadata/csdl/parseCsdl";
import type { Diagnostic, MetadataGraph, MetadataSource } from "@/metadata/model";
import type { SearchIndex } from "@/metadata/search/searchIndex";

/**
 * OData metadata acquisition and orchestration (design section 3).
 *
 * Ownership: "Host Integration & Data Services" workstream. Optional REST enrichment and
 * service-document verification are layered on top of the core OData load and must never
 * block core browsing.
 */

export interface MetadataSnapshot {
    /** Connection/load generation this snapshot belongs to. */
    generation: number;
    connection: OperationsConnectionContext;
    retrievedAt: string;
    graph: MetadataGraph;
    rawXml: string;
    diagnostics: Diagnostic[];
}

export interface LoadMetadataResult {
    snapshot?: MetadataSnapshot;
    /** Search index produced while parsing; present when an off-thread parser is supplied. */
    index?: SearchIndex;
    diagnostics: Diagnostic[];
}

/** Result of parsing a CSDL document, including the search index built alongside the graph. */
export interface ParseOutcome {
    graph: MetadataGraph;
    diagnostics: Diagnostic[];
    index?: SearchIndex;
}

/**
 * Pluggable parse step. The store injects an off-thread engine (Web Worker) here; tests and the
 * default path parse in-process. Kept minimal so the pure parser stays testable on its own.
 */
export type MetadataParser = (xml: string, source?: MetadataSource) => Promise<ParseOutcome>;

export interface ServiceDocumentVerification {
    /** True when the service document was retrieved and parsed. */
    available: boolean;
    /** Collection names advertised by the service document (empty when unavailable). */
    collections: string[];
    diagnostics: Diagnostic[];
}

export interface MetadataBundleResult extends LoadMetadataResult {
    serviceDocument: ServiceDocumentVerification;
}

function diagnosticForFailure(error: unknown, operation: string, source: MetadataSource): Diagnostic {
    const kind = classifyTransportError(error);
    const status = isTransportError(error) ? error.status : undefined;
    const detail = isTransportError(error) ? [error.requestId, error.code].filter(Boolean).join(" ") || undefined : undefined;
    const message = isTransportError(error) ? error.message : String(error);
    const guidance: Record<string, string> = {
        auth: "Authentication failed. Sign in again or reselect the connection.",
        forbidden: "Access denied. Your identity does not have permission for this endpoint.",
        throttled: "The environment is rate limiting requests. Try again shortly.",
        server: "The environment returned a server error.",
        notFound: "The endpoint is not available in this environment.",
        unsupported: "The endpoint is not supported by this environment.",
        network: "Could not reach the environment. Check connectivity.",
        unknown: "The request failed.",
    };
    return {
        severity: kind === "auth" || kind === "forbidden" ? "error" : "warning",
        code: status ? `${operation}-http-${status}` : `${operation}-failed`,
        message: `${guidance[kind] ?? guidance.unknown} (${message})`,
        source,
        detail,
    };
}

/**
 * Core OData CSDL load. `$metadata` is authoritative for the OData contract; a failure here
 * must not be presented as an empty catalogue.
 */
export async function loadODataMetadata(
    transport: OperationsMetadataTransport,
    generation: number,
    resolvedConnection?: OperationsConnectionContext | null,
    parser?: MetadataParser,
): Promise<LoadMetadataResult> {
    const connection = resolvedConnection === undefined ? await transport.getConnection() : resolvedConnection;
    if (!connection) {
        return {
            diagnostics: [
                {
                    severity: "error",
                    code: "no-compatible-connection",
                    message: "Select an Operations (Finance & Operations) connection to load metadata.",
                },
            ],
        };
    }

    try {
        const response = await withGetRetry(() => transport.get("$metadata", { accept: "application/xml" }));
        const rawXml = typeof response.body === "string" ? response.body : String(response.body ?? "");
        let outcome: ParseOutcome;
        if (parser) {
            outcome = await parser(rawXml, "odata-csdl");
        } else {
            const parsed = parseCsdl(rawXml, { source: "odata-csdl" });
            outcome = { graph: parsed.graph, diagnostics: parsed.diagnostics };
        }
        return {
            snapshot: {
                generation,
                connection,
                retrievedAt: new Date().toISOString(),
                graph: outcome.graph,
                rawXml,
                diagnostics: outcome.diagnostics,
            },
            index: outcome.index,
            diagnostics: outcome.diagnostics,
        };
    } catch (error) {
        return { diagnostics: [diagnosticForFailure(error, "metadata", "odata-csdl")] };
    }
}

/**
 * Best-effort service-document verification (`GET /data/`). Never blocks core browsing: an
 * unavailable or unexpected response yields `available: false` plus an informational warning.
 */
export async function loadServiceDocument(
    transport: OperationsMetadataTransport,
    resolvedConnection?: OperationsConnectionContext | null,
): Promise<ServiceDocumentVerification> {
    const connection = resolvedConnection === undefined ? await transport.getConnection() : resolvedConnection;
    if (!connection) {
        return {
            available: false,
            collections: [],
            diagnostics: [
                {
                    severity: "info",
                    code: "service-document-skipped",
                    message: "Service-document verification skipped: no compatible Operations connection.",
                    source: "odata-service-document",
                },
            ],
        };
    }

    try {
        const response = await withGetRetry(() =>
            transport.getServiceDocument
                ? transport.getServiceDocument()
                : transport.get("", { accept: "application/json" }),
        );
        const collections = extractCollections(response.body);
        if (collections === null) {
            return {
                available: false,
                collections: [],
                diagnostics: [
                    {
                        severity: "warning",
                        code: "service-document-unexpected-content",
                        message: "The OData service document did not contain a recognised collection list.",
                        source: "odata-service-document",
                    },
                ],
            };
        }
        return { available: true, collections, diagnostics: [] };
    } catch (error) {
        const optional = isOptionalEndpointUnavailable(error);
        return {
            available: false,
            collections: [],
            diagnostics: [
                {
                    severity: "info",
                    code: optional ? "service-document-unavailable" : "service-document-failed",
                    message: optional
                        ? "Service-document verification is unavailable; core OData browsing is unaffected."
                        : `Service-document verification failed (${isTransportError(error) ? error.message : String(error)}).`,
                    source: "odata-service-document",
                },
            ],
        };
    }
}

/**
 * Full acquisition orchestration: authoritative CSDL load plus optional service-document
 * verification. The snapshot is present only when the core load succeeded.
 */
export async function loadMetadataBundle(transport: OperationsMetadataTransport, generation: number): Promise<MetadataBundleResult> {
    const connection = await transport.getConnection();
    const core = await loadODataMetadata(transport, generation, connection);
    const serviceDocument = await loadServiceDocument(transport, connection);
    return {
        ...core,
        diagnostics: [...core.diagnostics, ...serviceDocument.diagnostics],
        serviceDocument,
    };
}

function extractCollections(body: unknown): string[] | null {
    if (!body || typeof body !== "object") return null;
    const value = (body as { value?: unknown }).value;
    if (!Array.isArray(value)) return null;
    const names: string[] = [];
    for (const entry of value) {
        if (entry && typeof entry === "object" && typeof (entry as { name?: unknown }).name === "string") {
            names.push((entry as { name: string }).name);
        }
    }
    return names;
}
