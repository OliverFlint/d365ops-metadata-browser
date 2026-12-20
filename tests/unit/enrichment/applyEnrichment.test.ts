import { describe, expect, it } from "vitest";
import { applyRestMetadata } from "@/metadata/enrichment/applyEnrichment";
import type { RestMetadataResult } from "@/metadata/enrichment/types";
import type { EntitySetMetadata, MetadataGraph } from "@/metadata/model";

function entitySet(name: string, overrides: Partial<EntitySetMetadata> = {}): EntitySetMetadata {
    return {
        id: `entitySet:Default.${name}`,
        kind: "entitySet",
        name,
        qualifiedName: `Default.${name}`,
        containerName: "Default",
        entityType: `NS.${name}`,
        relativeEndpoint: name,
        navigationBindings: [],
        annotations: [],
        provenance: ["odata-csdl"],
        ...overrides,
    };
}

function graph(entitySets: EntitySetMetadata[]): MetadataGraph {
    return {
        version: "1.0.0",
        aliases: {},
        namespaces: ["NS"],
        entitySets,
        entityTypes: [],
        complexTypes: [],
        enumTypes: [],
        operations: [],
        diagnostics: [],
    };
}

function rest(entities: RestMetadataResult["entities"]): RestMetadataResult {
    return { status: "complete", entities, pages: 1, diagnostics: [] };
}

describe("applyRestMetadata", () => {
    it("enriches only verified entity-set identifiers and records provenance", () => {
        const source = graph([entitySet("CustomersV3"), entitySet("Orders")]);
        const result = applyRestMetadata(
            source,
            rest([
                { entitySetName: "CustomersV3", internalName: "CustCustomerV3Entity", labelId: "@SYS12345" },
                { entitySetName: "NotInOData", internalName: "ShouldNotAppear" },
            ]),
        );

        expect(result.matched).toBe(1);
        const customers = result.graph.entitySets.find((set) => set.name === "CustomersV3");
        expect(customers?.internalName).toBe("CustCustomerV3Entity");
        expect(customers?.provenance).toContain("rest-metadata");
        expect(customers?.annotations.some((annotation) => annotation.term === "RestMetadata.LabelId" && annotation.value === "@SYS12345")).toBe(true);
        expect(result.graph.entitySets.find((set) => set.name === "Orders")?.internalName).toBeUndefined();
    });

    it("never overwrites an authoritative internal name", () => {
        const source = graph([entitySet("CustomersV3", { internalName: "AuthoritativeName" })]);
        const result = applyRestMetadata(source, rest([{ entitySetName: "CustomersV3", internalName: "RestName" }]));
        expect(result.graph.entitySets[0].internalName).toBe("AuthoritativeName");
    });

    it("does not mutate the input graph", () => {
        const source = graph([entitySet("CustomersV3")]);
        applyRestMetadata(source, rest([{ entitySetName: "CustomersV3", internalName: "CustCustomerV3Entity" }]));
        expect(source.entitySets[0].internalName).toBeUndefined();
        expect(source.entitySets[0].provenance).toEqual(["odata-csdl"]);
    });

    it("returns the same graph when nothing matched", () => {
        const source = graph([entitySet("CustomersV3")]);
        const result = applyRestMetadata(source, rest([{ entitySetName: "Other" }]));
        expect(result.matched).toBe(0);
        expect(result.graph).toBe(source);
    });
});
