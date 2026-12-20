import { describe, expect, it } from "vitest";
import { exportMetadata } from "@/metadata/export/exporters";
import { FNO_ANNOTATION_NAMESPACE } from "@/metadata/model";
import type { Annotation, MetadataGraph } from "@/metadata/model";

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
            navigationBindings: [{ path: "CustomerGroup", target: "CustomerGroups" }],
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
                { name: "Bell\u0007Name", type: { qualifiedName: "Edm.String", isCollection: false }, annotations: [], provenance: [] },
            ],
            navigationProperties: [
                {
                    name: "CustomerGroup",
                    target: { qualifiedName: "NS.CustomerGroup", isCollection: false },
                    referentialConstraints: [],
                    partner: "Customers",
                    annotations: [],
                    provenance: [],
                },
            ],
            annotations: [],
            provenance: ["odata-csdl"],
        },
    ],
    complexTypes: [
        {
            id: "complexType:NS.LogisticsAddress",
            kind: "complexType",
            name: "LogisticsAddress",
            qualifiedName: "NS.LogisticsAddress",
            properties: [{ name: "CountryRegionId", type: { qualifiedName: "Edm.String", isCollection: false }, annotations: [], provenance: [] }],
            navigationProperties: [],
            annotations: [],
            provenance: ["odata-csdl"],
        },
    ],
    enumTypes: [
        {
            id: "enumType:NS.NoYes",
            kind: "enumType",
            name: "NoYes",
            qualifiedName: "NS.NoYes",
            isFlags: false,
            members: [
                { name: "No", value: 0, annotations: [] },
                { name: "Yes", value: 1, annotations: [] },
            ],
            annotations: [],
            provenance: ["odata-csdl"],
        },
    ],
    operations: [
        {
            id: "action:NS.GetInstalledModules(Collection(NS.SystemNotification))",
            kind: "action",
            name: "GetInstalledModules",
            qualifiedName: "NS.GetInstalledModules",
            isBound: true,
            bindingType: { qualifiedName: "NS.SystemNotification", isCollection: true },
            parameters: [{ name: "SystemNotification", type: { qualifiedName: "NS.SystemNotification", isCollection: true } }],
            returnType: { qualifiedName: "Edm.String", isCollection: true },
            overloadKey: "(Collection(NS.SystemNotification))",
            annotations: [],
            provenance: ["odata-csdl"],
        },
    ],
    diagnostics: [],
};

