import { describe, expect, it } from "vitest";
import { exportMetadata } from "@/metadata/export/exporters";
import type { MetadataGraph } from "@/metadata/model";

const graph: MetadataGraph = {
    version: "1.0.0",
    aliases: {},
    namespaces: ["NS"],
    entitySets: [
        {
            id: "entitySet:Default.CustomersV3",
            kind: "entitySet",
            name: "CustomersV3",
            qualifiedName: "Default.CustomersV3",
            containerName: "Default",
            entityType: "NS.CustomerV3",
            relativeEndpoint: "CustomersV3",
            navigationBindings: [],
            annotations: [],
            provenance: ["odata-csdl"],
        },
    ],
    entityTypes: [
        {
            id: "entityType:NS.CustomerV3",
            kind: "entityType",
            name: "CustomerV3",
            qualifiedName: "NS.CustomerV3",
            declaredKeys: ["dataAreaId", "CustomerAccount"],
            effectiveKeys: ["dataAreaId", "CustomerAccount"],
            properties: [
                { name: "dataAreaId", type: { qualifiedName: "Edm.String", isCollection: false }, nullable: false, annotations: [], provenance: [] },
                { name: "=Danger", type: { qualifiedName: "Edm.String", isCollection: false }, annotations: [], provenance: [] },
                { name: "Weird|Name", type: { qualifiedName: "Edm.String", isCollection: false }, annotations: [], provenance: [] },
            ],
            navigationProperties: [],
            annotations: [],
            provenance: ["odata-csdl"],
        },
    ],
    complexTypes: [],
    enumTypes: [],
    operations: [],
    diagnostics: [],
};

describe("export service", () => {
    it("emits deterministic JSON with scope and model version", () => {
        const result = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph, generatedAt: "2026-12-20T00:00:00.000Z" });
        expect(result.mimeType).toBe("application/json");
        const parsed = JSON.parse(result.content);
        expect(parsed.modelVersion).toBe("1.0.0");
        expect(parsed.generatedAt).toBe("2026-12-20T00:00:00.000Z");
        expect(parsed.objects).toHaveLength(2);
    });

    it("escapes CSV cells that could be interpreted as formulas", () => {
        const result = exportMetadata({ format: "csv", scope: { kind: "catalogue" }, graph });
        expect(result.content).toContain("'=Danger");
    });

    it("escapes Markdown table delimiters", () => {
        const result = exportMetadata({ format: "markdown", scope: { kind: "entityType", id: "entityType:NS.CustomerV3" }, graph });
        expect(result.content).toContain("Weird\\|Name");
        expect(result.filename.endsWith(".md")).toBe(true);
    });
});
