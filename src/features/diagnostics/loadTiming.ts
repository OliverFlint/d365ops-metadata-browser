import { useEffect, useRef, useState } from "react";
import type { LoadStatus } from "@/state/store";

export interface LoadTimings {
    /** Wall-clock duration of the last completed load, in milliseconds. */
    durationMs: number | null;
    /** When the last completed load finished. */
    completedAt: string | null;
}

/**
 * Feature-local load timing (design section 4.2 "Diagnostics"). The store does not track
 * durations, so the UI measures them from load-status transitions without editing `src/state`.
 */
export function useLoadTimings(status: LoadStatus): LoadTimings {
    const startedAt = useRef<number | null>(null);
    const [timings, setTimings] = useState<LoadTimings>({ durationMs: null, completedAt: null });

    useEffect(() => {
        if (status === "loading") {
            startedAt.current = now();
        } else if (status === "ready" || status === "stale" || status === "error") {
            if (startedAt.current !== null) {
                setTimings({ durationMs: Math.round(now() - startedAt.current), completedAt: new Date().toISOString() });
                startedAt.current = null;
            }
        }
    }, [status]);

    return timings;
}

function now(): number {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
}
