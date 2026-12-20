import { afterEach, describe, expect, it, vi } from "vitest";
import { PptbOperationsTransport, TransportError, classifyTransportError, isOptionalEndpointUnavailable } from "@/infrastructure/pptb";

interface GlobalWithApis {
    financeOperationsAPI?: unknown;
    toolboxAPI?: unknown;
}
const globals = globalThis as unknown as GlobalWithApis;

afterEach(() => {
    delete globals.financeOperationsAPI;
    delete globals.toolboxAPI;
});

describe("PptbOperationsTransport.get", () => {
    it("normalises a structured host error into a TransportError", async () => {
        globals.financeOperationsAPI = {
            request: async () => {
                throw { message: "Too many requests", status: 429, code: "Throttled", requestId: "req-1", retryAfter: "12" };
            },
        };
        const transport = new PptbOperationsTransport();
        const error = await transport.get("$metadata").catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(TransportError);
        expect(error).toMatchObject({ status: 429, code: "Throttled", requestId: "req-1", retryAfter: "12" });
    });

    it("reads Retry-After from error headers when no retryAfter property is present", async () => {
        globals.financeOperationsAPI = {
            request: async () => {
                throw { message: "throttled", status: 429, headers: { "Retry-After": "30" } };
            },
        };
        const error = (await new PptbOperationsTransport().get("x").catch((caught: unknown) => caught)) as TransportError;
        expect(error.retryAfter).toBe("30");
    });

    it("returns status, content type and body verbatim", async () => {
        globals.financeOperationsAPI = {
            request: async () => ({ status: 200, headers: { "content-type": "application/xml" }, body: "<xml/>" }),
        };
        const response = await new PptbOperationsTransport().get("$metadata", { accept: "application/xml" });
        expect(response.status).toBe(200);
        expect(response.contentType).toBe("application/xml");
        expect(response.body).toBe("<xml/>");
    });

    it("throws when the Operations provider is not available", async () => {
        await expect(new PptbOperationsTransport().get("$metadata")).rejects.toBeInstanceOf(TransportError);
    });
});

describe("PptbOperationsTransport.getServiceDocument", () => {
    it("maps the host service-document call", async () => {
        globals.financeOperationsAPI = {
            getServiceDocument: async () => ({ value: [{ name: "CustomersV3", kind: "EntitySet", url: "CustomersV3" }] }),
        };
        const response = await new PptbOperationsTransport().getServiceDocument();
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({ value: [{ name: "CustomersV3" }] });
    });

    it("normalises service-document failures", async () => {
        globals.financeOperationsAPI = {
            getServiceDocument: async () => {
                throw { message: "denied", status: 403 };
            },
        };
        await expect(new PptbOperationsTransport().getServiceDocument()).rejects.toMatchObject({ status: 403 });
    });
});

describe("PptbOperationsTransport.getConnection", () => {
    it("prefers the primary slot when it is a financeOperations connection", async () => {
        globals.toolboxAPI = {
            connections: {
                getConnection: async () => ({ id: "f0", url: "https://f0.example/", name: "F0", connectionType: "financeOperations" }),
                getConnections: async () => [],
            },
        };
        expect(await new PptbOperationsTransport().getConnection()).toEqual({
            connectionId: "f0",
            environmentUrl: "https://f0.example",
            name: "F0",
            slot: 0,
        });
    });

    it("falls back to the first compatible slot and never returns dataverse", async () => {
        globals.toolboxAPI = {
            connections: {
                getConnection: async () => ({ id: "d", url: "https://d.example", name: "D", connectionType: "dataverse" }),
                getConnections: async () => [
                    { id: "d", url: "https://d.example", name: "D", connectionType: "dataverse" },
                    { id: "f", url: "https://f.example/", name: "F", connectionType: "financeOperations" },
                ],
            },
        };
        expect(await new PptbOperationsTransport().getConnection()).toEqual({
            connectionId: "f",
            environmentUrl: "https://f.example",
            name: "F",
            slot: 1,
        });
    });

    it("returns null when no compatible connection exists", async () => {
        globals.toolboxAPI = {
            connections: {
                getConnection: async () => ({ id: "d", url: "https://d.example", name: "D", connectionType: "dataverse" }),
                getConnections: async () => [{ id: "d", url: "https://d.example", name: "D", connectionType: "dataverse" }],
            },
        };
        expect(await new PptbOperationsTransport().getConnection()).toBeNull();
    });

    it("returns null when no host API is present", async () => {
        expect(await new PptbOperationsTransport().getConnection()).toBeNull();
    });
});

describe("PptbOperationsTransport.onConnectionChanged", () => {
    it("subscribes to connection events and unsubscribes cleanly", () => {
        const callbacks: Array<(event: string, payload: { event?: string }) => void> = [];
        const on = vi.fn((callback: (event: string, payload: { event?: string }) => void) => {
            callbacks.push(callback);
        });
        const off = vi.fn();
        globals.toolboxAPI = { events: { on, off } };

        const handler = vi.fn();
        const unsubscribe = new PptbOperationsTransport().onConnectionChanged(handler);
        expect(on).toHaveBeenCalledTimes(1);

        callbacks[0]("toolbox:context", { event: "connection:updated" });
        expect(handler).toHaveBeenCalledTimes(1);
        callbacks[0]("toolbox:context", { event: "toolbox:ready" });
        expect(handler).toHaveBeenCalledTimes(1);

        unsubscribe();
        expect(off).toHaveBeenCalledTimes(1);
    });
});

describe("classifyTransportError", () => {
    it("classifies failures by status", () => {
        expect(classifyTransportError(new TransportError("x", { status: 401 }))).toBe("auth");
        expect(classifyTransportError(new TransportError("x", { status: 403 }))).toBe("forbidden");
        expect(classifyTransportError(new TransportError("x", { status: 404 }))).toBe("notFound");
        expect(classifyTransportError(new TransportError("x", { status: 405 }))).toBe("unsupported");
        expect(classifyTransportError(new TransportError("x", { status: 501 }))).toBe("unsupported");
        expect(classifyTransportError(new TransportError("x", { status: 429 }))).toBe("throttled");
        expect(classifyTransportError(new TransportError("x", { status: 503 }))).toBe("server");
        expect(classifyTransportError(new TransportError("x", { status: 400 }))).toBe("unknown");
        expect(classifyTransportError(new TransportError("x"))).toBe("network");
        expect(classifyTransportError(new Error("boom"))).toBe("network");
    });

    it("treats unavailable/denied optional endpoints as unavailable", () => {
        expect(isOptionalEndpointUnavailable(new TransportError("x", { status: 404 }))).toBe(true);
        expect(isOptionalEndpointUnavailable(new TransportError("x", { status: 403 }))).toBe(true);
        expect(isOptionalEndpointUnavailable(new TransportError("x", { status: 401 }))).toBe(true);
        expect(isOptionalEndpointUnavailable(new TransportError("x", { status: 500 }))).toBe(false);
        expect(isOptionalEndpointUnavailable(new TransportError("x"))).toBe(false);
    });
});
