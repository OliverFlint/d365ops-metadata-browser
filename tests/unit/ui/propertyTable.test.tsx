import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PropertyTable } from "@/features/entities/PropertyTable";
import type { Annotation, PropertyMetadata } from "@/metadata/model";

const ns = "Microsoft.Dynamics.OData.Core.V1";

function property(name: string, annotations: Annotation[]): PropertyMetadata {
    return {
        name,
        type: { qualifiedName: "Edm.String", isCollection: false },
        nullable: true,
        annotations,
        provenance: [{ source: "odata-csdl" }],
    };
}

const annotations: Annotation[] = [
    { term: `${ns}.IsRequired`, value: "true", kind: "term", provenance: "odata-csdl" },
    { term: `${ns}.IsReadOnly`, value: "false", kind: "term", provenance: "odata-csdl" },
    { term: `${ns}.AXType`, value: `${ns}.AXType/String`, kind: "term", provenance: "odata-csdl" },
    { term: `${ns}.LabelId`, value: "@SYS1", kind: "term", provenance: "odata-csdl" },
];

describe("PropertyTable F&O columns", () => {
    it("shows the F&O columns and summarises recognised annotations", () => {
        render(<PropertyTable properties={[property("CustomerAccount", annotations)]} effectiveKeys={["CustomerAccount"]} />);

        expect(screen.getByRole("columnheader", { name: "Required (F&O)" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Read-only" })).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "F&O annotations" })).toBeTruthy();

        const row = screen.getByRole("row", { name: /CustomerAccount/ });
        const cells = within(row).getAllByRole("cell");
        // Data row cells: type, collection, key, nullable, maxLength, precision, scale, declaredIn, required, readOnly, fno.
        expect(cells[8].textContent).toBe("Yes");
        expect(cells[9].textContent).toBe("No");
        expect(cells[10].textContent).toContain("AX type: String");
    });

    it("filters fields by F&O annotation text", async () => {
        const user = userEvent.setup();
        render(
            <PropertyTable
                properties={[property("CustomerAccount", annotations), property("PlainField", [])]}
                effectiveKeys={[]}
            />,
        );

        await user.type(screen.getByRole("searchbox", { name: "Filter fields" }), "read-only");

        expect(screen.getByText("CustomerAccount")).toBeTruthy();
        expect(screen.queryByText("PlainField")).toBeNull();
    });
});
