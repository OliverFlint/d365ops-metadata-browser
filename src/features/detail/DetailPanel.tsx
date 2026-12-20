import type { MetadataGraph } from "@/metadata/model";
import { findById } from "@/metadata/model";
import { EmptyState } from "@/components/EmptyState";
import { useSelection } from "@/features/explorer/selectionContext";
import { EntityDetail } from "@/features/entities/EntityDetail";
import { ComplexTypeDetail } from "@/features/types/ComplexTypeDetail";
import { EnumTypeDetail } from "@/features/types/EnumTypeDetail";
import { OperationDetail } from "@/features/operations/OperationDetail";

/** Dispatches the selected object to the correct detail view (design section 4.2). */
export function DetailPanel({ graph, rawXml }: { graph: MetadataGraph; rawXml: string }): JSX.Element {
    const { selection, select } = useSelection();
    const object = selection.id ? findById(graph, selection.id) : undefined;

    if (!object) {
        return (
            <div className="detail detail--empty">
                <EmptyState title="Select an object">
                    <p>Choose an object from the explorer or search to inspect its integration contract.</p>
                </EmptyState>
            </div>
        );
    }

    const onNavigate = (id: string): void => select(id);

    switch (object.kind) {
        case "entitySet":
        case "entityType":
            return (
                <EntityDetail
                    key={object.id}
                    object={object}
                    graph={graph}
                    rawXml={rawXml}
                    focusField={selection.field}
                    onNavigate={onNavigate}
                />
            );
        case "enumType":
            return <EnumTypeDetail key={object.id} object={object} rawXml={rawXml} />;
        case "complexType":
            return <ComplexTypeDetail key={object.id} object={object} graph={graph} rawXml={rawXml} onNavigate={onNavigate} />;
        case "action":
        case "function":
            return <OperationDetail key={object.id} object={object} graph={graph} rawXml={rawXml} onNavigate={onNavigate} />;
    }
}
