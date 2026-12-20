import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsdl } from "@/metadata/csdl/parseCsdl";
import { buildSearchIndex, querySearchIndex } from "@/metadata/search/searchIndex";
import type { SearchHit } from "@/metadata/search/searchIndex";

function fixture(name: string): string {
    return readFileSync(resolve(process.cwd(), "tests", "fixtures", "csdl", name), "utf8");
}

const index = buildSearchIndex(parseCsdl(fixture("multi-namespace.xml")).graph);

function scoresAreDescending(hits: SearchHit[]): boolean {
    return hits.every((hit, position) => position === 0 || hits[position - 1].score >= hit.score);
}

describe("buildSearchIndex", () => {
    it("indexes objects and their members", () => {
        const ids = index.entries.map((entry) => entry.id);
        expect(ids).toContain("entityType:Contoso.Sales.Customer");
        expect(ids).toContain("entitySet:Container.Customers");
        expect(index.entries.some((entry) => entry.field === "AccountId" && entry.kind === "entityType")).toBe(true);
        expect(index.entries.some((entry) => entry.field === "Gold" && entry.kind === "enumType")).toBe(true);
        expect(index.entries.some((entry) => entry.name === "TopCustomers" && entry.kind === "function")).toBe(true);
    });
});

describe("querySearchIndex", () => {
    it("returns nothing for an empty query", () => {
        expect(querySearchIndex(index, "   ")).toEqual([]);
    });

    it("matches case-insensitively and ranks exact above partial", () => {
        const hits = querySearchIndex(index, "CUSTOMER");
        expect(hits.length).toBeGreaterThan(0);
        expect(scoresAreDescending(hits)).toBe(true);
        const exact = hits.filter((hit) => hit.score === 100);
        expect(exact.length).toBeGreaterThan(0);
        expect(exact.some((hit) => hit.name === "Customer" && hit.matchedOn === "name")).toBe(true);
        const partial = hits.find((hit) => hit.name === "Customers");
        expect(partial?.score).toBeLessThan(100);
    });

    it("reports matchedOn for name, field and label matches", () => {
        const byName = querySearchIndex(index, "TopCustomers");
        expect(byName[0].matchedOn).toBe("name");
        expect(byName[0].kind).toBe("function");

        const byField = querySearchIndex(index, "AccountId");
        expect(byField[0].matchedOn).toBe("field");
        expect(byField[0].field).toBe("AccountId");
        expect(byField[0].name).toBe("Customer");
        expect(byField[0].id).toBe("entityType:Contoso.Sales.Customer");

        const byLabel = querySearchIndex(index, "A contact.");
        expect(byLabel[0].matchedOn).toBe("label");
        expect(byLabel[0].name).toBe("Contact");
    });

    it("groups equal-scoring hits by kind", () => {
        const hits = querySearchIndex(index, "c");
        expect(hits.length).toBeGreaterThan(1);
        expect(hits[0].kind).toBe("entitySet");
    });

    it("filters by kind", () => {
        const hits = querySearchIndex(index, "customer", { kinds: ["entitySet"] });
        expect(hits.length).toBeGreaterThan(0);
        expect(hits.every((hit) => hit.kind === "entitySet")).toBe(true);
    });

    it("respects the limit and returns no hits for an unknown query", () => {
        expect(querySearchIndex(index, "customer", { limit: 1 })).toHaveLength(1);
        expect(querySearchIndex(index, "zzzz-not-present")).toEqual([]);
    });

    it("finds enum members and navigation properties", () => {
        expect(querySearchIndex(index, "Gold")[0]).toMatchObject({ kind: "enumType", field: "Gold", matchedOn: "field" });
        expect(querySearchIndex(index, "Contacts").some((hit) => hit.field === "Contacts")).toBe(true);
    });
});
