import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createParseEngine } from "@/infrastructure/workers/parseEngine";

const fixture = resolve(process.cwd(), "tests/fixtures/csdl/sample-metadata.xml");

describe("parse engine", () => {
    it("parses CSDL and builds an index, falling back in-process when workers are unavailable", async () => {
        const engine = createParseEngine();
        // jsdom has no Worker, so the engine must degrade to the in-process path.
        expect(engine.offThread).toBe(false);

        const outcome = await engine.parse(readFileSync(fixture, "utf8"));

        expect(outcome.graph.entityTypes.length).toBeGreaterThan(0);
        expect(outcome.graph.diagnostics.filter((diagnostic) => diagnostic.severity === "error")).toHaveLength(0);
        expect(outcome.index?.entries.length ?? 0).toBeGreaterThan(0);

        engine.dispose();
    });

    it("remains usable after dispose (falls back in-process)", async () => {
        const engine = createParseEngine();
        engine.dispose();

        const outcome = await engine.parse(readFileSync(fixture, "utf8"));

        expect(outcome.graph.entityTypes.length).toBeGreaterThan(0);
        engine.dispose();
    });
});
