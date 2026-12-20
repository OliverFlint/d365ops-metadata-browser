import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsdl } from "@/metadata/csdl/parseCsdl";

/**
 * WP0 live-capture smoke check (design §11 WP0, §12.1).
 *
 * Opt-in: set `WP0_CAPTURE` to a captured `$metadata` document and run `npm run wp0:smoke`.
 * It runs the real parser against the real document and prints a summary you can paste into the
 * WP0 evidence table. Skipped (and harmless) when the variable is not set.
 *
 * No capture yet? Run `npm run wp0:generate` to produce a large synthetic document first.
 */

const capturePath = process.env.WP0_CAPTURE;

const FATAL_CODES = new Set([
    "csdl-empty-document",
    "csdl-doctype-rejected",
    "csdl-invalid-xml",
    "csdl-missing-dataservices",
    "csdl-no-schemas",
]);

describe.skipIf(!capturePath)("WP0 live metadata capture", () => {
    it("parses a captured $metadata document without fatal diagnostics", () => {
        if (!capturePath) throw new Error("WP0_CAPTURE is not set.");
        if (!existsSync(capturePath)) {
            throw new Error(
                [
                    `WP0_CAPTURE is set to '${capturePath}' but no file exists there.`,
                    "Point it at a real capture of GET /data/$metadata (see docs/wp0-live-validation.md),",
                    "or run `npm run wp0:generate` to write a large synthetic document and use its path.",
                ].join("\n"),
            );
        }

        const xml = readFileSync(capturePath, "utf8");
        const started = performance.now();
        const { graph, diagnostics } = parseCsdl(xml, { source: "odata-csdl" });
        const parseDurationMs = Math.round(performance.now() - started);

        const fatal = diagnostics.filter((diagnostic) => FATAL_CODES.has(diagnostic.code));
        const warnings = diagnostics.filter((diagnostic) => diagnostic.severity === "warning");
        const infos = diagnostics.filter((diagnostic) => diagnostic.severity === "info");

        const summary = {
            file: capturePath,
            bytes: statSync(capturePath).size,
            parseDurationMs,
            namespaces: graph.namespaces.length,
            entitySets: graph.entitySets.length,
            entityTypes: graph.entityTypes.length,
            complexTypes: graph.complexTypes.length,
            enumTypes: graph.enumTypes.length,
            operations: graph.operations.length,
            fatalDiagnostics: fatal.map((diagnostic) => diagnostic.code),
            warnings: warnings.length,
            infos: infos.length,
        };
        console.log(`[wp0] capture summary:\n${JSON.stringify(summary, null, 2)}`);
        if (warnings.length > 0) {
            console.log(`[wp0] first warnings:\n${JSON.stringify(warnings.slice(0, 10), null, 2)}`);
        }

        expect(fatal, `Fatal parse diagnostics:\n${JSON.stringify(fatal, null, 2)}`).toEqual([]);
        expect(graph.entitySets.length + graph.entityTypes.length, "Expected at least one parsed object").toBeGreaterThan(0);
    });
});

describe.runIf(!capturePath)("WP0 live metadata capture (awaiting capture)", () => {
    it("skips until WP0_CAPTURE points at a captured $metadata file", () => {
        console.log(
            "[wp0] Not running: set WP0_CAPTURE=<path to captured $metadata> and run `npm run wp0:smoke`.\n" +
                "[wp0] No capture yet? `npm run wp0:generate` writes a large synthetic document for offline checks.\n" +
                "[wp0] See docs/wp0-live-validation.md.",
        );
        expect(true).toBe(true);
    });
});