describe("export service", () => {
    it("emits deterministic JSON with scope and model version", () => {
        const result = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph, generatedAt: "2026-12-20T00:00:00.000Z" });
        expect(result.mimeType).toBe("application/json");
        const parsed = JSON.parse(result.content);
        expect(parsed.modelVersion).toBe("1.0.0");
        expect(parsed.generatedAt).toBe("2026-12-20T00:00:00.000Z");
        expect(parsed.objects).toHaveLength(5);
        expect(parsed.exportVersion).toBeTruthy();
        expect(parsed.provenance.sources).toEqual(["odata-csdl"]);
    });

    it("omits the environment identifier unless explicitly selected", () => {
        const withoutEnvironment = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph, generatedAt: "t", environmentUrl: "https://secret.example" });
        expect(JSON.parse(withoutEnvironment.content).environmentUrl).toBeUndefined();
        expect(withoutEnvironment.content).not.toContain("secret.example");

        const withEnvironment = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph, generatedAt: "t", environmentUrl: "https://env.example", includeEnvironment: true });
        expect(JSON.parse(withEnvironment.content).environmentUrl).toBe("https://env.example");
    });

    it("is deterministic apart from the supplied timestamp", () => {
        const first = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph, generatedAt: "2026-12-20T00:00:00.000Z" });
        const second = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph, generatedAt: "2026-12-20T00:00:00.000Z" });
        expect(first.content).toBe(second.content);
    });

    it("escapes CSV cells that could be interpreted as formulas", () => {
        const result = exportMetadata({ format: "csv", scope: { kind: "catalogue" }, graph });
        expect(result.content).toContain("'=Danger");
        expect(result.content).toContain("\r\n");
    });

    it("escapes CSV delimiter and quote characters", () => {
        const commaGraph: MetadataGraph = {
            ...graph,
            entityTypes: [
                {
                    ...graph.entityTypes[0],
                    properties: [{ name: 'A,"B"', type: { qualifiedName: "Edm.String", isCollection: false }, annotations: [], provenance: [] }],
                },
            ],
        };
        const result = exportMetadata({ format: "csv", scope: { kind: "catalogue" }, graph: commaGraph });
        expect(result.content).toContain('"A,""B"""');
    });

    it("covers enum members and operation parameters in CSV", () => {
        const result = exportMetadata({ format: "csv", scope: { kind: "catalogue" }, graph });
        expect(result.content).toContain("enumMember");
        expect(result.content).toContain("parameter");
        expect(result.content).toContain("navigation");
    });

    it("escapes Markdown table delimiters and strips control characters", () => {
        const result = exportMetadata({ format: "markdown", scope: { kind: "entityType", id: "entityType:NS.CustomerV3" }, graph });
        expect(result.content).toContain("Weird\\|Name");
        expect(result.content).toContain("BellName");
        expect(result.content).not.toContain("\u0007");
        expect(result.filename.endsWith(".md")).toBe(true);
    });

    it("supports a single-object scope across kinds", () => {
        const enumResult = exportMetadata({ format: "markdown", scope: { kind: "enumType", id: "enumType:NS.NoYes" }, graph });
        expect(enumResult.content).toContain("enumType: NS.NoYes");
        expect(enumResult.content).toContain("| No | 0 |");

        const complexResult = exportMetadata({ format: "csv", scope: { kind: "complexType", id: "complexType:NS.LogisticsAddress" }, graph });
        expect(complexResult.content).toContain("LogisticsAddress");
    });

    it("does not include credentials or record values", () => {
        const result = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph, generatedAt: "t" });
        expect(result.content).not.toMatch(/password|token|secret|authorization/i);
    });

    it("includes the detail shown in the panel tabs for an entity set scope", () => {
        const result = exportMetadata({ format: "json", scope: { kind: "entitySet", id: "entitySet:Default.CustomersV3" }, graph, generatedAt: "t" });
        const view = JSON.parse(result.content).objects[0];
        expect(view.resolvedEntityType).toBe("NS.CustomerV3");
        expect(view.fields).toHaveLength(4);
        expect(view.keys.map((key: { name: string }) => key.name)).toEqual(["dataAreaId", "CustomerAccount"]);
        expect(view.keys[0].declared).toBe("declared");
        expect(view.navigation).toHaveLength(1);
        expect(view.navigationBindings).toEqual([{ path: "CustomerGroup", target: "CustomerGroups" }]);
        expect(view.overview).toContainEqual({ label: "Relative endpoint", value: "/data/CustomersV3" });
    });

    it("surfaces recognised F&O annotations as dedicated field columns", () => {
        const fnoAnnotations: Annotation[] = [
            { term: `${FNO_ANNOTATION_NAMESPACE}.IsRequired`, value: "true", kind: "term", provenance: "odata-csdl" },
            { term: `${FNO_ANNOTATION_NAMESPACE}.IsReadOnly`, value: "false", kind: "term", provenance: "odata-csdl" },
            { term: `${FNO_ANNOTATION_NAMESPACE}.AXType`, value: `${FNO_ANNOTATION_NAMESPACE}.AXType/String`, kind: "term", provenance: "odata-csdl" },
        ];
        const fnoGraph: MetadataGraph = {
            ...graph,
            entityTypes: [
                {
                    ...graph.entityTypes[0],
                    properties: [{ name: "CustomerAccount", type: { qualifiedName: "Edm.String", isCollection: false }, nullable: false, annotations: fnoAnnotations, provenance: [] }],
                },
            ],
        };

        const json = JSON.parse(exportMetadata({ format: "json", scope: { kind: "entityType", id: "entityType:NS.CustomerV3" }, graph: fnoGraph, generatedAt: "t" }).content);
        const field = json.objects[0].fields[0];
        expect(field.fnoRequired).toBe(true);
        expect(field.fnoReadOnly).toBe(false);
        expect(field.fnoAnnotations).toContainEqual({ label: "AX type", value: "String" });

        const csv = exportMetadata({ format: "csv", scope: { kind: "entityType", id: "entityType:NS.CustomerV3" }, graph: fnoGraph });
        expect(csv.content).toContain("Required: Yes");
        expect(csv.content).toContain("requiredFno");
    });

    it("appends the raw CSDL only when explicitly requested", () => {
        const withRaw = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph, generatedAt: "t", rawXml: "<edmx:Edmx/>", includeRaw: true });
        expect(JSON.parse(withRaw.content).rawMetadata).toBe("<edmx:Edmx/>");

        const withoutRaw = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph, generatedAt: "t", rawXml: "<edmx:Edmx/>" });
        expect(JSON.parse(withoutRaw.content).rawMetadata).toBeUndefined();
        expect(withoutRaw.content).not.toContain("edmx:Edmx");

        const markdown = exportMetadata({ format: "markdown", scope: { kind: "catalogue" }, graph, rawXml: "<edmx:Edmx/>", includeRaw: true });
        expect(markdown.content).toContain("```xml");
    });

    it("renders keys, fields and F&O columns in Markdown", () => {
        const result = exportMetadata({ format: "markdown", scope: { kind: "entityType", id: "entityType:NS.CustomerV3" }, graph });
        expect(result.content).toContain("### Overview");
        expect(result.content).toContain("### Keys");
        expect(result.content).toContain("### Fields");
        expect(result.content).toContain("Required (F&O)");
        expect(result.content).toContain("### Navigation");
    });
});
