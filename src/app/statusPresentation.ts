import type { LoadStatus } from "@/state/store";
import type { EnrichmentStatus } from "@/metadata/enrichment/types";

export type StatusTone = "ok" | "warn" | "error" | "neutral" | "busy";

export interface StatusPresentation {
    /** Human-readable label. */
    label: string;
    tone: StatusTone;
    /** Non-colour glyph so the state is legible without relying on colour. */
    symbol: string;
    /** Longer explanation for tooltips / assistive text. */
    description: string;
}

const PRESENTATIONS: Record<LoadStatus, StatusPresentation> = {
    idle: { label: "Idle", tone: "neutral", symbol: "○", description: "No metadata has been requested yet." },
    loading: { label: "Loading", tone: "busy", symbol: "◐", description: "Retrieving and parsing metadata." },
    ready: { label: "Ready", tone: "ok", symbol: "●", description: "Metadata loaded from the connected environment." },
    stale: { label: "Stale", tone: "warn", symbol: "▲", description: "Refresh failed; showing the last successful snapshot." },
    error: { label: "Error", tone: "error", symbol: "✕", description: "Metadata could not be retrieved." },
    "no-connection": { label: "No connection", tone: "error", symbol: "⊘", description: "Select an Operations connection to begin." },
};

export function presentStatus(status: LoadStatus): StatusPresentation {
    return PRESENTATIONS[status];
}

/**
 * Enrichment status is presented from the store's `enrichmentStatus`, not inferred from
 * diagnostics, so the label always matches the data (design section 4.1).
 */
const ENRICHMENT_PRESENTATIONS: Record<EnrichmentStatus, StatusPresentation> = {
    idle: {
        label: "Not attempted",
        tone: "neutral",
        symbol: "◻",
        description:
            "Optional enrichment is off or has not run. The Operations provider only permits /data-relative paths, so the separate REST metadata service is usually unreachable.",
    },
    loading: { label: "Loading", tone: "busy", symbol: "◐", description: "Reading optional REST metadata." },
    complete: {
        label: "Applied",
        tone: "ok",
        symbol: "●",
        description: "Optional REST metadata was merged into the model; authoritative OData facts were not overwritten.",
    },
    partial: {
        label: "Partial",
        tone: "warn",
        symbol: "▲",
        description: "Optional enrichment was partial (some REST metadata could not be read). Core OData browsing is unaffected.",
    },
    unavailable: {
        label: "Unavailable",
        tone: "warn",
        symbol: "▲",
        description: "REST metadata enrichment is not available through the Operations provider. Core OData browsing is unaffected.",
    },
};

export function presentEnrichment(status: EnrichmentStatus): StatusPresentation {
    return ENRICHMENT_PRESENTATIONS[status];
}
