import type { MetadataKind } from "@/metadata/model";

export const KIND_LABELS: Record<MetadataKind, string> = {
    entitySet: "Entity set",
    entityType: "Entity type",
    complexType: "Complex type",
    enumType: "Enum type",
    action: "Action",
    function: "Function",
};

export function KindBadge({ kind }: { kind: MetadataKind }): JSX.Element {
    return <span className={`kind-badge kind-badge--${kind}`}>{KIND_LABELS[kind]}</span>;
}
