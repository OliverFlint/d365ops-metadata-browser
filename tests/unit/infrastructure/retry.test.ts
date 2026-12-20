import { describe, expect, it, vi } from "vitest";
import { TransportError, retryAfterMs, withGetRetry } from "@/infrastructure/pptb";

describe("retryAfterMs", () => {
    it("parses a numeric seconds value", () => {
        expect(retryAfterMs(new TransportError("x", { retryAfter: "12" }))).toBe(12000);
        expect(retryAfterMs(new TransportError("x", { retryAfter: "0" }))).toBe(0);
    });

    it("parses an HTTP-date value relative to the supplied clock", () => {
        const now = () => Date.parse("2026-12-20T00:00:00Z");
        expect(retryAfterMs(new TransportError("x", { retryAfter: "Sun, 20 Dec 2026 00:00:30 GMT" }), now)).toBe(30000);
    });

    it("returns null when no usable value is present", () => {
        expect(retryAfterMs(new TransportError("x"))).toBeNull();
        expect(retryAfterMs(new TransportError("x", { retryAfter: "later" }))).toBeNull();
        expect(retryAfterMs(new Error("boom"))).toBeNull();
    });
});

describe("withGetRetry", () => {
    it("retries throttled requests honouring Retry-After", async () => {
        const sleep = vi.fn(async () => undefined);
        let attempt = 0;
        const result = await withGetRetry(
            async () => {
                attempt += 1;
                if (attempt < 3) throw new TransportError("throttled", { status: 429, retryAfter: "2" });
                return "ok";
            },
            { sleep },
        );
        expect(result).toBe("ok");
        expect(attempt).toBe(3);
        expect(sleep).toHaveBeenCalledTimes(2);
        expect(sleep).toHaveBeenNthCalledWith(1, 2000);
    });

    it("uses exponential backoff when no Retry-After is supplied", async () => {
        const sleep = vi.fn(async () => undefined);
        let attempt = 0;
        await withGetRetry(
            async () => {
                attempt += 1;
                if (attempt < 3) throw new TransportError("server", { status: 503 });
                return "ok";
            },
            { sleep, baseDelayMs: 100 },
        );
        expect(sleep).toHaveBeenNthCalledWith(1, 100);
        expect(sleep).toHaveBeenNthCalledWith(2, 200);
    });

    it("stops after the bounded number of attempts", async () => {
        const sleep = vi.fn(async () => undefined);
        let attempt = 0;
        await expect(
            withGetRetry(
                async () => {
                    attempt += 1;
                    throw new TransportError("throttled", { status: 429 });
                },
                { sleep, maxAttempts: 2 },
            ),
        ).rejects.toBeInstanceOf(TransportError);
        expect(attempt).toBe(2);
        expect(sleep).toHaveBeenCalledTimes(1);
    });

    it("does not retry authorisation or not-found failures", async () => {
        const sleep = vi.fn(async () => undefined);
        const forbidden = vi.fn(async () => {
            throw new TransportError("forbidden", { status: 403 });
        });
        await expect(withGetRetry(forbidden, { sleep })).rejects.toMatchObject({ status: 403 });
        expect(forbidden).toHaveBeenCalledTimes(1);
        expect(sleep).not.toHaveBeenCalled();
    });

    it("caps the delay at the configured maximum", async () => {
        const sleep = vi.fn(async () => undefined);
        let attempt = 0;
        await withGetRetry(
            async () => {
                attempt += 1;
                if (attempt < 2) throw new TransportError("throttled", { status: 429, retryAfter: "600" });
                return "ok";
            },
            { sleep, maxDelayMs: 5000 },
        );
        expect(sleep).toHaveBeenNthCalledWith(1, 5000);
    });
});
