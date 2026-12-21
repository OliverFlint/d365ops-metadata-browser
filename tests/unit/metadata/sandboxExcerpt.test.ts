import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsdl } from "@/metadata/csdl/parseCsdl";
import { summariseFnoAnnotations } from "@/metadata/model";

/**
 * Regression test over a curated excerpt of a real Dynamics 365 F&O `$metadata` capture
 * (see `sandbox-excerpt.md` for provenance). Guards the shapes the live document actually
 * contains: F&O annotations, composite keys, many referenced enums, bound actions, and the
 * unresolved-reference diagnostics expected from a curated subset.
 */

const fixture = resolve(process.cwd(), "tests/fixtures/csdl/sandbox-excerpt.xml");

function parseFixture() {
    return parseCsdl(readFileSync(fixture, "utf8"), { source: "odata-csdl" });
}

describe("real-world sandbox excerpt", () => {
    it("parses without errors", () => {
        const { graph, diagnostics } = parseFixture();
        const errors = diagnostics.filter((diagnostic) => diagnostic.severity === "error");
        expect(errors, JSON.stringify(errors, null, 2)).toEqual([]);
        expect(graph.entitySets).toHaveLength(3);
        expect(graph.entityTypes).toHaveLength(3);
        expect(graph.enumTypes).toHaveLength(29);
        expect(graph.operations).toHaveLength(1);
    });

    it("recognises the F&O annotation vocabulary without unknown-term diagnostics", () => {
        const { diagnostics } = parseFixture();
        expect(diagnostics.filter((diagnostic) => diagnostic.code === "csdl-unknown-annotation")).toEqual([]);
    });

    it("only reports unresolved references, which are expected for a curated subset", () => {
        const { diagnostics } = parseFixture();
        const codes = new Set(diagnostics.map((diagnostic) => diagnostic.code));
        expect([...codes]).toEqual(["csdl-unresolved-reference"]);
    });

    it("extracts composite keys and recognised F&O annotations from real fields", () => {
        const { graph } = parseFixture();
        const customer = graph.entityTypes.find((type) => type.name === "CustomerV3");
        expect(customer).toBeDefined();
        expect(customer!.effectiveKeys.length).toBeGreaterThan(1);

        const summaries = customer!.properties.flatMap((property) => summariseFnoAnnotations(property.annotations));
        expect(summaries.some((entry) => entry.label === "AX type")).toBe(true);
        expect(summaries.some((entry) => entry.label === "Label")).toBe(true);
    });
});
