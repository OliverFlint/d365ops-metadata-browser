import type { MetadataRequestOptions, MetadataResponse, OperationsConnectionContext, OperationsMetadataTransport } from "@/infrastructure/pptb";
import { TransportError } from "@/infrastructure/pptb";

/**
 * Test-only transport double. Never touches host globals. Supports per-path responses, errors,
 * request recording, connection-change emission and gating a single request to simulate delays.
 */

export interface MockErrorSpec {
    message?: string;
    status?: number;
    code?: string;
    requestId?: string;
    retryAfter?: string;
}

export interface MockResponseSpec {
    status?: number;
    contentType?: string;
    body?: string | unknown;
    error?: MockErrorSpec;
}

export type MockRouteHandler = (path: string) => MockResponseSpec | Promise<MockResponseSpec>;

interface Gate {
    promise: Promise<void>;
    release: () => void;
}

export class MockTransport implements OperationsMetadataTransport {
    connection: OperationsConnectionContext | null;
    requests: string[] = [];
    defaultResponse: MockResponseSpec = { status: 200, body: "" };

    private readonly routes = new Map<string, MockRouteHandler>();
    private readonly handlers = new Set<() => void>();
    private readonly gates = new Map<string, Gate[]>();

    constructor(connection: OperationsConnectionContext | null = null) {
        this.connection = connection;
    }

    setConnection(connection: OperationsConnectionContext | null): void {
        this.connection = connection;
    }

    setRoute(path: string, spec: MockResponseSpec | MockRouteHandler): void {
        this.routes.set(path, typeof spec === "function" ? spec : () => spec);
    }

    requestCount(path?: string): number {
        return path === undefined ? this.requests.length : this.requests.filter((request) => request === path).length;
    }

    /** Block the next request to `path` until the returned function is called. */
    holdNext(path: string): () => void {
        let release!: () => void;
        const promise = new Promise<void>((resolve) => {
            release = resolve;
        });
        const queue = this.gates.get(path) ?? [];
        queue.push({ promise, release });
        this.gates.set(path, queue);
        return () => {
            const current = this.gates.get(path);
            if (current) {
                const index = current.findIndex((gate) => gate.promise === promise);
                if (index >= 0) current.splice(index, 1);
            }
            release();
        };
    }

    emitConnectionChanged(): void {
        for (const handler of [...this.handlers]) handler();
    }

    async getConnection(): Promise<OperationsConnectionContext | null> {
        return this.connection;
    }

    onConnectionChanged(handler: () => void): () => void {
        this.handlers.add(handler);
        return () => {
            this.handlers.delete(handler);
        };
    }

    async get(path: string, _options?: MetadataRequestOptions): Promise<MetadataResponse> {
        this.requests.push(path);
        const queue = this.gates.get(path);
        if (queue && queue.length > 0) {
            const gate = queue.shift();
            if (gate) await gate.promise;
        }
        const handler = this.routes.get(path);
        const spec = handler ? await handler(path) : this.defaultResponse;
        if (spec.error) {
            throw new TransportError(spec.error.message ?? "mock error", {
                status: spec.error.status,
                code: spec.error.code,
                requestId: spec.error.requestId,
                retryAfter: spec.error.retryAfter,
            });
        }
        return {
            status: spec.status ?? 200,
            contentType: spec.contentType,
            body: spec.body,
            headers: {},
        };
    }
}

export const connectionA: OperationsConnectionContext = { connectionId: "conn-a", environmentUrl: "https://a.example", name: "A", slot: 0 };
export const connectionB: OperationsConnectionContext = { connectionId: "conn-b", environmentUrl: "https://b.example", name: "B", slot: 0 };
