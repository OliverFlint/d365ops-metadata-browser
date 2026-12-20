import type { OperationsMetadataTransport } from "@/infrastructure/pptb";
import type { RetryPolicy } from "@/infrastructure/pptb";
import { withGetRetry } from "@/infrastructure/pptb";

/**
 * Lazy, deduplicated label lookup (`GET /Metadata/Labels(Id='…',Language='…')`, design section 3).
 *
 * Labels are resolved on demand and cached (including negative results) with a bounded cache.
 * One resolver instance is scoped to a single connection; callers must discard it on connection
 * change so late responses cannot leak across environments.
 */

export interface LabelResolverOptions {
    /** Default language for lookups. Defaults to `en-US`. */
    language?: string;
    /** Maximum cached entries before the oldest is evicted. Defaults to 2000. */
    maxEntries?: number;
    /** Endpoint prefix; defaults to the REST metadata label resource. */
    pathPrefix?: string;
    retry?: RetryPolicy;
}

export class LabelResolver {
    private readonly cache = new Map<string, string | null>();
    private readonly inFlight = new Map<string, Promise<string | null>>();
    private readonly language: string;
    private readonly maxEntries: number;
    private readonly pathPrefix: string;

    constructor(
        private readonly transport: OperationsMetadataTransport,
        private readonly options: LabelResolverOptions = {},
    ) {
        this.language = options.language ?? "en-US";
        this.maxEntries = Math.max(1, Math.floor(options.maxEntries ?? 2000));
        this.pathPrefix = options.pathPrefix ?? "Metadata/Labels";
    }

    /** Resolve a label id, returning cached/in-flight results without a duplicate request. */
    resolve(labelId: string, language: string = this.language): Promise<string | null> {
        const key = `${language}\u0000${labelId}`;
        if (this.cache.has(key)) return Promise.resolve(this.cache.get(key) ?? null);
        const existing = this.inFlight.get(key);
        if (existing) return existing;

        const request = this.fetch(labelId, language)
            .then((text) => {
                this.store(key, text);
                return text;
            })
            .catch(() => {
                this.store(key, null);
                return null;
            })
            .finally(() => {
                this.inFlight.delete(key);
            });
        this.inFlight.set(key, request);
        return request;
    }

    /** Cached value: `undefined` when never looked up, otherwise the resolved text or `null`. */
    getCached(labelId: string, language: string = this.language): string | null | undefined {
        const key = `${language}\u0000${labelId}`;
        return this.cache.has(key) ? (this.cache.get(key) ?? null) : undefined;
    }

    get size(): number {
        return this.cache.size;
    }

    clear(): void {
        this.cache.clear();
        this.inFlight.clear();
    }

    private async fetch(labelId: string, language: string): Promise<string | null> {
        const path = `${this.pathPrefix}(Id='${escapeODataString(labelId)}',Language='${escapeODataString(language)}')`;
        const response = await withGetRetry(() => this.transport.get(path, { accept: "application/json" }), this.options.retry);
        return extractLabel(response.body);
    }

    private store(key: string, text: string | null): void {
        this.cache.set(key, text);
        if (this.cache.size > this.maxEntries) {
            const oldest = this.cache.keys().next();
            if (!oldest.done) this.cache.delete(oldest.value);
        }
    }
}

function escapeODataString(value: string): string {
    return value.replace(/'/g, "''");
}

function extractLabel(body: unknown): string | null {
    if (typeof body === "string") return body.trim() === "" ? null : body;
    if (!body || typeof body !== "object") return null;
    const record = body as Record<string, unknown>;
    if (typeof record.value === "string") return record.value;
    if (Array.isArray(record.value)) {
        for (const entry of record.value) {
            const text = labelField(entry);
            if (text !== null) return text;
        }
        return null;
    }
    return labelField(record);
}

function labelField(value: unknown): string | null {
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    for (const key of ["LabelString", "Label", "Text", "value"]) {
        const candidate = record[key];
        if (typeof candidate === "string") return candidate;
    }
    return null;
}
