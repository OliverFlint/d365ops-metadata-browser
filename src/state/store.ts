import { create } from "zustand";
import type { OperationsConnectionContext, OperationsMetadataTransport } from "@/infrastructure/pptb";
import { PptbOperationsTransport } from "@/infrastructure/pptb";
import { createParseEngine } from "@/infrastructure/workers/parseEngine";
import type { Diagnostic } from "@/metadata/model";
import { buildSearchIndex } from "@/metadata/search/searchIndex";
import type { SearchIndex } from "@/metadata/search/searchIndex";
import { loadODataMetadata, loadServiceDocument } from "@/metadata/sources/metadataSource";
import type { MetadataSnapshot } from "@/metadata/sources/metadataSource";
import { LabelResolver } from "@/metadata/enrichment/labels";
import { loadRestMetadata } from "@/metadata/enrichment/restMetadata";
import { applyRestMetadata } from "@/metadata/enrichment/applyEnrichment";
import type { EnrichmentStatus, RestMetadataResult } from "@/metadata/enrichment/types";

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
    /** Whether optional REST enrichment is enabled (user opt-in). */
    enrichmentEnabled: boolean;
    /** Enable or disable optional enrichment at runtime. */
    setEnrichmentEnabled: (enabled: boolean) => void;
    /** Resolve a label lazily against the current connection; null once stale/disposed. */
    resolveLabel: (labelId: string) => Promise<string | null>;
    initialise: () => Promise<void>;
    refresh: () => Promise<void>;
    dispose: () => void;
}

export interface MetadataStoreOptions {
    /**
     * Enable optional REST enrichment (opt-in). Defaults to false: the Operations provider only
     * permits `/data`-relative paths, so the separate REST metadata service is usually unreachable
     * and attempting it on every load just adds latency and noise.
     */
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
    // Parse + index off the main thread where the host allows it (falls back to in-process).
    const parseEngine = createParseEngine();
    let unsubscribe: (() => void) | null = null;
    let labelResolver: LabelResolver | null = null;
    let inFlight: Promise<void> | null = null;
    let inFlightKey: string | null = null;
    // Enrichment state belongs to the current connection and is cleared on a connection change.
    // It is attempted at most once per connection; a usable outcome is cached and re-applied to
    // each new snapshot so enrichment survives a refresh.
    let enrichmentAttempted = false;
    let enrichmentInFlight = false;
    let appliedEnrichment: { status: EnrichmentStatus; rest: RestMetadataResult } | null = null;
    let enrichmentOutcomeStatus: EnrichmentStatus = "idle";
    let enrichmentFailureDiagnostics: Diagnostic[] = [];

