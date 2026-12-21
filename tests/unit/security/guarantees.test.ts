import { describe, expect, it, vi } from "vitest";
import { PptbOperationsTransport } from "@/infrastructure/pptb";
import { parseCsdl } from "@/metadata/csdl/parseCsdl";
import { exportMetadata } from "@/metadata/export/exporters";
import type { MetadataGraph } from "@/metadata/model";

/**
 * Security guarantees (design section 12.1). These are the invariants the tool must never break,
 * asserted directly rather than assumed.
 */

describe("read-only guarantees", () => {
    it("only ever issues GET requests and exposes no mutating operations", async () => {
        const calls: string[] = [];
        const api = {
            request: vi.fn(async (method: string, path: string) => {
                calls.push(`${method} ${path}`);
                return { status: 200, headers: {}, body: "<edmx:Edmx/>" };
            }),
            queryData: vi.fn(),
            create: vi.fn(() => {
                throw new Error("create must never be called");
            }),
            update: vi.fn(() => {
                throw new Error("update must never be called");
            }),
            delete: vi.fn(() => {
                throw new Error("delete must never be called");
            }),
            getServiceDocument: vi.fn(),
            getMetadata: vi.fn(),
        };
        (globalThis as unknown as { financeOperationsAPI: unknown }).financeOperationsAPI = api;

        const transport = new PptbOperationsTransport();
        await transport.get("$metadata", { accept: "application/xml" });
        await transport.get("Metadata/DataEntities", { accept: "application/json" });

        expect(calls).toEqual(["GET $metadata", "GET Metadata/DataEntities"]);
        expect(api.create).not.toHaveBeenCalled();
        expect(api.update).not.toHaveBeenCalled();
        expect(api.delete).not.toHaveBeenCalled();

        // The adapter surface itself offers nothing that could mutate data or execute operations.
        expect("create" in transport).toBe(false);
        expect("update" in transport).toBe(false);
        expect("delete" in transport).toBe(false);
        expect("execute" in transport).toBe(false);
    });
});

describe("untrusted XML", () => {
    it("rejects documents that declare a DTD or entity instead of expanding them", () => {
        const evil =
            '<?xml version="1.0"?>' +
            '<!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">]>' +
            '<edmx:Edmx Version="4.0"><edmx:DataServices><Schema Namespace="X" /></edmx:DataServices></edmx:Edmx>';

        const { graph, diagnostics } = parseCsdl(evil);

        expect(diagnostics.some((diagnostic) => diagnostic.code === "csdl-doctype-rejected")).toBe(true);
        expect(diagnostics.some((diagnostic) => diagnostic.severity === "error")).toBe(true);
        expect(graph.entityTypes).toHaveLength(0);
        expect(graph.entitySets).toHaveLength(0);
    });
});

describe("export safety", () => {
    function graphWithField(name: string): MetadataGraph {
        return {
            version: "1.0.0",
            aliases: {},
            namespaces: ["NS"],
            entitySets: [],
            entityTypes: [
                {
                    id: "entityType:NS.T",
                    kind: "entityType",
                    name: "T",
                    qualifiedName: "NS.T",
                    declaredKeys: [],
                    effectiveKeys: [],
                    properties: [{ name, type: { qualifiedName: "Edm.String", isCollection: false }, annotations: [], provenance: [] }],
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
    }

    it("neutralises spreadsheet formulas, including after leading whitespace", () => {
        const result = exportMetadata({ format: "csv", scope: { kind: "entityType", id: "entityType:NS.T" }, graph: graphWithField(" \t=cmd|'/c calc'!A1") });
        expect(result.content).toContain("' \t=cmd");
    });

    it("omits the environment identifier unless the user explicitly opts in", () => {
        const base = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph: graphWithField("Field"), generatedAt: "t", environmentUrl: "https://secret.example" });
        expect(base.content).not.toContain("secret.example");

        const optedIn = exportMetadata({ format: "json", scope: { kind: "catalogue" }, graph: graphWithField("Field"), generatedAt: "t", environmentUrl: "https://env.example", includeEnvironment: true });
        expect(optedIn.content).toContain("env.example");
    });
});
