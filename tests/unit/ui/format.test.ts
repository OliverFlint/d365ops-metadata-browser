import { describe, expect, it } from "vitest";
import { formatMaxLength, formatNullable, formatTimestamp, formatType } from "@/features/detail/format";

describe("format helpers", () => {
    it("formats collection and scalar types", () => {
        expect(formatType({ qualifiedName: "Edm.String", isCollection: false })).toBe("Edm.String");
        expect(formatType({ qualifiedName: "NS.T", isCollection: true })).toBe("Collection(NS.T)");
        expect(formatType(undefined)).toBe("Unspecified");
    });

    it("is explicit about unknown nullability", () => {
        expect(formatNullable(undefined)).toBe("Unspecified");
        expect(formatNullable(false)).toBe("No");
        expect(formatNullable(true)).toBe("Yes");
    });

    it("formats max length facets without inventing values", () => {
        expect(formatMaxLength("max")).toBe("max");
        expect(formatMaxLength(4)).toBe("4");
        expect(formatMaxLength(undefined)).toBe("—");
    });

    it("falls back to the raw value for unparseable timestamps", () => {
        expect(formatTimestamp("not-a-date")).toBe("not-a-date");
    });
});
