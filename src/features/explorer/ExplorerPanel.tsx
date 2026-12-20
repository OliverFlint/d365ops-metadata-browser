import type { MetadataGraph } from "@/metadata/model";
import { EmptyState } from "@/components/EmptyState";
import { ExplorerTree } from "./ExplorerTree";

export function hasExplorerObjects(graph: MetadataGraph): boolean {
    return (
        graph.entitySets.length > 0 ||
        graph.entityTypes.length > 0 ||
        graph.complexTypes.length > 0 ||
        graph.enumTypes.length > 0 ||
        graph.operations.length > 0
    );
}

export function ExplorerPanel({ graph }: { graph: MetadataGraph }): JSX.Element {
    return (
        <aside className="explorer" aria-label="Explorer">
            <h2 className="panel-heading">Explorer</h2>
            {hasExplorerObjects(graph) ? (
                <ExplorerTree graph={graph} />
            ) : (
                <EmptyState title="No metadata objects">
                    <p>The connected environment returned no browsable objects.</p>
                </EmptyState>
            )}
        </aside>
    );
}
