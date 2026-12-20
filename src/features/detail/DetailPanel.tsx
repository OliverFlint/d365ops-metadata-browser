import type { MetadataGraph } from "@/metadata/model";
import { findById } from "@/metadata/model";
import { EmptyState } from "@/components/EmptyState";
import { EntityDetail } from "@/features/entities/EntityDetail";
import { ComplexTypeDetail } from "@/features/types/ComplexTypeDetail";
import { EnumTypeDetail } from "@/features/types/EnumTypeDetail";
import { OperationDetail } from "@/features/operations/OperationDetail";

/**
 * Dispatches one open tab's object to the correct detail view (design section 4.2). The panel is
 * driven entirely by props so the shell can render whichever tab is active and restore that tab's
 * inner view (`section`) when it is revisited.
 */
export function DetailPanel({
    objectId,
    focusField,
    section,
    onSectionChange,
    graph,
    rawXml,
    onNavigate,
}: {
    objectId: string;
    focusField: string | null;
    section: string | null;
    onSectionChange: (section: string) => void;
    graph: MetadataGraph;
    rawXml: string;
    onNavigate: (id: string) => void;
}): JSX.Element {
    const object = findById(graph, objectId);

    if (!object) {
        return (
            <div className="detail detail--empty">
                <EmptyState title="Object not found">
                    <p>This object is not present in the current metadata snapshot.</p>
                </EmptyState>
            </div>
        );
    }

    switch (object.kind) {
        case "entitySet":
        case "entityType":
            return (
                <EntityDetail
                    key={object.id}
                    object={object}
                    graph={graph}
                    rawXml={rawXml}
                    focusField={focusField}
                    section={section}
                    onSectionChange={onSectionChange}
                    onNavigate={onNavigate}
                />
            );
        case "enumType":
            return <EnumTypeDetail key={object.id} object={object} rawXml={rawXml} section={section} onSectionChange={onSectionChange} />;
        case "complexType":
            return (
                <ComplexTypeDetail
                    key={object.id}
                    object={object}
                    graph={graph}
                    rawXml={rawXml}
                    section={section}
                    onSectionChange={onSectionChange}
                    onNavigate={onNavigate}
                />
            );
        case "action":
        case "function":
            return (
                <OperationDetail
                    key={object.id}
                    object={object}
                    graph={graph}
                    rawXml={rawXml}
                    section={section}
                    onSectionChange={onSectionChange}
                    onNavigate={onNavigate}
                />
            );
    }
}
