import type { OperationsConnectionContext, OperationsMetadataTransport } from "@/infrastructure/pptb";
import { isTransportError } from "@/infrastructure/pptb";
import { parseCsdl } from "@/metadata/csdl/parseCsdl";
import type { Diagnostic, MetadataGraph } from "@/metadata/model";

/**
 * OData metadata acquisition and orchestration (design section 3).
 *
 * Ownership: "Host Integration & Data Services" workstream. Optional REST enrichment and
 * service-document verification are layered on top of this core load.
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
    diagnostics: Diagnostic[];
}

export async function loadODataMetadata(transport: OperationsMetadataTransport, generation: number): Promise<LoadMetadataResult> {
    const connection = await transport.getConnection();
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
        const response = await transport.get("$metadata", { accept: "application/xml" });
        const rawXml = typeof response.body === "string" ? response.body : String(response.body ?? "");
        const { graph, diagnostics } = parseCsdl(rawXml, { source: "odata-csdl" });
        return {
            snapshot: {
                generation,
                connection,
                retrievedAt: new Date().toISOString(),
                graph,
                rawXml,
                diagnostics,
            },
            diagnostics,
        };
    } catch (error) {
        const message = isTransportError(error) ? error.message : String(error);
        const diagnostic: Diagnostic = {
            severity: "error",
            code: isTransportError(error) && error.status ? `metadata-http-${error.status}` : "metadata-retrieval-failed",
            message: `Failed to retrieve /data/$metadata: ${message}`,
            source: "odata-csdl",
            detail: isTransportError(error) ? error.requestId : undefined,
        };
        return { diagnostics: [diagnostic] };
    }
}
