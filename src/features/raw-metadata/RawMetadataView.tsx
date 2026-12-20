import { useMemo, useState } from "react";
import { CopyButton } from "@/components/CopyButton";

/**
 * Read-only raw metadata viewer (design section 4.2). The XML is treated as untrusted text and
 * only ever rendered as text, never as markup.
 */
export function RawMetadataView({ xml, label }: { xml: string; label: string }): JSX.Element {
    const [filter, setFilter] = useState("");

    const lines = useMemo(() => xml.split(/\r?\n/), [xml]);
    const visibleLines = useMemo(() => {
        const needle = filter.trim().toLowerCase();
        if (!needle) return lines;
        return lines.filter((line) => line.toLowerCase().includes(needle));
    }, [lines, filter]);

    if (!xml) {
        return (
            <div className="raw-metadata">
                <p className="muted">The raw metadata document is not available for this snapshot.</p>
            </div>
        );
    }

    return (
        <div className="raw-metadata">
            <div className="raw-metadata__toolbar">
                <label className="raw-metadata__filter">
                    <span className="visually-hidden">Filter raw metadata lines</span>
                    <input
                        type="search"
                        placeholder="Filter lines…"
                        value={filter}
                        spellCheck={false}
                        onChange={(event) => setFilter(event.target.value)}
                    />
                </label>
                <span className="muted">
                    {visibleLines.length.toLocaleString()} of {lines.length.toLocaleString()} lines
                </span>
                <CopyButton value={xml} label="Copy XML" title={`Copy the ${label} document`} />
            </div>
            <pre className="raw-metadata__pre" aria-label={`Raw ${label} document`}>
                {visibleLines.join("\n")}
            </pre>
        </div>
    );
}
