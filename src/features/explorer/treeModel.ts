import type { MetadataGraph, MetadataKind } from "@/metadata/model";

/**
 * Pure builder for the explorer tree (design section 4.2). Flattens the metadata graph into a
 * virtualiser-friendly list of group headers and object rows, grouped by object kind. Kept
 * free of React so it can be unit-tested directly.
 */

export type ExplorerGroupKind = "entitySet" | "entityType" | "enumType" | "complexType" | "action" | "function";

export interface ExplorerItemRow {
    rowType: "item";
    /** Stable DOM id for `aria-activedescendant`. */
    id: string;
    /** Metadata object id. */
    objectId: string;
    metadataKind: MetadataKind;
    name: string;
    qualifiedName: string;
}

export interface ExplorerGroupRow {
    rowType: "group";
    id: string;
    groupKind: ExplorerGroupKind;
    label: string;
    count: number;
    expanded: boolean;
}

export type ExplorerRow = ExplorerItemRow | ExplorerGroupRow;

export const EXPLORER_GROUP_LABELS: Record<ExplorerGroupKind, string> = {
    entitySet: "Data entities",
    entityType: "Entity types",
    enumType: "Enum types",
    complexType: "Complex types",
    action: "Actions",
    function: "Functions",
};

export const EXPLORER_GROUP_ORDER: ExplorerGroupKind[] = ["entitySet", "entityType", "enumType", "complexType", "action", "function"];

function domIdForObject(objectId: string): string {
    return `explorer-row-${objectId.replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

function compareItems(a: ExplorerItemRow, b: ExplorerItemRow): number {
    const byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    return byName !== 0 ? byName : a.qualifiedName.localeCompare(b.qualifiedName, undefined, { sensitivity: "base" });
}

export function buildExplorerRows(graph: MetadataGraph, collapsed: ReadonlySet<string>): ExplorerRow[] {
    const groups: Record<ExplorerGroupKind, ExplorerItemRow[]> = {
        entitySet: [],
        entityType: [],
        enumType: [],
        complexType: [],
        action: [],
        function: [],
    };

    for (const object of graph.entitySets) {
        groups.entitySet.push(item("entitySet", object.id, object.name, object.qualifiedName));
    }
    for (const object of graph.entityTypes) {
        groups.entityType.push(item("entityType", object.id, object.name, object.qualifiedName));
    }
    for (const object of graph.complexTypes) {
        groups.complexType.push(item("complexType", object.id, object.name, object.qualifiedName));
    }
    for (const object of graph.enumTypes) {
        groups.enumType.push(item("enumType", object.id, object.name, object.qualifiedName));
    }
    for (const object of graph.operations) {
        groups[object.kind].push(item(object.kind, object.id, object.name, object.qualifiedName));
    }

    const rows: ExplorerRow[] = [];
    for (const groupKind of EXPLORER_GROUP_ORDER) {
        const items = groups[groupKind].slice().sort(compareItems);
        if (items.length === 0) continue;
        const expanded = !collapsed.has(groupKind);
        rows.push({
            rowType: "group",
            id: `explorer-group-${groupKind}`,
            groupKind,
            label: EXPLORER_GROUP_LABELS[groupKind],
            count: items.length,
            expanded,
        });
        if (expanded) rows.push(...items);
    }
    return rows;
}

function item(metadataKind: MetadataKind, objectId: string, name: string, qualifiedName: string): ExplorerItemRow {
    return {
        rowType: "item",
        id: domIdForObject(objectId),
        objectId,
        metadataKind,
        name,
        qualifiedName,
    };
}
