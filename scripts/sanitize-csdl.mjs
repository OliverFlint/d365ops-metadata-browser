#!/usr/bin/env node
/**
 * WP0 capture sanitiser (design §11 WP0, §12.1).
 *
 * Strips XML comments from a captured document, scans for accidental secret/URL leakage, counts
 * the CSDL objects and writes a provenance stub. It deliberately does NOT rewrite schema content,
 * so the result stays faithful to the real environment; curated excerpts are a manual step.
 *
 * Usage:
 *   node scripts/sanitize-csdl.mjs --in <raw.xml> --out <clean.xml> [--provenance <p.md>] [--label "F&O sandbox"]
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { XMLParser } from "fast-xml-parser";

const KNOWN_URL_PREFIXES = [
    "http://docs.oasis-open.org",
    "https://docs.oasis-open.org",
    "http://www.w3.org",
    "https://www.w3.org",
    "http://schemas.microsoft.com",
    "https://schemas.microsoft.com",
    "http://xmlns.com",
    "https://xmlns.com",
];

const SECRET_PATTERNS = [
    { label: "bearer token", pattern: /Bearer\s+[A-Za-z0-9._-]{8,}/i },
    { label: "token/secret/key parameter", pattern: /(access_token|id_token|refresh_token|client_secret|api[_-]?key)/i },
    { label: "signed URL", pattern: /[?&]sig=/i },
    { label: "auth code", pattern: /[?&]code=/i },
    { label: "authorization header", pattern: /Authorization\s*:/i },
];

function fail(message, code = 1) {
    console.error(`[wp0] ${message}`);
    process.exit(code);
}

function parseArgs(argv) {
    const args = {};
    for (let index = 0; index < argv.length; index += 1) {
        const token = argv[index];
        if (!token.startsWith("--")) continue;
        const key = token.slice(2);
        const value = argv[index + 1];
        if (value === undefined || value.startsWith("--")) {
            args[key] = true;
        } else {
            args[key] = value;
            index += 1;
        }
    }
    return args;
}

function asArray(value) {
    if (value === undefined || value === null) return [];
    return Array.isArray(value) ? value : [value];
}

function countSchema(schema, counts) {
    for (const [name, value] of Object.entries(schema)) {
        if (name.startsWith("@_")) continue;
        const items = asArray(value);
        if (name === "EntityType") counts.entityTypes += items.length;
        else if (name === "ComplexType") counts.complexTypes += items.length;
        else if (name === "EnumType") counts.enumTypes += items.length;
        else if (name === "Action" || name === "Function") counts.operations += items.length;
        else if (name === "EntityContainer") {
            for (const container of items) {
                if (container && typeof container === "object") counts.entitySets += asArray(container.EntitySet).length;
            }
        }
    }
}

function countObjects(xml) {
    const counts = { entitySets: 0, entityTypes: 0, complexTypes: 0, enumTypes: 0, operations: 0, namespaces: 0 };
    try {
        const parser = new XMLParser({
            ignoreAttributes: false,
            attributeNamePrefix: "@_",
            removeNSPrefix: true,
            processEntities: false,
            ignoreDeclaration: true,
            parseTagValue: false,
            parseAttributeValue: false,
        });
        const parsed = parser.parse(xml);
        const edmx = parsed?.Edmx ?? parsed;
        const dataServices = edmx?.DataServices;
        for (const schema of asArray(dataServices?.Schema)) {
            if (schema && typeof schema === "object") {
                counts.namespaces += 1;
                countSchema(schema, counts);
            }
        }
    } catch (error) {
        console.warn(`[wp0] could not count objects: ${error instanceof Error ? error.message : String(error)}`);
    }
    return counts;
}

function scan(text) {
    const findings = [];
    for (const { label, pattern } of SECRET_PATTERNS) {
        if (pattern.test(text)) findings.push(`possible ${label}`);
    }
    const urls = text.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
    for (const url of new Set(urls)) {
        if (!KNOWN_URL_PREFIXES.some((prefix) => url.startsWith(prefix))) findings.push(`absolute URL: ${url}`);
    }
    return findings;
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    if (!args.in || !args.out) fail("Usage: sanitize-csdl.mjs --in <raw.xml> --out <clean.xml> [--provenance <p.md>] [--label \"F&O sandbox\"]");

    const raw = readFileSync(args.in, "utf8");
    if (/<!DOCTYPE/i.test(raw) || /<!ENTITY/i.test(raw)) {
        fail("Input declares a DOCTYPE or entity; do not use such a document as a fixture.", 2);
    }

    const cleaned = raw.replace(/<!--[\s\S]*?-->/g, "");
    const rawBytes = Buffer.byteLength(raw, "utf8");
    const cleanBytes = Buffer.byteLength(cleaned, "utf8");
    const counts = countObjects(cleaned);
    const findings = scan(raw);

    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, cleaned, "utf8");

    if (args.provenance) {
        const label = typeof args.label === "string" ? args.label : "capture";
        const provenance = [
            `# Fixture provenance: ${label}`,
            "",
            `| Property | Value |`,
            `| --- | --- |`,
            `| Fixture file | \`${basename(args.out)}\` |`,
            `| Source | PPTB Operations provider, \`GET /data/$metadata\` |`,
            `| Captured | ${new Date().toISOString().slice(0, 10)} (set the true capture date) |`,
            `| Environment | TODO (name, F&O version / PU) |`,
            `| Host / PPTB version | TODO |`,
            `| Tool version | TODO |`,
            `| Size (raw) | ${rawBytes.toLocaleString()} bytes |`,
            `| Size (sanitised) | ${cleanBytes.toLocaleString()} bytes |`,
            `| Sanitisation | XML comments removed; schema content unchanged |`,
            `| Redactions applied | TODO (hosts, tenant ids, renamed custom schema) |`,
            `| Namespaces | ${counts.namespaces} |`,
            `| Entity sets | ${counts.entitySets} |`,
            `| Entity types | ${counts.entityTypes} |`,
            `| Complex types | ${counts.complexTypes} |`,
            `| Enum types | ${counts.enumTypes} |`,
            `| Operations | ${counts.operations} |`,
            `| Review status | Pending owner review |`,
            `| Known limitations | TODO (excerpting, removed annotations) |`,
            "",
            "## Review checklist",
            "",
            "- [ ] No tokens, credentials, tenant/subscription ids or signed URLs remain.",
            "- [ ] Any absolute URLs above are expected (documentation/schema namespaces only).",
            "- [ ] Custom schema names may be committed (or rename them and note it above).",
            "- [ ] Fixture is placed under `tests/fixtures/` and `npm test` passes.",
            "",
        ].join("\n");
        mkdirSync(dirname(args.provenance), { recursive: true });
        writeFileSync(args.provenance, provenance, "utf8");
        console.log(`[wp0] provenance written: ${args.provenance}`);
    }

    console.log(`[wp0] sanitised: ${args.out}`);
    console.log(`[wp0] size: ${rawBytes.toLocaleString()} -> ${cleanBytes.toLocaleString()} bytes`);
    console.log(`[wp0] objects: ${JSON.stringify(counts)}`);
    if (findings.length > 0) {
        console.warn("[wp0] REVIEW REQUIRED — potential leakage:");
        for (const finding of findings) console.warn(`  - ${finding}`);
    } else {
        console.log("[wp0] no secret/URL patterns detected (still review manually).");
    }
}

main();
