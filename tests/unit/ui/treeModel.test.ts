import { describe, expect, it } from "vitest";
import { buildExplorerRows } from "@/features/explorer/treeModel";
import { sampleGraph } from "../../fixtures/sampleGraph";

describe("explorer tree model", () => {
    it("groups objects by kind in a stable order", () => {
        const rows = buildExplorerRows(sampleGraph(), new Set());
        const groups = rows.filter((row) => row.rowType === "group");
        expect(groups.map((group) => group.groupKind)).toEqual([
            "entitySet",
            "entityType",
            "enumType",
            "complexType",
            "action",
            "function",
        ]);
        expect(groups.map((group) => group.label)).toEqual([
            "Data entities",
            "Entity types",
            "Enum types",
            "Complex types",
            "Actions",
            "Functions",
        ]);
    });

    it("sorts items by name within each group", () => {
        const rows = buildExplorerRows(sampleGraph(), new Set());
        const entitySetNames = rows
            .filter((row) => row.rowType === "item" && row.metadataKind === "entitySet")
            .map((row) => (row.rowType === "item" ? row.name : ""));
        expect(entitySetNames).toEqual(["CustomerGroups", "CustomersV3", "SystemNotifications"]);
    });

    it("hides the items of a collapsed group but keeps its header", () => {
        const rows = buildExplorerRows(sampleGraph(), new Set(["enumType"]));
        expect(rows.some((row) => row.rowType === "item" && row.metadataKind === "enumType")).toBe(false);
        const enumGroup = rows.find((row) => row.rowType === "group" && row.groupKind === "enumType");
        expect(enumGroup && enumGroup.rowType === "group" ? enumGroup.expanded : null).toBe(false);
    });

    it("omits groups that contain no objects", () => {
        const graph = sampleGraph();
        graph.complexTypes = [];
        const rows = buildExplorerRows(graph, new Set());
        expect(rows.some((row) => row.rowType === "group" && row.groupKind === "complexType")).toBe(false);
    });
});
