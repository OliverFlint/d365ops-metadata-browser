import { describe, expect, it, vi } from "vitest";
import { createMetadataStore } from "@/state/store";
import { MockTransport, connectionA, connectionB } from "../infrastructure/mockTransport";

const XML = "<edmx:Edmx Version=\"4.0\"></edmx:Edmx>";
const LABEL_PATH = "Metadata/Labels(Id='@SYS1',Language='en-US')";

function flush(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("metadata store lifecycle", () => {
    it("loads a snapshot on initialise", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        const store = createMetadataStore(transport, { enrichment: false });

        await store.getState().initialise();

        expect(store.getState().status).toBe("ready");
        expect(store.getState().snapshot?.connection).toEqual(connectionA);
        expect(store.getState().lastSuccessfulAt).toBeTruthy();
    });

    it("reports no compatible connection without issuing metadata requests", async () => {
        const transport = new MockTransport(null);
        const store = createMetadataStore(transport, { enrichment: false });

        await store.getState().initialise();

        expect(store.getState().status).toBe("no-connection");
        expect(store.getState().snapshot).toBeNull();
        expect(transport.requestCount("$metadata")).toBe(0);
    });

    it("keeps the last successful snapshot as stale on a same-connection failure", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        const store = createMetadataStore(transport, { enrichment: false });
        await store.getState().initialise();

        transport.setRoute("$metadata", { error: { message: "denied", status: 403 } });
        await store.getState().refresh();

        expect(store.getState().status).toBe("stale");
        expect(store.getState().snapshot).not.toBeNull();
        expect(store.getState().snapshot?.connection).toEqual(connectionA);
    });

    it("clears the previous snapshot immediately on a connection change", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        const store = createMetadataStore(transport, { enrichment: false });
        await store.getState().initialise();

        transport.setConnection(connectionB);
        const release = transport.holdNext("$metadata");
        const pending = store.getState().refresh();
        await flush();

        expect(store.getState().snapshot).toBeNull();
        expect(store.getState().status).toBe("loading");

        release();
        await pending;
        expect(store.getState().status).toBe("ready");
        expect(store.getState().snapshot?.connection).toEqual(connectionB);
    });

    it("discards a late response from a superseded connection generation", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        const store = createMetadataStore(transport, { enrichment: false });

        const releaseA = transport.holdNext("$metadata");
        const first = store.getState().refresh();
        await flush();

        transport.setConnection(connectionB);
        const second = store.getState().refresh();
        await second;

        expect(store.getState().snapshot?.connection).toEqual(connectionB);

        releaseA();
        await first;

        // The late connection-A response must not replace connection B's snapshot.
        expect(store.getState().snapshot?.connection).toEqual(connectionB);
        expect(store.getState().status).toBe("ready");
    });

    it("deduplicates concurrent loads for the same connection", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        const store = createMetadataStore(transport, { enrichment: false });

        const release = transport.holdNext("$metadata");
        const first = store.getState().refresh();
        const second = store.getState().refresh();
        release();
        await Promise.all([first, second]);

        expect(transport.requestCount("$metadata")).toBe(1);
    });
    it("releases the connection subscription on dispose", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        const store = createMetadataStore(transport, { enrichment: false });
        await store.getState().initialise();

        store.getState().dispose();
        const before = transport.requestCount("$metadata");
        transport.emitConnectionChanged();
        await flush();

        expect(transport.requestCount("$metadata")).toBe(before);
    });

    it("discards an in-flight load after dispose", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        const store = createMetadataStore(transport, { enrichment: false });

        const release = transport.holdNext("$metadata");
        const pending = store.getState().refresh();
        await flush();
        store.getState().dispose();
        release();
        await pending;

        expect(store.getState().snapshot).toBeNull();
        expect(store.getState().status).not.toBe("ready");
    });

    it("clears the label cache on a connection change", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        transport.setRoute(LABEL_PATH, { body: "Customer account" });
        const store = createMetadataStore(transport, { enrichment: false });
        await store.getState().initialise();

        expect(await store.getState().resolveLabel("@SYS1")).toBe("Customer account");
        expect(transport.requestCount(LABEL_PATH)).toBe(1);

        transport.setConnection(connectionB);
        await store.getState().refresh();

        expect(await store.getState().resolveLabel("@SYS1")).toBe("Customer account");
        expect(transport.requestCount(LABEL_PATH)).toBe(2);
    });

    it("discards a label response that resolves after a connection change", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        transport.setRoute(LABEL_PATH, { body: "Customer account" });
        const store = createMetadataStore(transport, { enrichment: false });
        await store.getState().initialise();

        const release = transport.holdNext(LABEL_PATH);
        const pending = store.getState().resolveLabel("@SYS1");
        await flush();

        transport.setConnection(connectionB);
        await store.getState().refresh();
        release();

        expect(await pending).toBeNull();
    });

    it("runs optional REST enrichment after a successful load when enabled", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        transport.setRoute("", { body: { value: [{ name: "CustomersV3", kind: "EntitySet", url: "CustomersV3" }] } });
        transport.setRoute("Metadata/DataEntities", { body: { value: [{ EntitySetName: "CustomersV3", DataEntityName: "CustCustomerV3Entity" }] } });
        const store = createMetadataStore(transport, { enrichment: true });

        await store.getState().initialise();

        await vi.waitFor(() => {
            expect(store.getState().enrichmentStatus).toBe("complete");
        });
        expect(store.getState().snapshot?.graph.entitySets).toHaveLength(0);
    });

    it("does not attempt enrichment by default (opt-in)", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        transport.setRoute("Metadata/DataEntities", { body: { value: [] } });
        const store = createMetadataStore(transport);

        await store.getState().initialise();

        expect(store.getState().status).toBe("ready");
        expect(store.getState().enrichmentEnabled).toBe(false);
        expect(store.getState().enrichmentStatus).toBe("idle");
        expect(transport.requestCount("Metadata/DataEntities")).toBe(0);
    });

    it("attempts enrichment at most once per connection and caches the outcome", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        transport.setRoute("", { body: { value: [] } });
        transport.setRoute("Metadata/DataEntities", { error: { message: "not available through the provider", status: 404 } });
        const store = createMetadataStore(transport, { enrichment: true });

        await store.getState().initialise();
        await vi.waitFor(() => expect(store.getState().enrichmentStatus).toBe("unavailable"));

        await store.getState().refresh();

        expect(transport.requestCount("Metadata/DataEntities")).toBe(1);
        expect(store.getState().enrichmentStatus).toBe("unavailable");
        expect(store.getState().diagnostics.some((diagnostic) => diagnostic.source === "rest-metadata")).toBe(true);
    });

    it("keeps cached enrichment applied across a refresh", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        transport.setRoute("", { body: { value: [] } });
        transport.setRoute("Metadata/DataEntities", { body: { value: [{ EntitySetName: "CustomersV3", DataEntityName: "CustCustomerV3Entity" }] } });
        const store = createMetadataStore(transport, { enrichment: true });

        await store.getState().initialise();
        await vi.waitFor(() => expect(store.getState().enrichmentStatus).toBe("complete"));

        await store.getState().refresh();

        // The re-parse replaces the snapshot; cached enrichment must be re-applied, not dropped.
        expect(store.getState().enrichmentStatus).toBe("complete");
        expect(store.getState().diagnostics.some((diagnostic) => diagnostic.code === "rest-metadata-applied")).toBe(true);
        expect(transport.requestCount("Metadata/DataEntities")).toBe(1);
    });

    it("clears enrichment reporting when disabled", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute("$metadata", { body: XML });
        transport.setRoute("", { body: { value: [] } });
        transport.setRoute("Metadata/DataEntities", { body: { value: [] } });
        const store = createMetadataStore(transport, { enrichment: true });

        await store.getState().initialise();
        await vi.waitFor(() => expect(store.getState().enrichmentStatus).toBe("complete"));

        store.getState().setEnrichmentEnabled(false);

        expect(store.getState().enrichmentEnabled).toBe(false);
        expect(store.getState().enrichmentStatus).toBe("idle");
        expect(store.getState().diagnostics.some((diagnostic) => diagnostic.source === "rest-metadata")).toBe(false);
    });
});
