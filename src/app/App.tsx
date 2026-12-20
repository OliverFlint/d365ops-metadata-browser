import { useEffect, useMemo, useState } from "react";
import { useMetadataStore } from "@/state/store";
import type { LoadStatus } from "@/state/store";
import type { Diagnostic, MetadataGraph } from "@/metadata/model";
import { allObjects } from "@/metadata/model";
import { StatusIndicator } from "@/components/StatusIndicator";
import { EmptyState } from "@/components/EmptyState";
import { GlobalSearch } from "@/features/search/GlobalSearch";
import { ExplorerPanel } from "@/features/explorer/ExplorerPanel";
import { DetailPanel } from "@/features/detail/DetailPanel";
import { DetailTabs, tabButtonId, tabPanelId } from "@/features/detail/DetailTabs";
import type { DetailTabItem } from "@/features/detail/DetailTabs";
import { DiagnosticsPanel } from "@/features/diagnostics/DiagnosticsPanel";
import { ExportMenu } from "@/features/export/ExportMenu";
import { SelectionProvider, useSelection } from "@/features/explorer/selectionContext";
import type { OpenObjectTab } from "@/features/explorer/selectionContext";
import { ConnectionGuidance } from "./ConnectionGuidance";
import { StatusBar } from "./StatusBar";
import { MetadataStoreProvider, useMetadataStoreSelector, type MetadataStore } from "./storeContext";
import { presentStatus } from "./statusPresentation";
import { useHostTheme } from "./theme";

/**
 * Application shell (design section 4). Composes the explorer, the tabbed main panel, global
 * search, status bar and diagnostics. The store is injected via context so tests can supply a
 * store built over a mock transport.
 */
export function App({ store = useMetadataStore }: { store?: MetadataStore } = {}): JSX.Element {
    return (
        <MetadataStoreProvider store={store}>
            <SelectionProvider>
                <AppShell />
            </SelectionProvider>
        </MetadataStoreProvider>
    );
}

function AppShell(): JSX.Element {
    useHostTheme();

    const status = useMetadataStoreSelector((state) => state.status);
    const connection = useMetadataStoreSelector((state) => state.connection);
    const snapshot = useMetadataStoreSelector((state) => state.snapshot);
    const diagnostics = useMetadataStoreSelector((state) => state.diagnostics);
    const lastSuccessfulAt = useMetadataStoreSelector((state) => state.lastSuccessfulAt);
    const enrichmentEnabled = useMetadataStoreSelector((state) => state.enrichmentEnabled);
    const enrichmentStatus = useMetadataStoreSelector((state) => state.enrichmentStatus);
    const setEnrichmentEnabled = useMetadataStoreSelector((state) => state.setEnrichmentEnabled);
    const refresh = useMetadataStoreSelector((state) => state.refresh);
    const initialise = useMetadataStoreSelector((state) => state.initialise);
    const dispose = useMetadataStoreSelector((state) => state.dispose);

    const { selection, openTabs, activeId, select, activateTab, closeTab, closeAllTabs, setTabSection, retainTabs } = useSelection();
    const [view, setView] = useState<"browse" | "diagnostics">("browse");

    useEffect(() => {
        void initialise();
        return () => dispose();
    }, [initialise, dispose]);

    const graph = snapshot?.graph;

    const objectIndex = useMemo(() => {
        if (!graph) return null;
        return new Map(allObjects(graph).map((object) => [object.id, object] as const));
    }, [graph]);

    // Drop tabs whose objects are not in the current snapshot (e.g. after a connection change).
    useEffect(() => {
        if (!objectIndex) return;
        retainTabs(new Set(objectIndex.keys()));
    }, [objectIndex, retainTabs]);

    const tabItems = useMemo<DetailTabItem[]>(() => {
        if (!objectIndex) return [];
        return openTabs.flatMap((tab) => {
            const object = objectIndex.get(tab.id);
            return object ? [{ id: tab.id, label: object.name, kind: object.kind }] : [];
        });
    }, [openTabs, objectIndex]);

    const activeTab: OpenObjectTab | null = openTabs.find((tab) => tab.id === activeId) ?? null;
    const rawXml = snapshot?.rawXml ?? "";

    const odata = presentStatus(status);
    const warnings = diagnostics.filter((diagnostic) => diagnostic.severity !== "info");

    return (
        <div className="app" data-status={status}>
            <header className="app__bar">
                <div className="app__brand">
                    <p className="app__eyebrow">Operations Metadata Browser</p>
                    <h1 className="app__title">Dynamics 365 Finance &amp; Operations</h1>
                </div>

                <div className="app__environment" aria-label="Environment">
                    {connection ? (
                        <>
                            <span className="app__env-name">{connection.name ?? connection.environmentUrl}</span>
                            <span className="app__env-url muted">{connection.environmentUrl}</span>
                        </>
                    ) : (
                        <span className="muted">No environment selected</span>
                    )}
                    <StatusIndicator presentation={odata} />
                </div>

                <div className="app__actions">
                    <GlobalSearch />
                    <button type="button" className="button" onClick={() => void refresh()} disabled={status === "loading"}>
                        Refresh
                    </button>
                    <button
                        type="button"
                        className="button"
                        aria-pressed={enrichmentEnabled}
                        title="Optional REST metadata enrichment. The Operations provider only permits /data paths, so this is usually unavailable."
                        onClick={() => setEnrichmentEnabled(!enrichmentEnabled)}
                    >
                        Enrichment{enrichmentEnabled ? ": on" : ": off"}
                    </button>
                    <button
                        type="button"
                        className="button"
                        aria-pressed={view === "diagnostics"}
                        onClick={() => setView((current) => (current === "diagnostics" ? "browse" : "diagnostics"))}
                    >
                        Diagnostics
                    </button>
                    {graph ? (
                        <ExportMenu
                            graph={graph}
                            environmentUrl={connection?.environmentUrl ?? ""}
                            selectedId={selection.id}
                            rawXml={snapshot?.rawXml}
                        />
                    ) : null}
                </div>
            </header>

            {status === "stale" ? (
                <div className="banner banner--warn" role="alert">
                    <strong>Stale data.</strong> The last refresh failed; the previous snapshot for this connection is still shown.{" "}
                    {diagnostics[0]?.message ?? "Refresh to try again."}
                </div>
            ) : null}

            {status === "ready" && warnings.length > 0 ? (
                <div className="banner banner--partial" role="status">
                    Metadata loaded with {warnings.length} warning{warnings.length === 1 ? "" : "s"}. See Diagnostics for details.
                </div>
            ) : null}

            <div className="app__body">
                {view === "diagnostics" ? (
                    <DiagnosticsPanel graph={graph} diagnostics={diagnostics} lastSuccessfulAt={lastSuccessfulAt} status={status} enrichmentStatus={enrichmentStatus} />
                ) : (
                    <>
                        <div className="app__explorer">
                            {graph ? (
                                <ExplorerPanel graph={graph} />
                            ) : (
                                <aside className="explorer" aria-label="Explorer">
                                    <h2 className="panel-heading">Explorer</h2>
                                    <p className="muted">Metadata is not loaded.</p>
                                </aside>
                            )}
                        </div>
                        <main className="app__detail">
                            {tabItems.length > 0 ? (
                                <DetailTabs items={tabItems} activeId={activeId} onActivate={activateTab} onClose={closeTab} onCloseAll={closeAllTabs} />
                            ) : null}
                            <div className="app__detail-view">
                                <MainPane
                                    status={status}
                                    graph={graph}
                                    diagnostics={diagnostics}
                                    rawXml={rawXml}
                                    activeTab={activeTab}
                                    onSectionChange={(next) => {
                                        if (activeTab) setTabSection(activeTab.id, next);
                                    }}
                                    onNavigate={(id) => select(id)}
                                />
                            </div>
                        </main>
                    </>
                )}
            </div>

            <StatusBar status={status} retrievedAt={snapshot?.retrievedAt ?? lastSuccessfulAt} enrichmentStatus={enrichmentStatus} />
        </div>
    );
}

