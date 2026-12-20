import { describe, expect, it } from "vitest";
import { LabelResolver } from "@/metadata/enrichment/labels";
import { MockTransport, connectionA } from "../infrastructure/mockTransport";

const PATH = "Metadata/Labels(Id='@SYS12345',Language='en-US')";

describe("LabelResolver", () => {
    it("resolves a label and caches the result", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute(PATH, { body: { value: [{ LabelString: "Customer account" }] } });
        const resolver = new LabelResolver(transport);

        expect(await resolver.resolve("@SYS12345")).toBe("Customer account");
        expect(await resolver.resolve("@SYS12345")).toBe("Customer account");
        expect(transport.requestCount(PATH)).toBe(1);
        expect(resolver.getCached("@SYS12345")).toBe("Customer account");
        expect(resolver.size).toBe(1);
    });

    it("deduplicates concurrent lookups", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute(PATH, { body: { value: [{ LabelString: "Customer account" }] } });
        const release = transport.holdNext(PATH);
        const resolver = new LabelResolver(transport);

        const first = resolver.resolve("@SYS12345");
        const second = resolver.resolve("@SYS12345");
        release();

        expect(await first).toBe("Customer account");
        expect(await second).toBe("Customer account");
        expect(transport.requestCount(PATH)).toBe(1);
    });

    it("caches negative results without retrying", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute(PATH, { error: { message: "not found", status: 404 } });
        const resolver = new LabelResolver(transport);

        expect(await resolver.resolve("@SYS12345")).toBeNull();
        expect(await resolver.resolve("@SYS12345")).toBeNull();
        expect(transport.requestCount(PATH)).toBe(1);
        expect(resolver.getCached("@SYS12345")).toBeNull();
    });

    it("escapes single quotes in label ids", async () => {
        const transport = new MockTransport(connectionA);
        const path = "Metadata/Labels(Id='O''Brien',Language='en-US')";
        transport.setRoute(path, { body: "O'Brien" });
        const resolver = new LabelResolver(transport);

        expect(await resolver.resolve("O'Brien")).toBe("O'Brien");
        expect(transport.requestCount(path)).toBe(1);
    });

    it("clears the cache on request", async () => {
        const transport = new MockTransport(connectionA);
        transport.setRoute(PATH, { body: { value: [{ LabelString: "Customer account" }] } });
        const resolver = new LabelResolver(transport);

        await resolver.resolve("@SYS12345");
        resolver.clear();
        expect(resolver.size).toBe(0);
        expect(resolver.getCached("@SYS12345")).toBeUndefined();
        await resolver.resolve("@SYS12345");
        expect(transport.requestCount(PATH)).toBe(2);
    });
});
