import { useEffect } from "react";
import { useMetadataStore } from "@/state/store";

/**
 * Application shell (design section 4).
 *
 * Ownership: "Explorer UI" workstream. This skeleton wires the store and shows connection
 * and object counts so the tool runs end-to-end; replace with the explorer, detail views,
 * search, raw metadata and diagnostics.
 */
export function App(): JSX.Element {
    const status = useMetadataStore((state) => state.status);
    const connection = useMetadataStore((state) => state.connection);
    const snapshot = useMetadataStore((state) => state.snapshot);
    const diagnostics = useMetadataStore((state) => state.diagnostics);
    const refresh = useMetadataStore((state) => state.refresh);
    const initialise = useMetadataStore((state) => state.initialise);
    const dispose = useMetadataStore((state) => state.dispose);

    useEffect(() => {
        void initialise();
        return () => dispose();
    }, [initialise, dispose]);

    const graph = snapshot?.graph;

    return (
        <main className="app">
            <header className="app__bar">
                <div>
                    <p className="app__eyebrow">Operations Metadata Browser</p>
                    <h1 className="app__title">Dynamics 365 Finance &amp; Operations</h1>
                </div>
                <div className="app__bar-actions">
                    <span className={`app__status app__status--${status}`} role="status" aria-live="polite">
                        {status}
                    </span>
                    <button type="button" onClick={() => void refresh()} disabled={status === "loading"}>
                        Refresh
                    </button>
                </div>
            </header>

            <section className="app__connection">
                {connection ? (
                    <p>
                        Environment: <strong>{connection.name ?? connection.environmentUrl}</strong> <span className="app__muted">{connection.environmentUrl}</span>
                    </p>
                ) : (
                    <p className="app__muted">Select an Operations (Finance &amp; Operations) connection to load metadata.</p>
                )}
            </section>

            <section className="app__counts" aria-label="Metadata object counts">
                <Count label="Entity sets" value={graph?.entitySets.length ?? 0} />
                <Count label="Entity types" value={graph?.entityTypes.length ?? 0} />
                <Count label="Complex types" value={graph?.complexTypes.length ?? 0} />
                <Count label="Enum types" value={graph?.enumTypes.length ?? 0} />
                <Count label="Operations" value={graph?.operations.length ?? 0} />
            </section>

            {diagnostics.length > 0 && (
                <section className="app__diagnostics" aria-label="Diagnostics">
                    <h2>Diagnostics</h2>
                    <ul>
                        {diagnostics.map((diagnostic, index) => (
                            <li key={`${diagnostic.code}-${index}`}>
                                <strong>{diagnostic.severity}</strong> {diagnostic.code}: {diagnostic.message}
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </main>
    );
}

function Count({ label, value }: { label: string; value: number }): JSX.Element {
    return (
        <div className="count">
            <span className="count__value">{value.toLocaleString()}</span>
            <span className="count__label">{label}</span>
        </div>
    );
}
