import type { LoadStatus } from "@/state/store";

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

export function presentEnrichment(diagnostics: Array<{ source?: string }>): StatusPresentation {
    const enrichmentDiagnostics = diagnostics.filter((diagnostic) => diagnostic.source === "rest-metadata");
    if (enrichmentDiagnostics.length > 0) {
        return {
            label: "Partial",
            tone: "warn",
            symbol: "▲",
            description: "Optional REST enrichment reported warnings; core OData browsing is unaffected.",
        };
    }
    return {
        label: "Optional",
        tone: "neutral",
        symbol: "○",
        description: "REST metadata enrichment is optional and was not required for this load.",
    };
}
