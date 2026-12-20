import { describe, expect, it } from "vitest";
import { loadMetadataBundle, loadODataMetadata, loadServiceDocument } from "@/metadata/sources/metadataSource";
import { MockTransport, connectionA } from "./mockTransport";

const XML = "<edmx:Edmx Version=\"4.0\"></edmx:Edmx>";

describe("loadODataMetadata", () => {
    it("returns a snapshot with the parsed graph", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { status: 200, contentType: "application/xml", body: XML });

        const result = await loadODataMetadata(transport, 3);

        expect(result.snapshot).toBeDefined();
        expect(result.snapshot?.generation).toBe(3);
        expect(result.snapshot?.connection).toEqual(connectionA);
        expect(result.snapshot?.rawXml).toBe(XML);
        expect(result.snapshot?.graph.version).toBeTruthy();
    });

    it("reports a required-endpoint failure without a snapshot", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { error: { message: "denied", status: 403 } });

        const result = await loadODataMetadata(transport, 1);

        expect(result.snapshot).toBeUndefined();
        expect(result.diagnostics[0]).toMatchObject({ severity: "error", code: "metadata-http-403" });
    });

    it("reports a missing compatible connection", async () => {
        const transport = new MockTransport(null);
        const result = await loadODataMetadata(transport, 1);
        expect(result.snapshot).toBeUndefined();
        expect(result.diagnostics[0].code).toBe("no-compatible-connection");
    });

    it("uses a pre-resolved connection without re-reading the host", async () => {
        const transport = new MockTransport(null);
        transport.setRoute("$metadata", { body: XML });
        const result = await loadODataMetadata(transport, 2, connectionA);
        expect(result.snapshot?.connection).toEqual(connectionA);
    });
});

describe("loadServiceDocument", () => {
    it("verifies the service document and lists collections", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("", { status: 200, contentType: "application/json", body: { value: [{ name: "CustomersV3", kind: "EntitySet", url: "CustomersV3" }] } });

        const result = await loadServiceDocument(transport);

        expect(result.available).toBe(true);
        expect(result.collections).toEqual(["CustomersV3"]);
        expect(result.diagnostics).toHaveLength(0);
    });

    it("treats a missing endpoint as unavailable without failing", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("", { error: { message: "not found", status: 404 } });

        const result = await loadServiceDocument(transport);

        expect(result.available).toBe(false);
        expect(result.diagnostics[0]).toMatchObject({ severity: "info", code: "service-document-unavailable" });
    });

    it("flags unexpected content", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("", { status: 200, contentType: "text/html", body: "<html></html>" });

        const result = await loadServiceDocument(transport);

        expect(result.available).toBe(false);
        expect(result.diagnostics[0].code).toBe("service-document-unexpected-content");
    });

    it("skips verification when there is no connection", async () => {
        const result = await loadServiceDocument(new MockTransport(null));
        expect(result.available).toBe(false);
        expect(result.diagnostics[0].code).toBe("service-document-skipped");
    });
});

describe("loadMetadataBundle", () => {
    it("combines the core load with service-document verification", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        transport.setRoute("", { body: { value: [{ name: "CustomersV3", kind: "EntitySet", url: "CustomersV3" }] } });

        const bundle = await loadMetadataBundle(transport, 1);

        expect(bundle.snapshot).toBeDefined();
        expect(bundle.serviceDocument.available).toBe(true);
        expect(bundle.serviceDocument.collections).toEqual(["CustomersV3"]);
    });
});
