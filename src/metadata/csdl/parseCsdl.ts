import { emptyGraph } from "@/metadata/model";
import type { Diagnostic, MetadataGraph, MetadataSource } from "@/metadata/model";

/**
 * CSDL parser (design section 3). Pure and React/PPTB-free.
 *
 * Ownership: "Metadata Engine" workstream. This skeleton returns an empty graph and a
 * single warning so the application compiles and runs end-to-end before the parser lands.
 */

export interface ParseOptions {
    /** Source label attached to produced diagnostics. Defaults to `odata-csdl`. */
    source?: MetadataSource;
    /** Namespace aliases resolved from the Edmx wrapper, when the caller already knows them. */
    aliases?: Record<string, string>;
}

export interface ParseResult {
    graph: MetadataGraph;
    diagnostics: Diagnostic[];
}

export function parseCsdl(xml: string, options: ParseOptions = {}): ParseResult {
    const source = options.source ?? "odata-csdl";
    const graph = emptyGraph();
    const diagnostics: Diagnostic[] = [
        {
            severity: "warning",
            code: "csdl-parser-not-implemented",
            message: `CSDL parser is not implemented yet (received ${xml.length} characters).`,
            source,
        },
    ];
    graph.aliases = { ...(options.aliases ?? {}) };
    graph.diagnostics = diagnostics;
    return { graph, diagnostics };
}
