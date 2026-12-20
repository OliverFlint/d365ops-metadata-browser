import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCsdl } from "@/metadata/csdl/parseCsdl";
import {
    FNO_ANNOTATION_NAMESPACE,
    describeAnnotation,
    isFnoAnnotationTerm,
    readFnoFlag,
    readFnoValue,
    summariseFnoAnnotations,
} from "@/metadata/model";
import type { Annotation, EntityTypeMetadata } from "@/metadata/model";

const fixturePath = resolve(process.cwd(), "tests/fixtures/csdl/fno-annotations.xml");

function parseFixture(): { type: EntityTypeMetadata; infoCodes: string[] } {
    const { graph, diagnostics } = parseCsdl(readFileSync(fixturePath, "utf8"));
    const type = graph.entityTypes.find((candidate) => candidate.name === "CustomerV3");
    if (!type) throw new Error("CustomerV3 was not parsed from the fixture.");
    return { type, infoCodes: diagnostics.map((diagnostic) => diagnostic.detail ?? diagnostic.code) };
}

describe("F&O annotation vocabulary", () => {
    it("recognises the F&O namespace and leaves other vocabularies alone", () => {
        expect(isFnoAnnotationTerm(`${FNO_ANNOTATION_NAMESPACE}.IsRequired`)).toBe(true);
        expect(isFnoAnnotationTerm("Org.OData.Core.V1.Description")).toBe(false);
        expect(isFnoAnnotationTerm("Contoso.Custom.V1.InventorySensitive")).toBe(false);
    });

    it("parses F&O annotations as recognised terms and preserves the custom one as unknown", () => {
        const { type, infoCodes } = parseFixture();
        const account = type.properties.find((property) => property.name === "CustomerAccount");
        expect(account).toBeDefined();

        // No unknown-annotation diagnostic for recognised F&O terms.
        expect(infoCodes).not.toContain(`${FNO_ANNOTATION_NAMESPACE}.IsRequired`);
        expect(infoCodes).not.toContain(`${FNO_ANNOTATION_NAMESPACE}.LabelId`);
        expect(infoCodes).toContain("Contoso.Custom.V1.InventorySensitive");

        const custom = type.properties
            .find((property) => property.name === "DefaultDimensionDisplayValue")!
            .annotations.find((annotation) => annotation.term === "Contoso.Custom.V1.InventorySensitive");
        expect(custom?.kind).toBe("unknown");
    });

    it("reads flags with explicit true/false and unknown when absent", () => {
        const { type } = parseFixture();
        const account = type.properties.find((property) => property.name === "CustomerAccount")!;
        const area = type.properties.find((property) => property.name === "dataAreaId")!;
        const currency = type.properties.find((property) => property.name === "CurrencyCode")!;

        expect(readFnoFlag(account.annotations, "IsRequired")).toBe(true);
        expect(readFnoFlag(account.annotations, "IsReadOnly")).toBe(false);
        expect(readFnoFlag(area.annotations, "IsReadOnly")).toBe(true);
        expect(readFnoFlag(currency.annotations, "IsRequired")).toBeUndefined();
    });

    it("formats enum, text and collection values", () => {
        const { type } = parseFixture();
        const account = type.properties.find((property) => property.name === "CustomerAccount")!;
        const currency = type.properties.find((property) => property.name === "CurrencyCode")!;

        // EnumMember value is shortened to its last segment.
        expect(readFnoValue(account.annotations, "AXType")).toBe(`${FNO_ANNOTATION_NAMESPACE}.AXType/String`);
        const summaries = summariseFnoAnnotations(account.annotations);
        expect(summaries.find((entry) => entry.term.endsWith(".AXType"))?.value).toBe("String");
        expect(summaries.find((entry) => entry.term.endsWith(".IsRequired"))?.value).toBe("Yes");

        // Collection flattened to a comma-separated value.
        expect(readFnoValue(currency.annotations, "LookupGroup")).toBe("UserId, Name, ObjectID");
    });

    it("describes annotations for display without losing the raw term", () => {
        const annotations: Annotation[] = [
            { term: `${FNO_ANNOTATION_NAMESPACE}.IsReadOnly`, value: "true", kind: "term", provenance: "odata-csdl" },
        ];
        const view = describeAnnotation(annotations[0]);
        expect(view.vocabulary).toBe("fno");
        expect(view.label).toBe("Read-only");
        expect(view.value).toBe("Yes");
    });
});
