import type { FnoAnnotationSummaryEntry } from "@/metadata/model";

/**
 * Compact cell summarising a field's recognised F&O annotations. The caller supplies the
 * pre-computed entries (see `PropertyTable`) so nothing is rescanned per render. Shows the first
 * few as chips and a "+N" remainder; the full list is available on hover.
 */
export function FnoAnnotationSummary({ entries }: { entries: FnoAnnotationSummaryEntry[] }): JSX.Element {
    if (entries.length === 0) {
        return <span className="muted">—</span>;
    }

    const title = entries.map((entry) => `${entry.label}: ${entry.value}`).join("; ");
    const visible = entries.slice(0, 2);
    const remaining = entries.length - visible.length;

    return (
        <span className="fno-summary" title={title}>
            {visible.map((entry) => (
                <span key={entry.term} className="fno-chip" title={entry.description}>
                    {entry.label}: {entry.value}
                </span>
            ))}
            {remaining > 0 ? <span className="fno-chip fno-chip--more">+{remaining}</span> : null}
        </span>
    );
}
