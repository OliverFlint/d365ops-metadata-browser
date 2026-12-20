import { describe, expect, it } from "vitest";
import { loadRestMetadata } from "@/metadata/enrichment/restMetadata";
import { MockTransport, connectionA } from "../infrastructure/mockTransport";
import dataEntities from "../../fixtures/rest/data-entities.json";

describe("loadRestMetadata", () => {
    it("parses the entity catalogue and normalises verified identifiers", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("Metadata/DataEntities", { status: 200, contentType: "application/json", body: dataEntities });

        const result = await loadRestMetadata(transport);

        expect(result.status).toBe("complete");
        expect(result.pages).toBe(1);
        expect(result.entities).toContainEqual({
            entitySetName: "CustomersV3",
            internalName: "CustCustomerV3Entity",
            labelId: "@SYS12345",
            isPublic: true,
        });
    });

    it("follows pagination using the next link", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("Metadata/DataEntities", {
            body: { value: [{ EntitySetName: "CustomersV3" }], "@odata.nextLink": "Metadata/DataEntities?page=2" },
        });
        transport.setRoute("Metadata/DataEntities?page=2", { body: { value: [{ EntitySetName: "VendorsV2" }] } });

        const result = await loadRestMetadata(transport);

        expect(result.status).toBe("complete");
        expect(result.pages).toBe(2);
        expect(result.entities.map((entity) => entity.entitySetName)).toEqual(["CustomersV3", "VendorsV2"]);
    });

    it("stops at the pagination limit and records a diagnostic", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("Metadata/DataEntities", { body: { value: [{ EntitySetName: "CustomersV3" }], "@odata.nextLink": "Metadata/DataEntities?page=2" } });

        const result = await loadRestMetadata(transport, { maxPages: 1 });

        expect(result.status).toBe("complete");
        expect(result.diagnostics.some((diagnostic) => diagnostic.code === "rest-metadata-pagination-limit")).toBe(true);
    });

    it("reports the endpoint as unavailable when it is denied", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("Metadata/DataEntities", { error: { message: "denied", status: 403 } });

        const result = await loadRestMetadata(transport);

        expect(result.status).toBe("unavailable");
        expect(result.entities).toHaveLength(0);
        expect(result.diagnostics[0]).toMatchObject({ severity: "info", code: "rest-metadata-unavailable" });
    });

    it("reports partial availability when a later page fails", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("Metadata/DataEntities", { body: { value: [{ EntitySetName: "CustomersV3" }], "@odata.nextLink": "Metadata/DataEntities?page=2" } });
        transport.setRoute("Metadata/DataEntities?page=2", { error: { message: "denied", status: 403 } });

        const result = await loadRestMetadata(transport);

        expect(result.status).toBe("partial");
        expect(result.entities).toHaveLength(1);
        expect(result.diagnostics[0].code).toBe("rest-metadata-partial");
    });

    it("flags unexpected content instead of throwing", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("Metadata/DataEntities", { status: 200, contentType: "text/html", body: "<html></html>" });

        const result = await loadRestMetadata(transport);

        expect(result.status).toBe("unavailable");
        expect(result.diagnostics[0].code).toBe("rest-metadata-content-type");
    });
});
