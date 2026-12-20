import { describe, expect, it } from "vitest";
import { entitySetId, findById, nodeId, splitQualifiedName } from "@/metadata/model";
import type { MetadataGraph } from "@/metadata/model";

describe("model identifiers", () => {
    it("qualifies entity sets by container", () => {
        expect(entitySetId("Default", "CustomersV3")).toBe("entitySet:Default.CustomersV3");
    });

    it("distinguishes operation overloads", () => {
        expect(nodeId("action", "NS.GetInstalledModules", "(Collection(NS.SystemNotification))")).toBe("action:NS.GetInstalledModules(Collection(NS.SystemNotification))");
    });

    it("splits qualified names", () => {
        expect(splitQualifiedName("Microsoft.Dynamics.DataEntities.CustomerV3")).toEqual({
            namespace: "Microsoft.Dynamics.DataEntities",
            name: "CustomerV3",
        });
        expect(splitQualifiedName("Edm.String")).toEqual({ namespace: "Edm", name: "String" });
    });

    it("finds objects by id across kinds", () => {
        const graph = {
            version: "1.0.0",
            aliases: {},
            namespaces: [],
            entitySets: [],
            entityTypes: [{ id: "entityType:NS.T", kind: "entityType", name: "T", qualifiedName: "NS.T", annotations: [], provenance: ["odata-csdl"], declaredKeys: [], effectiveKeys: [], properties: [], navigationProperties: [] }],
            complexTypes: [],
            enumTypes: [],
            operations: [],
            diagnostics: [],
        } satisfies MetadataGraph;
        expect(findById(graph, "entityType:NS.T")?.name).toBe("T");
        expect(findById(graph, "entityType:missing")).toBeUndefined();
    });
});
