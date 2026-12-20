import { describe, expect, it } from "vitest";
import { presentEnrichment, presentStatus } from "@/app/statusPresentation";

describe("status presentation", () => {
    it("labels every load status with a non-colour symbol", () => {
        for (const status of ["idle", "loading", "ready", "stale", "error", "no-connection"] as const) {
            const presentation = presentStatus(status);
            expect(presentation.label.length).toBeGreaterThan(0);
            expect(presentation.symbol.length).toBeGreaterThan(0);
            expect(presentation.description.length).toBeGreaterThan(0);
        }
    });

    it("maps ready to the ok tone and stale to the warn tone", () => {
        expect(presentStatus("ready").tone).toBe("ok");
        expect(presentStatus("stale").tone).toBe("warn");
        expect(presentStatus("error").tone).toBe("error");
    });

    it("maps enrichment status to a labelled presentation", () => {
        expect(presentEnrichment("idle").label).toBe("Not attempted");
        expect(presentEnrichment("complete").label).toBe("Applied");
        expect(presentEnrichment("complete").tone).toBe("ok");
        expect(presentEnrichment("unavailable").label).toBe("Unavailable");
        expect(presentEnrichment("unavailable").tone).toBe("warn");
        expect(presentEnrichment("partial").label).toBe("Partial");
        expect(presentEnrichment("loading").label).toBe("Loading");
    });
});
