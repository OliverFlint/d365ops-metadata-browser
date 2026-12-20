/**
 * Host/provider adapter contract (design section 6).
 *
 * This is the ONLY boundary through which the rest of the tool talks to the PPTB host.
 * Nothing outside `src/infrastructure/pptb/` may read `window.toolboxAPI` or
 * `window.financeOperationsAPI`.
 */

export interface OperationsConnectionContext {
    /** Stable host connection id. */
    connectionId: string;
    /** Normalised environment root (no trailing slash). */
    environmentUrl: string;
    /** Friendly connection name, when available. */
    name?: string;
    /** Zero-based slot the connection is assigned to. */
    slot?: number;
}

export interface MetadataResponse {
    status: number;
    contentType?: string;
    /** Raw text (for XML metadata) or parsed JSON (for service document / REST metadata). */
    body: string | unknown;
    headers?: Record<string, string>;
}

export interface MetadataRequestOptions {
    /** Value for the `Accept` header, when the caller needs a specific representation. */
    accept?: string;
}

export interface OperationsMetadataTransport {
    /** The active Operations-enabled connection, or null when none is compatible. */
    getConnection(): Promise<OperationsConnectionContext | null>;
    /** GET a path relative to `/data`. */
    get(path: string, options?: MetadataRequestOptions): Promise<MetadataResponse>;
    /** Subscribe to host connection changes. Returns an unsubscribe function. */
    onConnectionChanged(handler: () => void): () => void;
}

/** Normalised transport error. The host rejects with structured error objects. */
export class TransportError extends Error {
    readonly status?: number;
    readonly code?: string;
    readonly requestId?: string;
    readonly retryAfter?: string;

    constructor(message: string, details: { status?: number; code?: string; requestId?: string; retryAfter?: string } = {}) {
        super(message);
        this.name = "TransportError";
        this.status = details.status;
        this.code = details.code;
        this.requestId = details.requestId;
        this.retryAfter = details.retryAfter;
    }
}

export function isTransportError(value: unknown): value is TransportError {
    return value instanceof TransportError;
}
