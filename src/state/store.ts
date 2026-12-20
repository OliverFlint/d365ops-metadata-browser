import { create } from "zustand";
import type { OperationsConnectionContext, OperationsMetadataTransport } from "@/infrastructure/pptb";
import { PptbOperationsTransport } from "@/infrastructure/pptb";
import type { Diagnostic } from "@/metadata/model";
import { buildSearchIndex } from "@/metadata/search/searchIndex";
import type { SearchIndex } from "@/metadata/search/searchIndex";
import { loadODataMetadata, loadServiceDocument } from "@/metadata/sources/metadataSource";
import type { MetadataSnapshot } from "@/metadata/sources/metadataSource";
import { LabelResolver } from "@/metadata/enrichment/labels";
import { loadRestMetadata } from "@/metadata/enrichment/restMetadata";
import { applyRestMetadata } from "@/metadata/enrichment/applyEnrichment";
import type { EnrichmentStatus } from "@/metadata/enrichment/types";

/**
 * Connection + load lifecycle (design section 8.1).
 *
 * Ownership: "Host Integration & Data Services" workstream. Responsibilities:
 * - generation guards so late responses/labels never populate the wrong environment;
 * - clear cache/index/labels immediately on a connection change;
 * - deduplicate concurrent loads for the same connection;
 * - keep the last successful snapshot as `stale` on a same-connection failure;
 * - release subscriptions and drop per-connection state on dispose.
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
    /** Optional REST enrichment status (never blocks core browsing). */
    enrichmentStatus: EnrichmentStatus;
    /** Resolve a label lazily against the current connection; null once stale/disposed. */
    resolveLabel: (labelId: string) => Promise<string | null>;
    initialise: () => Promise<void>;
    refresh: () => Promise<void>;
    dispose: () => void;
}

export interface MetadataStoreOptions {
    /** Run optional REST enrichment after a successful load. Defaults to true. */
    enrichment?: boolean;
    /** Default label language. */
    labelLanguage?: string;
    /** Maximum cached label entries. */
    labelCacheSize?: number;
}

const EMPTY_INDEX: SearchIndex = { entries: [] };

function connectionKey(connection: OperationsConnectionContext | null): string {
    return connection ? `${connection.connectionId}|${connection.environmentUrl}` : "none";
}

function sameConnection(a: OperationsConnectionContext | null, b: OperationsConnectionContext | null): boolean {
    return connectionKey(a) === connectionKey(b);
}

export function createMetadataStore(transport: OperationsMetadataTransport = new PptbOperationsTransport(), options: MetadataStoreOptions = {}) {
    let unsubscribe: (() => void) | null = null;
    let labelResolver: LabelResolver | null = null;
    let inFlight: Promise<void> | null = null;
    let inFlightKey: string | null = null;

    return create<MetadataStoreState>((set, get) => {
        function resetConnectionState(connection: OperationsConnectionContext | null): void {
            labelResolver?.clear();
            labelResolver = connection
                ? new LabelResolver(transport, { language: options.labelLanguage, maxEntries: options.labelCacheSize })
                : null;
            set({
                connection,
                snapshot: null,
                index: EMPTY_INDEX,
                diagnostics: [],
                lastSuccessfulAt: null,
                enrichmentStatus: "idle",
            });
        }

        async function runEnrichment(generation: number, snapshot: MetadataSnapshot): Promise<void> {
            set({ enrichmentStatus: "loading" });
            try {
                const serviceDocument = await loadServiceDocument(transport, snapshot.connection);
                if (get().generation !== generation) return;

                const rest = await loadRestMetadata(transport);
                if (get().generation !== generation) return;

                if (rest.status === "unavailable") {
                    set((state) => ({ enrichmentStatus: "unavailable", diagnostics: [...state.diagnostics, ...serviceDocument.diagnostics, ...rest.diagnostics] }));
                    return;
                }

                const applied = applyRestMetadata(snapshot.graph, rest);
                if (get().generation !== generation) return;

                set((state) => ({
                    snapshot: state.snapshot ? { ...state.snapshot, graph: applied.graph, diagnostics: [...state.snapshot.diagnostics, ...applied.diagnostics] } : state.snapshot,
                    index: buildSearchIndex(applied.graph),
                    enrichmentStatus: rest.status === "partial" ? "partial" : "complete",
                    diagnostics: [...state.diagnostics, ...serviceDocument.diagnostics, ...rest.diagnostics, ...applied.diagnostics],
                }));
            } catch (error) {
                // Enrichment is optional (design section 3): a failure must never block core browsing.
                if (get().generation !== generation) return;
                set((state) => ({
                    enrichmentStatus: "unavailable",
                    diagnostics: [
                        ...state.diagnostics,
                        {
                            severity: "warning",
                            code: "enrichment-failed",
                            message: `Optional enrichment failed: ${error instanceof Error ? error.message : String(error)}`,
                        },
                    ],
                }));
            }
        }

        async function runLoad(generation: number, connection: OperationsConnectionContext | null): Promise<void> {
            if (!connection) {
                resetConnectionState(null);
                set({ status: "no-connection" });
                return;
            }

            const changed = !sameConnection(get().connection, connection);
            if (changed) resetConnectionState(connection);
            else set({ connection });

            const result = await loadODataMetadata(transport, generation, connection);
            if (get().generation !== generation) return;

            if (result.snapshot) {
                set({
                    status: "ready",
                    connection,
                    snapshot: result.snapshot,
                    index: buildSearchIndex(result.snapshot.graph),
                    diagnostics: result.diagnostics,
                    lastSuccessfulAt: result.snapshot.retrievedAt,
                    enrichmentStatus: options.enrichment === false ? "idle" : "loading",
                });
                if (options.enrichment !== false) void runEnrichment(generation, result.snapshot);
                return;
            }

            // Same-connection failure: keep the last successful snapshot visible as stale.
            const previous = get().snapshot;
            set({
                status: previous && !changed ? "stale" : "error",
                connection,
                diagnostics: result.diagnostics,
            });
        }

        return {
            status: "idle",
            connection: null,
            snapshot: null,
            index: EMPTY_INDEX,
            diagnostics: [],
            lastSuccessfulAt: null,
            generation: 0,
            enrichmentStatus: "idle",

            async initialise() {
                unsubscribe?.();
                unsubscribe = transport.onConnectionChanged(() => {
                    void get().refresh();
                });
                await get().refresh();
            },

            async refresh() {
                const connection = await transport.getConnection();
                const key = connectionKey(connection);

                // Deduplicate concurrent loads for the same connection.
                if (inFlight && inFlightKey === key) return inFlight;

                const generation = get().generation + 1;
                set({ generation, status: "loading" });

                let task: Promise<void>;
                task = runLoad(generation, connection).finally(() => {
                    if (inFlight === task) {
                        inFlight = null;
                        inFlightKey = null;
                    }
                });
                inFlight = task;
                inFlightKey = key;
                return task;
            },

            async resolveLabel(labelId: string): Promise<string | null> {
                const resolver = labelResolver;
                if (!resolver) return null;
                const generation = get().generation;
                const text = await resolver.resolve(labelId);
                // Discard a late label response that resolved after the connection changed.
                if (get().generation !== generation || labelResolver !== resolver) return null;
                return text;
            },

            dispose() {
                unsubscribe?.();
                unsubscribe = null;
                labelResolver?.clear();
                labelResolver = null;
                inFlight = null;
                inFlightKey = null;
                // Bump the generation so any in-flight load/label result is discarded.
                set((state) => ({ generation: state.generation + 1 }));
            },
        };
    });
}

export const useMetadataStore = createMetadataStore();
