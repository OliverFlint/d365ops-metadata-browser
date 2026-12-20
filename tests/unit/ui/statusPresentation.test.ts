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

    it("reports partial enrichment only when REST diagnostics are present", () => {
        expect(presentEnrichment([]).label).toBe("Optional");
        expect(presentEnrichment([{ source: "rest-metadata" }]).tone).toBe("warn");
        expect(presentEnrichment([{ source: "odata-csdl" }]).label).toBe("Optional");
    });
});
