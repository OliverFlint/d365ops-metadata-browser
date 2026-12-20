import { create } from "zustand";
import type { OperationsConnectionContext, OperationsMetadataTransport } from "@/infrastructure/pptb";
import { PptbOperationsTransport } from "@/infrastructure/pptb";
import type { Diagnostic } from "@/metadata/model";
import { buildSearchIndex } from "@/metadata/search/searchIndex";
import type { SearchIndex } from "@/metadata/search/searchIndex";
import { loadODataMetadata } from "@/metadata/sources/metadataSource";
import type { MetadataSnapshot } from "@/metadata/sources/metadataSource";

/**
 * Connection + load lifecycle (design section 8.1).
 *
 * Ownership: "Host Integration & Data Services" workstream. This baseline implements the
 * generation guard and stale-on-failure rule; extend for enrichment, deduped loads and
 * label caching.
 */

export type LoadStatus = "idle" | "loading" | "ready" | "stale" | "error" | "no-connection";

export interface MetadataStoreState {
    status: LoadStatus;
    connection: OperationsConnectionContext | null;
    snapshot: MetadataSnapshot | null;
    index: SearchIndex;
    diagnostics: Diagnostic[];
    lastSuccessfulAt: string | null;
    /** Monotonic load/connection generation. Late responses with a stale value are discarded. */
    generation: number;
    initialise: () => Promise<void>;
    refresh: () => Promise<void>;
    dispose: () => void;
}

export function createMetadataStore(transport: OperationsMetadataTransport = new PptbOperationsTransport()) {
    let unsubscribe: (() => void) | null = null;

    return create<MetadataStoreState>((set, get) => ({
        status: "idle",
        connection: null,
        snapshot: null,
        index: { entries: [] },
        diagnostics: [],
        lastSuccessfulAt: null,
        generation: 0,

        async initialise() {
            unsubscribe?.();
            unsubscribe = transport.onConnectionChanged(() => {
                void get().refresh();
            });
            await get().refresh();
        },

        async refresh() {
            const generation = get().generation + 1;
            set({ generation, status: "loading" });

            const connection = await transport.getConnection();
            if (get().generation !== generation) return;

            if (!connection) {
                set({ status: "no-connection", connection: null, snapshot: null, index: { entries: [] }, diagnostics: [] });
                return;
            }

            const result = await loadODataMetadata(transport, generation);
            if (get().generation !== generation) return;

            if (result.snapshot) {
                set({
                    status: "ready",
                    connection,
                    snapshot: result.snapshot,
                    index: buildSearchIndex(result.snapshot.graph),
                    diagnostics: result.diagnostics,
                    lastSuccessfulAt: result.snapshot.retrievedAt,
                });
                return;
            }

            // Same-connection failure: keep the last successful snapshot visible as stale.
            const previous = get().snapshot;
            set({
                status: previous ? "stale" : "error",
                connection,
                diagnostics: result.diagnostics,
            });
        },

        dispose() {
            unsubscribe?.();
            unsubscribe = null;
        },
    }));
}

export const useMetadataStore = createMetadataStore();
