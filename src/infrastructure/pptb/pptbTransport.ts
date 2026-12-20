import type { MetadataRequestOptions, MetadataResponse, OperationsConnectionContext, OperationsMetadataTransport } from "./contract";
import { TransportError } from "./contract";

/**
 * PPTB Operations provider adapter. The only module that touches host globals.
 *
 * Ownership: this file is implemented by the "Host Integration & Data Services" workstream.
 * The behaviour below reflects the validated contract in docs/provider-contract.md.
 */

function isFinanceOperationsConnection(connection: { connectionType?: string } | null | undefined): boolean {
    // Undeclared product defaults to dataverse; this tool only accepts financeOperations.
    return connection?.connectionType === "financeOperations";
}

function normaliseRoot(url: string): string {
    return url.replace(/\/+$/, "");
}

export class PptbOperationsTransport implements OperationsMetadataTransport {
    async getConnection(): Promise<OperationsConnectionContext | null> {
        const api = globalThis.toolboxAPI;
        if (!api) return null;
        const primary = await api.connections.getConnection("primary");
        if (primary && isFinanceOperationsConnection(primary)) {
            return {
                connectionId: primary.id,
                environmentUrl: normaliseRoot(primary.url),
                name: primary.name,
                slot: 0,
            };
        }
        // Fall back to the first compatible slot when primary is not an F&O connection.
        const connections = await api.connections.getConnections();
        const index = connections.findIndex((connection) => isFinanceOperationsConnection(connection));
        const connection = index >= 0 ? connections[index] : null;
        if (!connection) return null;
        return {
            connectionId: connection.id,
            environmentUrl: normaliseRoot(connection.url),
            name: connection.name,
            slot: index,
        };
    }

    async get(path: string, options?: MetadataRequestOptions): Promise<MetadataResponse> {
        const api = globalThis.financeOperationsAPI;
        if (!api) throw new TransportError("The Operations provider is not available in this host.");
        const headers = options?.accept ? { Accept: options.accept } : undefined;
        try {
            const response = await api.request<unknown>("GET", path, undefined, headers ? { headers } : undefined);
            return {
                status: response.status,
                contentType: response.headers?.["content-type"],
                body: response.body as string | unknown,
                headers: response.headers,
            };
        } catch (error) {
            throw toTransportError(error);
        }
    }

    onConnectionChanged(handler: () => void): () => void {
        const api = globalThis.toolboxAPI;
        if (!api?.events) return () => undefined;
        const listener = (_event: string, payload: { event?: string }): void => {
            if (typeof payload?.event === "string" && payload.event.startsWith("connection:")) handler();
        };
        api.events.on(listener);
        const onFocus = (): void => handler();
        globalThis.addEventListener?.("focus", onFocus);
        return () => {
            api.events.off(listener);
            globalThis.removeEventListener?.("focus", onFocus);
        };
    }
}

function toTransportError(error: unknown): TransportError {
    if (error instanceof TransportError) return error;
    const record = (error ?? {}) as { message?: string; status?: number; code?: string; requestId?: string; retryAfter?: string };
    return new TransportError(record.message ?? String(error), {
        status: record.status,
        code: record.code,
        requestId: record.requestId,
        retryAfter: record.retryAfter,
    });
}
