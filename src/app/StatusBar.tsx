import type { LoadStatus } from "@/state/store";
import type { EnrichmentStatus } from "@/metadata/enrichment/types";
import { formatTimestamp } from "@/features/detail/format";
import { presentEnrichment, presentStatus } from "./statusPresentation";

/** Status bar (design section 4.1): retrieval time, OData status and enrichment status. */
export function StatusBar({
    status,
    retrievedAt,
    enrichmentStatus,
}: {
    status: LoadStatus;
    retrievedAt: string | null;
    enrichmentStatus: EnrichmentStatus;
}): JSX.Element {
    const odata = presentStatus(status);
    const enrichment = presentEnrichment(enrichmentStatus);

    return (
        <footer className="status-bar" aria-label="Status bar">
            <span className="status-bar__item">Metadata retrieved: {retrievedAt ? formatTimestamp(retrievedAt) : "Never"}</span>
            <span className="status-bar__sep" aria-hidden="true">
                ·
            </span>
            <span className={`status-bar__item status-bar__item--${odata.tone}`} title={odata.description}>
                <span aria-hidden="true">{odata.symbol}</span> OData: {odata.label}
            </span>
            <span className="status-bar__sep" aria-hidden="true">
                ·
            </span>
            <span className={`status-bar__item status-bar__item--${enrichment.tone}`} title={enrichment.description}>
                <span aria-hidden="true">{enrichment.symbol}</span> Enrichment: {enrichment.label}
            </span>
        </footer>
    );
}
