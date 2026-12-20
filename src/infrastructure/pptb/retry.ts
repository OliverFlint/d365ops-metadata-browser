import { classifyTransportError, isTransportError } from "./contract";

/**
 * Bounded backoff for safe GET requests (design section 8.2).
 *
 * The host only auto-retries a GET once after a 401, so this helper deliberately covers only
 * throttling (429), transient server (5xx) and connectivity failures, honouring `Retry-After`
 * when the host supplies it. It is never used for writes (this tool is read-only).
 */

export interface RetryPolicy {
    /** Total attempts including the first. Defaults to 3. */
    maxAttempts?: number;
    /** First backoff delay in milliseconds. Defaults to 500. */
    baseDelayMs?: number;
    /** Upper bound for any single delay. Defaults to 15_000. */
    maxDelayMs?: number;
    /** Clock, injectable for deterministic tests. Defaults to `Date.now`. */
    now?: () => number;
    /** Sleep, injectable for deterministic tests. Defaults to a `setTimeout` promise. */
    sleep?: (ms: number) => Promise<void>;
}

const RETRYABLE: ReadonlySet<string> = new Set(["throttled", "server", "network"]);

/** Parse the host's `Retry-After` value (seconds or HTTP-date) into milliseconds, if present. */
export function retryAfterMs(error: unknown, now: () => number = Date.now): number | null {
    const raw = isTransportError(error) ? error.retryAfter : (error as { retryAfter?: unknown } | null | undefined)?.retryAfter;
    if (raw === undefined || raw === null) return null;
    const text = String(raw).trim();
    if (!text) return null;
    const seconds = Number(text);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
    const date = Date.parse(text);
    if (!Number.isNaN(date)) {
        const delta = date - now();
        return delta > 0 ? delta : 0;
    }
    return null;
}

export async function withGetRetry<T>(operation: () => Promise<T>, policy: RetryPolicy = {}): Promise<T> {
    const maxAttempts = Math.max(1, Math.floor(policy.maxAttempts ?? 3));
    const baseDelayMs = Math.max(0, policy.baseDelayMs ?? 500);
    const maxDelayMs = Math.max(baseDelayMs, policy.maxDelayMs ?? 15_000);
    const now = policy.now ?? Date.now;
    const sleep = policy.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

    for (let attempt = 1; ; attempt += 1) {
        try {
            return await operation();
        } catch (error) {
            if (attempt >= maxAttempts || !RETRYABLE.has(classifyTransportError(error))) throw error;
            const suggested = retryAfterMs(error, now);
            const backoff = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
            await sleep(Math.min(maxDelayMs, suggested ?? backoff));
        }
    }
}
