import { useMemo, useState } from "react";
import type { MetadataGraph } from "@/metadata/model";
import { allObjects } from "@/metadata/model";
import { exportMetadata, type ExportFormat, type ExportScope } from "@/metadata/export/exporters";
import { hostUtilities } from "@/infrastructure/pptb";

const FORMATS: Array<{ value: ExportFormat; label: string; extensions: string[] }> = [
    { value: "json", label: "JSON", extensions: ["json"] },
    { value: "csv", label: "CSV", extensions: ["csv"] },
    { value: "markdown", label: "Markdown", extensions: ["md"] },
];

function toScope(id: string | null): ExportScope {
    if (!id) return { kind: "catalogue" };
    if (id.startsWith("entitySet:")) return { kind: "entitySet", id };
    if (id.startsWith("entityType:")) return { kind: "entityType", id };
    if (id.startsWith("complexType:")) return { kind: "complexType", id };
    if (id.startsWith("enumType:")) return { kind: "enumType", id };
    if (id.startsWith("action:") || id.startsWith("function:")) return { kind: "operation", id };
    return { kind: "catalogue" };
}

function scopeLabel(scope: ExportScope): string {
    switch (scope.kind) {
        case "catalogue":
            return "Entire catalogue";
        case "entitySet":
            return "Selected entity set";
        case "entityType":
            return "Selected entity type";
        case "complexType":
            return "Selected complex type";
        case "enumType":
            return "Selected enum type";
        case "operation":
            return "Selected operation";
    }
}

/**
 * Export control (design section 10). The scope is the current selection or the whole
 * catalogue; the catalogue object count is previewed before export and the environment URL is
 * only included when the user explicitly opts in.
 */
export function ExportMenu({
    graph,
    environmentUrl,
    selectedId,
    rawXml,
}: {
    graph: MetadataGraph;
    environmentUrl: string;
    selectedId: string | null;
    rawXml?: string;
}): JSX.Element {
    const [format, setFormat] = useState<ExportFormat>("json");
    const [includeEnvironment, setIncludeEnvironment] = useState(false);
    const [includeRaw, setIncludeRaw] = useState(false);
    const [busy, setBusy] = useState(false);

    const scope = useMemo(() => toScope(selectedId), [selectedId]);
    const objectCount = scope.kind === "catalogue" ? allObjects(graph).length : 1;
    const empty = scope.kind === "catalogue" && objectCount === 0;
    const hasRaw = typeof rawXml === "string" && rawXml.length > 0;

    async function onExport(): Promise<void> {
        setBusy(true);
        try {
            const result = exportMetadata({
                format,
                scope,
                graph,
                environmentUrl: includeEnvironment ? environmentUrl : undefined,
                rawXml,
                includeRaw: includeRaw && hasRaw,
            });
            const filter = FORMATS.find((candidate) => candidate.value === format);
            const saved = await hostUtilities.saveFile(result.filename, result.content, filter ? [{ name: filter.label, extensions: filter.extensions }] : undefined);
            if (saved) {
                await hostUtilities.notify({ title: "Export complete", body: `Saved to ${saved}`, type: "success" });
            }
        } catch (error) {
            await hostUtilities.notify({ title: "Export failed", body: error instanceof Error ? error.message : String(error), type: "error" });
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="export-menu" role="group" aria-label="Export metadata">
            <label className="export-menu__field">
                <span>Format</span>
                <select value={format} onChange={(event) => setFormat(event.target.value as ExportFormat)}>
                    {FORMATS.map((candidate) => (
                        <option key={candidate.value} value={candidate.value}>
                            {candidate.label}
                        </option>
                    ))}
                </select>
            </label>
            <label className="export-menu__checkbox">
                <input type="checkbox" checked={includeEnvironment} onChange={(event) => setIncludeEnvironment(event.target.checked)} />
                <span>Include environment URL</span>
            </label>
            <label className="export-menu__checkbox" title={hasRaw ? "Append the raw CSDL document (can be very large)" : "Raw metadata is not available"}>
                <input
                    type="checkbox"
                    checked={includeRaw && hasRaw}
                    disabled={!hasRaw}
                    onChange={(event) => setIncludeRaw(event.target.checked)}
                />
                <span>Include raw metadata</span>
            </label>
            <button
                type="button"
                className="export-menu__button"
                disabled={busy || empty}
                onClick={() => void onExport()}
                title={empty ? "Nothing to export" : `Export ${objectCount.toLocaleString()} object(s)`}
            >
                {busy ? "Exporting…" : `Export ${scopeLabel(scope)} (${objectCount.toLocaleString()})`}
            </button>
        </div>
    );
}
