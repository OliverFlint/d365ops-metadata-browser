import { describe, expect, it } from "vitest";
import { buildSearchIndex, querySearchIndex } from "@/metadata/search/searchIndex";
import type { MetadataGraph } from "@/metadata/model";

/**
 * Search-latency harness (design section 12.1: search p95 under 200 ms on the reference desktop).
 * Opt-in so `npm test` stays fast: set `PERF=1` (or run `npm run perf`).
 */

const enabled = process.env.PERF === "1";

const NS = "Microsoft.Dynamics.DataEntities";

function syntheticGraph(typeCount: number, fieldsPerType: number): MetadataGraph {
    const entityTypes: MetadataGraph["entityTypes"] = [];
    for (let index = 0; index < typeCount; index += 1) {
        const name = `Entity${String(index).padStart(5, "0")}`;
        const properties: MetadataGraph["entityTypes"][number]["properties"] = [];
        for (let field = 0; field < fieldsPerType; field += 1) {
            properties.push({
                name: `Field${String(field).padStart(3, "0")}${index % 7 === 0 ? "TaxWithhold" : ""}`,
                type: { qualifiedName: "Edm.String", isCollection: false },
                annotations: [],
                provenance: [],
            });
        }
        entityTypes.push({
            id: `entityType:${NS}.${name}`,
            kind: "entityType",
            name,
            qualifiedName: `${NS}.${name}`,
            namespace: NS,
            declaredKeys: ["dataAreaId"],
            effectiveKeys: ["dataAreaId"],
            properties,
            navigationProperties: [],
            annotations: [],
            provenance: ["odata-csdl"],
        });
    }
    return {
        version: "1.0.0",
        aliases: {},
        namespaces: [NS],
        entitySets: [],
        entityTypes,
        complexTypes: [],
        enumTypes: [],
        operations: [],
        diagnostics: [],
    };
}

describe.skipIf(!enabled)("search latency (PERF=1)", () => {
    it("answers queries well under the 200 ms p95 target on a catalogue-sized index", () => {
        const graph = syntheticGraph(4_800, 30);
        const index = buildSearchIndex(graph);
        expect(index.entries.length).toBeGreaterThan(100_000);

        const queries = ["customer", "dataAreaId", "TaxWithhold", "NoYes", "zzz-not-found"];
        const timings: number[] = [];
        for (let iteration = 0; iteration < 100; iteration += 1) {
            const query = queries[iteration % queries.length];
            const started = performance.now();
            querySearchIndex(index, query, { limit: 50 });
            timings.push(performance.now() - started);
        }
        timings.sort((a, b) => a - b);
        const p95 = timings[Math.floor(timings.length * 0.95)] ?? 0;
        console.log(`[perf] index entries: ${index.entries.length}, p95: ${p95.toFixed(2)} ms, max: ${timings[timings.length - 1]?.toFixed(2)} ms`);

        expect(p95).toBeLessThan(200);
    });
});

describe.runIf(!enabled)("search latency (awaiting PERF=1)", () => {
    it("skips unless PERF is enabled", () => {
        console.log("[perf] Set PERF=1 and run `npm run perf` to measure search latency.");
        expect(true).toBe(true);
    });
});