    return create<MetadataStoreState>((set, get) => {
        function resetConnectionState(connection: OperationsConnectionContext | null): void {
            labelResolver?.clear();
            labelResolver = connection
                ? new LabelResolver(transport, { language: options.labelLanguage, maxEntries: options.labelCacheSize })
                : null;
            enrichmentAttempted = false;
            enrichmentInFlight = false;
            appliedEnrichment = null;
            enrichmentOutcomeStatus = "idle";
            enrichmentFailureDiagnostics = [];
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
            if (enrichmentInFlight || !get().enrichmentEnabled) return;
            enrichmentInFlight = true;
            const collected: Diagnostic[] = [];
            set({ enrichmentStatus: "loading" });
            try {
                const serviceDocument = await loadServiceDocument(transport, snapshot.connection);
                collected.push(...serviceDocument.diagnostics);
                // Bail if superseded or if the user opted out while this attempt was in flight.
                if (get().generation !== generation || !get().enrichmentEnabled) return;

                const rest = await loadRestMetadata(transport);
                collected.push(...rest.diagnostics);
                if (get().generation !== generation || !get().enrichmentEnabled) return;

                enrichmentAttempted = true;

                if (rest.status === "unavailable") {
                    appliedEnrichment = null;
                    enrichmentOutcomeStatus = "unavailable";
                    enrichmentFailureDiagnostics = collected;
                    set((state) => ({ enrichmentStatus: "unavailable", diagnostics: [...state.diagnostics, ...collected] }));
                    return;
                }

                const status: EnrichmentStatus = rest.status === "partial" ? "partial" : "complete";
                const applied = applyRestMetadata(snapshot.graph, rest);
                appliedEnrichment = { status, rest };
                enrichmentOutcomeStatus = status;
                enrichmentFailureDiagnostics = [];
                set((state) => ({
                    snapshot: state.snapshot ? { ...state.snapshot, graph: applied.graph, diagnostics: [...state.snapshot.diagnostics, ...applied.diagnostics] } : state.snapshot,
                    index: buildSearchIndex(applied.graph),
                    enrichmentStatus: status,
                    diagnostics: [...state.diagnostics, ...collected, ...applied.diagnostics],
                }));
            } catch (error) {
                // Enrichment is optional (design section 3): a failure must never block core browsing.
                if (get().generation !== generation) return;
                collected.push({
                    severity: "warning",
                    code: "enrichment-failed",
                    message: `Optional enrichment failed: ${error instanceof Error ? error.message : String(error)}`,
                    source: "rest-metadata",
                });
                enrichmentAttempted = true;
                appliedEnrichment = null;
                enrichmentOutcomeStatus = "unavailable";
                enrichmentFailureDiagnostics = collected;
                set((state) => ({ enrichmentStatus: "unavailable", diagnostics: [...state.diagnostics, ...collected] }));
            } finally {
                enrichmentInFlight = false;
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

            const result = await loadODataMetadata(transport, generation, connection, parseEngine.parse);
            if (get().generation !== generation) return;

            if (result.snapshot) {
                const enrichmentEnabled = get().enrichmentEnabled;
                // Re-apply the cached enrichment to the fresh snapshot so a refresh does not drop it.
                const cache = enrichmentEnabled ? appliedEnrichment : null;
                let snapshot = result.snapshot;
                let index = result.index;
                let enrichmentStatus: EnrichmentStatus = enrichmentEnabled ? enrichmentOutcomeStatus : "idle";
                if (cache) {
                    const applied = applyRestMetadata(snapshot.graph, cache.rest);
                    snapshot = { ...snapshot, graph: applied.graph, diagnostics: [...snapshot.diagnostics, ...applied.diagnostics] };
                    index = buildSearchIndex(applied.graph);
                    enrichmentStatus = cache.status;
                }

                const willAttempt = enrichmentEnabled && !enrichmentAttempted && !enrichmentInFlight;
                set({
                    status: "ready",
                    connection,
                    snapshot,
                    index: index ?? buildSearchIndex(snapshot.graph),
                    diagnostics: [...snapshot.diagnostics, ...enrichmentFailureDiagnostics],
                    lastSuccessfulAt: result.snapshot.retrievedAt,
                    enrichmentStatus: willAttempt ? "loading" : enrichmentStatus,
                });
                if (willAttempt) void runEnrichment(generation, snapshot);
                return;
            }

            // Same-connection failure: keep the last successful snapshot visible as stale, and keep
            // the cached enrichment diagnostics so the reported enrichment state stays accurate.
            const previous = get().snapshot;
            const preservedEnrichment = get().diagnostics.filter((diagnostic) => diagnostic.source === "rest-metadata");
            set({
                status: previous && !changed ? "stale" : "error",
                connection,
                diagnostics: [...result.diagnostics, ...preservedEnrichment],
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
            enrichmentEnabled: options.enrichment ?? false,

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

            setEnrichmentEnabled(enabled: boolean): void {
                if (!enabled) {
                    // Suppress an in-flight attempt (runEnrichment re-checks the flag after each await)
                    // and drop cached enrichment so the reported state matches the toggle.
                    appliedEnrichment = null;
                    enrichmentFailureDiagnostics = [];
                    enrichmentAttempted = false;
                    enrichmentOutcomeStatus = "idle";
                    set((state) => ({
                        enrichmentEnabled: false,
                        enrichmentStatus: "idle",
                        diagnostics: state.diagnostics.filter((diagnostic) => diagnostic.source !== "rest-metadata"),
                    }));
                    return;
                }
                set({ enrichmentEnabled: true });
                const { snapshot, connection, generation } = get();
                if (snapshot && connection && !enrichmentAttempted && !enrichmentInFlight) {
                    void runEnrichment(generation, snapshot);
                }
            },

            dispose() {
                unsubscribe?.();
                unsubscribe = null;
                parseEngine.dispose();
                labelResolver?.clear();
                labelResolver = null;
                inFlight = null;
                inFlightKey = null;
                enrichmentAttempted = false;
                enrichmentInFlight = false;
                appliedEnrichment = null;
                enrichmentOutcomeStatus = "idle";
                enrichmentFailureDiagnostics = [];
                // Bump the generation so any in-flight load/label result is discarded.
                set((state) => ({ generation: state.generation + 1 }));
            },
        };
    });
}

export const useMetadataStore = createMetadataStore();
