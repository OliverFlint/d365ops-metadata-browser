import { useEffect, useState } from "react";
import { useMetadataStore } from "@/state/store";
import type { LoadStatus } from "@/state/store";
import type { Diagnostic, MetadataGraph } from "@/metadata/model";
import { StatusIndicator } from "@/components/StatusIndicator";
import { EmptyState } from "@/components/EmptyState";
import { GlobalSearch } from "@/features/search/GlobalSearch";
import { ExplorerPanel } from "@/features/explorer/ExplorerPanel";
import { DetailPanel } from "@/features/detail/DetailPanel";
import { DiagnosticsPanel } from "@/features/diagnostics/DiagnosticsPanel";
import { ExportMenu } from "@/features/export/ExportMenu";
import { SelectionProvider, useSelection } from "@/features/explorer/selectionContext";
import { ConnectionGuidance } from "./ConnectionGuidance";
import { StatusBar } from "./StatusBar";
import { MetadataStoreProvider, useMetadataStoreSelector, type MetadataStore } from "./storeContext";
import { presentStatus } from "./statusPresentation";
import { useHostTheme } from "./theme";

/**
 * Application shell (design section 4). Composes the explorer, detail views, global search,
 * status bar and diagnostics. The store is injected via context so tests can supply a store
 * built over a mock transport.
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
    const refresh = useMetadataStoreSelector((state) => state.refresh);
    const initialise = useMetadataStoreSelector((state) => state.initialise);
    const dispose = useMetadataStoreSelector((state) => state.dispose);

    const { selection } = useSelection();
    const [view, setView] = useState<"browse" | "diagnostics">("browse");

    useEffect(() => {
        void initialise();
        return () => dispose();
    }, [initialise, dispose]);

    const graph = snapshot?.graph;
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
                        aria-pressed={view === "diagnostics"}
                        onClick={() => setView((current) => (current === "diagnostics" ? "browse" : "diagnostics"))}
                    >
                        Diagnostics
                    </button>
                    {graph ? <ExportMenu graph={graph} environmentUrl={connection?.environmentUrl ?? ""} selectedId={selection.id} /> : null}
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
                    <DiagnosticsPanel graph={graph} diagnostics={diagnostics} lastSuccessfulAt={lastSuccessfulAt} status={status} />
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
                        <main className="app__detail">{renderMain(status, graph, diagnostics, snapshot?.rawXml ?? "")}</main>
                    </>
                )}
            </div>

            <StatusBar status={status} retrievedAt={snapshot?.retrievedAt ?? lastSuccessfulAt} diagnostics={diagnostics} />
        </div>
    );
}

function renderMain(status: LoadStatus, graph: MetadataGraph | undefined, diagnostics: Diagnostic[], rawXml: string): JSX.Element {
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

    return <DetailPanel graph={graph} rawXml={rawXml} />;
}
