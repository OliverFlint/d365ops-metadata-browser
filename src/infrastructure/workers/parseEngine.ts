import { parseCsdl } from "@/metadata/csdl/parseCsdl";
import { buildSearchIndex } from "@/metadata/search/searchIndex";
import type { MetadataSource } from "@/metadata/model";
import type { ParseOutcome } from "@/metadata/sources/metadataSource";

/**
 * Metadata parse engine (design section 9): runs CSDL parsing and index construction off the main
 * thread via a module worker, with an automatic synchronous fallback when workers are unavailable
 * or fail (e.g. a restricted webview). The public API is Promise-based in both modes, so callers
 * are unaffected.
 */

export interface ParseEngine {
    parse(xml: string, source?: MetadataSource): Promise<ParseOutcome>;
    /** True when parsing runs off the main thread. */
    readonly offThread: boolean;
    dispose(): void;
}

function parseInProcess(xml: string, source: MetadataSource = "odata-csdl"): ParseOutcome {
    const { graph, diagnostics } = parseCsdl(xml, { source });
    return { graph, diagnostics, index: buildSearchIndex(graph) };
}

interface WorkerResponse {
    id: number;
    outcome?: ParseOutcome;
    error?: string;
}

function createSyncEngine(): ParseEngine {
    return {
        offThread: false,
        parse: (xml, source) => Promise.resolve(parseInProcess(xml, source)),
        dispose: () => undefined,
    };
}

export function createParseEngine(): ParseEngine {
    if (typeof Worker === "undefined") return createSyncEngine();

    let worker: Worker;
    try {
        worker = new Worker(new URL("./metadataWorker.ts", import.meta.url), { type: "module" });
    } catch {
        return createSyncEngine();
    }

    let broken = false;
    let nextId = 1;
    const pending = new Map<number, { resolve: (outcome: ParseOutcome) => void; reject: (error: unknown) => void }>();

    const failAll = (error: unknown): void => {
        broken = true;
        for (const entry of pending.values()) entry.reject(error);
        pending.clear();
    };

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const { id, outcome, error } = event.data;
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        if (outcome) entry.resolve(outcome);
        else entry.reject(new Error(error ?? "The parse worker reported an error."));
    };
    worker.onerror = (event) => failAll(event.error ?? new Error(event.message));

    return {
        offThread: true,
        async parse(xml, source) {
            if (broken) return parseInProcess(xml, source);
            const id = nextId++;
            // Transfer the encoded document so a large (~50 MB) `$metadata` is not copied to the worker.
            const bytes = new TextEncoder().encode(xml);
            try {
                return await new Promise<ParseOutcome>((resolve, reject) => {
                    pending.set(id, { resolve, reject });
                    worker.postMessage({ id, bytes, source }, [bytes.buffer]);
                });
            } catch {
                // Worker died or could not be used: mark it broken and fall back so the load succeeds.
                broken = true;
                return parseInProcess(xml, source);
            }
        },
        dispose() {
            try {
                worker.terminate();
            } catch {
                // ignore
            }
            // Settle outstanding work so callers fall back in-process instead of hanging.
            failAll(new Error("The parse engine was disposed."));
        },
    };
}
