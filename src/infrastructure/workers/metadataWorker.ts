import { parseCsdl } from "@/metadata/csdl/parseCsdl";
import { buildSearchIndex } from "@/metadata/search/searchIndex";
import type { MetadataSource } from "@/metadata/model";
import type { ParseOutcome } from "@/metadata/sources/metadataSource";

/**
 * Parse worker. Runs CSDL parsing and search-index construction off the main thread so a large
 * (tens of MB) `$metadata` document does not freeze the webview (design section 9).
 *
 * Kept dependency-light: it imports only pure metadata modules.
 */

interface WorkerRequest {
    id: number;
    /** UTF-8 encoded CSDL document (transferred to avoid a copy). */
    bytes: Uint8Array;
    source?: MetadataSource;
}

interface WorkerScope {
    onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
    postMessage: (message: unknown) => void;
}

const ctx = self as unknown as WorkerScope;

ctx.onmessage = (event) => {
    const { id, bytes, source } = event.data;
    try {
        const xml = new TextDecoder().decode(bytes);
        const { graph, diagnostics } = parseCsdl(xml, { source: source ?? "odata-csdl" });
        const outcome: ParseOutcome = { graph, diagnostics, index: buildSearchIndex(graph) };
        ctx.postMessage({ id, outcome });
    } catch (error) {
        ctx.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
    }
};