function MainPane({
    status,
    graph,
    diagnostics,
    rawXml,
    activeTab,
    onSectionChange,
    onNavigate,
}: {
    status: LoadStatus;
    graph: MetadataGraph | undefined;
    diagnostics: Diagnostic[];
    rawXml: string;
    activeTab: OpenObjectTab | null;
    onSectionChange: (section: string) => void;
    onNavigate: (id: string) => void;
}): JSX.Element {
    if (status === "no-connection") return <ConnectionGuidance />;

    if (status === "error") {
        return (
            <div className="detail detail--empty">
                <EmptyState title="Metadata could not be retrieved" tone="error">
                    {diagnostics.length === 0 ? (
                        <p>No further detail is available.</p>
                    ) : (
                        <ul className="diagnostic-list">
                            {diagnostics.map((diagnostic, index) => (
                                <li key={`${diagnostic.code}-${index}`} className={`diagnostic diagnostic--${diagnostic.severity}`}>
                                    <span className="diagnostic__severity">{diagnostic.severity}</span>
                                    <span className="diagnostic__code">{diagnostic.code}</span>
                                    <span className="diagnostic__message">{diagnostic.message}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </EmptyState>
            </div>
        );
    }

    if (!graph) {
        return (
            <div className="detail detail--empty" role="status" aria-live="polite">
                <EmptyState title="Loading metadata">
                    <p>Retrieving and parsing the OData metadata document…</p>
                </EmptyState>
            </div>
        );
    }

    if (!activeTab) {
        return (
            <div className="detail detail--empty">
                <EmptyState title="Select an object">
                    <p>Choose an object from the explorer or search to open it in a tab.</p>
                </EmptyState>
            </div>
        );
    }

    return (
        <div className="detail-host" id={tabPanelId(activeTab.id)} role="tabpanel" aria-labelledby={tabButtonId(activeTab.id)}>
            <DetailPanel
                objectId={activeTab.id}
                focusField={activeTab.field}
                section={activeTab.section}
                onSectionChange={onSectionChange}
                graph={graph}
                rawXml={rawXml}
                onNavigate={onNavigate}
            />
        </div>
    );
}
