import type { MetadataRequestOptions, MetadataResponse, OperationsConnectionContext, OperationsMetadataTransport } from "./contract";
import { TransportError } from "./contract";

/**
 * PPTB Operations provider adapter. The only module that touches host globals.
 *
 * Ownership: this file is implemented by the "Host Integration & Data Services" workstream.
 * The behaviour below reflects the validated contract in docs/provider-contract.md:
 * paths are relative to `/data`, `getMetadata()` returns raw XML, and structured
 * `RequestError` objects survive the Electron bridge with `status`/`code`/`requestId`/`retryAfter`.
 */

function isFinanceOperationsConnection(connection: { connectionType?: string } | null | undefined): boolean {
    // Undeclared product defaults to dataverse; this tool only accepts financeOperations.
    return connection?.connectionType === "financeOperations";
}

function normaliseRoot(url: string): string {
    return url.replace(/\/+$/, "");
}

function toContext(connection: { id: string; url: string; name?: string }, slot: number): OperationsConnectionContext {
    return {
        connectionId: connection.id,
        environmentUrl: normaliseRoot(connection.url),
        name: connection.name,
        slot,
    };
}

export class PptbOperationsTransport implements OperationsMetadataTransport {
    async getConnection(): Promise<OperationsConnectionContext | null> {
        const api = globalThis.toolboxAPI;
        if (!api) return null;

        // Prefer the primary slot when it is an F&O connection, then fall back to the first
        // compatible slot. Only financeOperations connections are ever returned.
        try {
            const primary = await api.connections.getConnection("primary");
            if (primary && isFinanceOperationsConnection(primary)) {
                return toContext(primary, 0);
            }
        } catch {
            // Ignore a primary-slot lookup failure and fall through to the full list.
        }

        let connections: Array<{ id: string; url: string; name?: string; connectionType?: string } | null>;
        try {
            connections = await api.connections.getConnections();
        } catch {
            return null;
        }
        const index = connections.findIndex((connection) => isFinanceOperationsConnection(connection));
        const connection = index >= 0 ? connections[index] : null;
        if (!connection) return null;
        return toContext(connection, index);
    }

    async get(path: string, options?: MetadataRequestOptions): Promise<MetadataResponse> {
        const api = globalThis.financeOperationsAPI;
        if (!api) throw new TransportError("The Operations provider is not available in this host.");
        const headers = options?.accept ? { Accept: options.accept } : undefined;
        try {
            const response = await api.request<unknown>("GET", path, undefined, headers ? { headers } : undefined);
            return {
                status: response.status,
                contentType: headerValue(response.headers, "content-type"),
                body: response.body as string | unknown,
                headers: response.headers,
            };
        } catch (error) {
            throw toTransportError(error);
        }
    }

    async getServiceDocument(): Promise<MetadataResponse> {
        const api = globalThis.financeOperationsAPI;
        if (!api) throw new TransportError("The Operations provider is not available in this host.");
        try {
            const document = await api.getServiceDocument();
            return { status: 200, contentType: "application/json", body: document };
        } catch (error) {
            throw toTransportError(error);
        }
    }

    onConnectionChanged(handler: () => void): () => void {
        const api = globalThis.toolboxAPI;
        const listener = (_event: string, payload: { event?: string }): void => {
            if (typeof payload?.event === "string" && payload.event.startsWith("connection:")) handler();
        };
        if (api?.events) api.events.on(listener);
        const onFocus = (): void => handler();
        globalThis.addEventListener?.("focus", onFocus);
        return () => {
            api?.events?.off(listener);
            globalThis.removeEventListener?.("focus", onFocus);
        };
    }
}

function headerValue(headers: Record<string, string> | undefined, name: string): string | undefined {
    if (!headers) return undefined;
    const direct = headers[name];
    if (direct !== undefined) return direct;
    const lower = name.toLowerCase();
    const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === lower);
    return key ? headers[key] : undefined;
}

function toTransportError(error: unknown): TransportError {
    if (error instanceof TransportError) return error;
    const record = (error ?? {}) as {
        message?: string;
        status?: unknown;
        code?: unknown;
        requestId?: unknown;
        retryAfter?: unknown;
        headers?: Record<string, string>;
        response?: { status?: unknown; headers?: Record<string, string> };
    };
    const status = coerceNumber(record.status) ?? coerceNumber(record.response?.status);
    const retryAfter =
        coerceString(record.retryAfter) ??
        headerValue(record.headers, "retry-after") ??
        headerValue(record.response?.headers, "retry-after");
    return new TransportError(record.message ?? String(error), {
        status,
        code: coerceString(record.code),
        requestId: coerceString(record.requestId),
        retryAfter,
    });
}

function coerceNumber(value: unknown): number | undefined {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "") {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return undefined;
}

function coerceString(value: unknown): string | undefined {
    return typeof value === "string" && value.trim() !== "" ? value : undefined;
}
