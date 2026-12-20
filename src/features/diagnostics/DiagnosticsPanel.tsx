import { useMemo } from "react";
import type { Diagnostic, MetadataGraph } from "@/metadata/model";
import type { EnrichmentStatus } from "@/metadata/enrichment/types";
import type { LoadStatus } from "@/state/store";
import { CopyButton } from "@/components/CopyButton";
import { presentEnrichment, presentStatus } from "@/app/statusPresentation";
import { formatTimestamp } from "@/features/detail/format";
import { useLoadTimings } from "./loadTiming";

/**
 * Diagnostics view (design section 4.2): active source, load durations, object counts,
 * warnings and last successful refresh. Never logs or renders full metadata by default.
 */
export function DiagnosticsPanel({
    graph,
    diagnostics,
    lastSuccessfulAt,
    status,
    enrichmentStatus,
}: {
    graph: MetadataGraph | undefined;
    diagnostics: Diagnostic[];
    lastSuccessfulAt: string | null;
    status: LoadStatus;
    enrichmentStatus: EnrichmentStatus;
}): JSX.Element {
    const timings = useLoadTimings(status);

    const warnings = useMemo(() => diagnostics.filter((diagnostic) => diagnostic.severity !== "info"), [diagnostics]);
    const optionalFailures = useMemo(() => diagnostics.filter((diagnostic) => diagnostic.source === "rest-metadata"), [diagnostics]);

    const counts = graph
        ? [
              { label: "Entity sets", value: graph.entitySets.length },
              { label: "Entity types", value: graph.entityTypes.length },
              { label: "Complex types", value: graph.complexTypes.length },
              { label: "Enum types", value: graph.enumTypes.length },
              { label: "Operations", value: graph.operations.length },
              { label: "Namespaces", value: graph.namespaces.length },
          ]
        : [];

    const report = {
        status,
        modelVersion: graph?.version ?? null,
        retrievedAt: lastSuccessfulAt,
        loadDurationMs: timings.durationMs,
        counts: Object.fromEntries(counts.map((count) => [count.label, count.value])),
        diagnostics,
    };

    return (
        <section className="diagnostics" aria-label="Diagnostics">
            <header className="diagnostics__header">
                <h2 className="panel-heading">Diagnostics</h2>
                <CopyButton value={JSON.stringify(report, null, 2)} label="Copy report" title="Copy the diagnostics report as JSON" />
            </header>

            <dl className="definition-list">
                <dt>OData status</dt>
                <dd>
                    {presentStatus(status).symbol} {presentStatus(status).label}
                </dd>
                <dt>Active source</dt>
                <dd>odata-csdl ($metadata)</dd>
                <dt>Last successful refresh</dt>
                <dd>{lastSuccessfulAt ? formatTimestamp(lastSuccessfulAt) : "None"}</dd>
                <dt>Last load duration</dt>
                <dd>{timings.durationMs === null ? "Not measured" : `${timings.durationMs.toLocaleString()} ms`}</dd>
                <dt>Enrichment</dt>
                <dd>
                    {presentEnrichment(enrichmentStatus).symbol} {presentEnrichment(enrichmentStatus).label}
                </dd>
            </dl>

            <section className="diagnostics__section">
                <h3>Object counts</h3>
                {counts.length === 0 ? (
                    <p className="muted">No snapshot loaded.</p>
                ) : (
                    <ul className="count-list">
                        {counts.map((count) => (
                            <li key={count.label}>
                                <span className="count-list__value">{count.value.toLocaleString()}</span> {count.label}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="diagnostics__section">
                <h3>Warnings ({warnings.length})</h3>
                {warnings.length === 0 ? (
                    <p className="muted">No warnings were reported for this load.</p>
                ) : (
                    <ul className="diagnostic-list">
                        {warnings.map((diagnostic, index) => (
                            <li key={`${diagnostic.code}-${index}`} className={`diagnostic diagnostic--${diagnostic.severity}`}>
                                <span className="diagnostic__severity">{diagnostic.severity}</span>
                                <span className="diagnostic__code">{diagnostic.code}</span>
                                <span className="diagnostic__message">{diagnostic.message}</span>
                                {diagnostic.source ? <span className="diagnostic__source">{diagnostic.source}</span> : null}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="diagnostics__section">
                <h3>Optional source failures ({optionalFailures.length})</h3>
                {optionalFailures.length === 0 ? (
                    <p className="muted">No optional source (REST metadata) failures were reported.</p>
                ) : (
                    <ul className="diagnostic-list">
                        {optionalFailures.map((diagnostic, index) => (
                            <li key={`${diagnostic.code}-${index}`} className={`diagnostic diagnostic--${diagnostic.severity}`}>
                                <span className="diagnostic__severity">{diagnostic.severity}</span>
                                <span className="diagnostic__code">{diagnostic.code}</span>
                                <span className="diagnostic__message">{diagnostic.message}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </section>
    );
}
