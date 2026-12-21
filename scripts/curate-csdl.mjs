#!/usr/bin/env node
/**
 * Curate a small, faithful excerpt from a captured `$metadata` document.
 *
 * The full F&O document is ~54 MB, so a committed fixture must be reduced. This selects entity
 * sets, their entity types (which may live in a different Schema), the enum/complex types those
 * types reference, and one action and function. Blocks are copied verbatim (no re-serialisation),
 * so the excerpt stays faithful to the capture.
 *
 * Usage:
 *   node scripts/curate-csdl.mjs --in <raw.xml> --out <excerpt.xml>
 *        [--provenance <p.md>] [--label "F&O sandbox"] [--sets 3]
 *        [--prefer CustomersV3,CustomerGroups]
 */

import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";

function parseArgs(argv) {
    const args = {};
    for (let index = 0; index < argv.length; index += 1) {
        const token = argv[index];
        if (!token.startsWith("--")) continue;
        const key = token.slice(2);
        const value = argv[index + 1];
        if (value === undefined || value.startsWith("--")) args[key] = true;
        else {
            args[key] = value;
            index += 1;
        }
    }
    return args;
}

function fail(message, code = 1) {
    console.error(`[curate] ${message}`);
    process.exit(code);
}

/** Index of the next `<tag` (word boundary) at or after `from`, or -1. */
function nextOpen(text, tag, from) {
    const pattern = new RegExp(`<${tag}(?=[\\s/>])`, "g");
    pattern.lastIndex = from;
    const match = pattern.exec(text);
    return match ? match.index : -1;
}

/** Direct children of an element's inner text, each as its raw block. */
function scanChildren(inner) {
    const children = [];
    let cursor = 0;
    while (cursor < inner.length) {
        const lt = inner.indexOf("<", cursor);
        if (lt < 0) break;
        if (inner.startsWith("<!--", lt)) {
            const end = inner.indexOf("-->", lt);
            cursor = end < 0 ? inner.length : end + 3;
            continue;
        }
        if (inner.startsWith("<?", lt) || inner.startsWith("<!", lt)) {
            const end = inner.indexOf(">", lt);
            cursor = end < 0 ? inner.length : end + 1;
            continue;
        }
        const nameMatch = /^<([A-Za-z_][\w.:-]*)/.exec(inner.slice(lt, lt + 256));
        if (!nameMatch) {
            cursor = lt + 1;
            continue;
        }
        const tag = nameMatch[1];
        const gt = inner.indexOf(">", lt);
        if (gt < 0) break;
        if (inner[gt - 1] === "/") {
            children.push({ tag, block: inner.slice(lt, gt + 1) });
            cursor = gt + 1;
            continue;
        }
        const closeTag = `</${tag}`;
        let depth = 1;
        let scan = gt + 1;
        let end = -1;
        while (depth > 0) {
            const open = nextOpen(inner, tag, scan);
            const close = inner.indexOf(closeTag, scan);
            if (close < 0) {
                scan = inner.length;
                break;
            }
            if (open >= 0 && open < close) {
                depth += 1;
                scan = open + tag.length + 1;
            } else {
                depth -= 1;
                const closeEnd = inner.indexOf(">", close);
                scan = closeEnd < 0 ? inner.length : closeEnd + 1;
                if (depth === 0) end = scan;
            }
        }
        if (end < 0) break;
        children.push({ tag, block: inner.slice(lt, end) });
        cursor = end;
    }
    return children;
}

function attribute(block, name) {
    const match = new RegExp(`${name}="([^"]*)"`).exec(block.slice(0, 512));
    return match ? match[1] : undefined;
}

function innerOf(block) {
    const firstGt = block.indexOf(">");
    const lastLt = block.lastIndexOf("</");
    return firstGt < 0 || lastLt < 0 ? "" : block.slice(firstGt + 1, lastLt);
}

function localName(qualified) {
    return qualified.slice(qualified.lastIndexOf(".") + 1);
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    if (!args.in || !args.out) fail('Usage: curate-csdl.mjs --in <raw.xml> --out <excerpt.xml> [--provenance <p.md>] [--label "F&O sandbox"] [--sets 3] [--prefer A,B]');

    const raw = readFileSync(args.in, "utf8");
    if (/<!DOCTYPE/i.test(raw) || /<!ENTITY/i.test(raw)) fail("Input declares a DOCTYPE or entity; refusing to use it as a fixture.", 2);

    const setCount = Number(args.sets ?? 3);
    const preferred = typeof args.prefer === "string" ? args.prefer.split(",").map((value) => value.trim()).filter(Boolean) : [];

    const edmxOpen = /<edmx:Edmx[^>]*>/.exec(raw)?.[0];
    const edmxBlock = scanChildren(raw).find((child) => child.tag === "edmx:Edmx")?.block;
    if (!edmxOpen || !edmxBlock) fail("No <edmx:Edmx> element found.");

    const dataServices = scanChildren(innerOf(edmxBlock)).find((child) => child.tag === "edmx:DataServices");
    if (!dataServices) fail("No <edmx:DataServices> element found.");

    // Each Schema keeps its own open tag so blocks can be grouped back to their namespace.
    const schemas = scanChildren(innerOf(dataServices.block))
        .filter((child) => child.tag === "Schema")
        .map((schema) => ({
            open: /^<Schema[^>]*>/.exec(schema.block)?.[0] ?? "<Schema>",
            namespace: attribute(schema.block, "Namespace") ?? "",
            children: scanChildren(innerOf(schema.block)),
        }));
    if (schemas.length === 0) fail("No <Schema> elements found.");

    const tagged = (tag) =>
        schemas.flatMap((schema) => schema.children.filter((child) => child.tag === tag).map((child) => ({ ...child, schema })));

    const containers = schemas.flatMap((schema) =>
        schema.children.filter((child) => child.tag === "EntityContainer").map((container) => ({ ...container, schema })),
    );
    const entitySets = containers.flatMap((container) =>
        scanChildren(innerOf(container.block))
            .filter((child) => child.tag === "EntitySet")
            .map((child) => ({ ...child, schema: container.schema, container })),
    );
    const entityTypes = tagged("EntityType");
    const enumTypes = tagged("EnumType");
    const complexTypes = tagged("ComplexType");
    const operations = [...tagged("Action").slice(0, 1), ...tagged("Function").slice(0, 1)];

    // Entity sets: preferred names first, then the rest, up to the limit.
    const chosenSetNames = [];
    const byName = (name) => entitySets.find((set) => attribute(set.block, "Name") === name);
    for (const name of [...preferred, ...entitySets.map((set) => attribute(set.block, "Name") ?? "")]) {
        if (chosenSetNames.length >= setCount) break;
        if (name && !chosenSetNames.includes(name) && byName(name)) chosenSetNames.push(name);
    }
    const chosenSets = chosenSetNames.map(byName).filter(Boolean);
    if (chosenSets.length === 0) fail("No entity sets were selected; check --sets/--prefer.");

    const chosenTypeNames = new Set(chosenSets.map((set) => localName(attribute(set.block, "EntityType") ?? "")));
    const chosenTypes = entityTypes.filter((type) => chosenTypeNames.has(attribute(type.block, "Name") ?? ""));

    // Local enum/complex types referenced by the selected types (one level).
    const referenced = new Set();
    for (const type of chosenTypes) {
        for (const match of type.block.matchAll(/Type="([^"]+)"/g)) {
            const qualified = match[1].replace(/^Collection\(/, "").replace(/\)$/, "");
            if (!qualified.startsWith("Edm.")) referenced.add(localName(qualified));
        }
    }
    const chosenEnums = enumTypes.filter((type) => referenced.has(attribute(type.block, "Name") ?? ""));
    const chosenComplex = complexTypes.filter((type) => referenced.has(attribute(type.block, "Name") ?? ""));

    // Group selected blocks by their source schema and emit one Schema per namespace.
    const groups = new Map();
    const addBlock = (entry) => {
        if (!groups.has(entry.schema)) groups.set(entry.schema, []);
        groups.get(entry.schema).push(entry.block);
    };
    for (const entry of [...chosenTypes, ...chosenEnums, ...chosenComplex, ...operations]) addBlock(entry);

    const emitted = [];
    for (const schema of schemas) {
        const blocks = [...(groups.get(schema) ?? [])];
        const sets = chosenSets.filter((set) => set.schema === schema);
        if (sets.length > 0) {
            const container = sets[0].container;
            const containerOpen = /^<EntityContainer[^>]*>/.exec(container.block)?.[0] ?? '<EntityContainer Name="Default">';
            blocks.push(containerOpen, ...sets.map((set) => set.block), "</EntityContainer>");
        }
        if (blocks.length === 0) continue;
        emitted.push(`    ${schema.open}\n${blocks.map((block) => `      ${block.trim()}`).join("\n")}\n    </Schema>`);
    }
    if (emitted.length === 0) fail("Nothing was selected.");

    const names = (entries) => entries.map((entry) => attribute(entry.block, "Name")).join(", ") || "none";
    const content = [
        '<?xml version="1.0" encoding="utf-8"?>',
        "<!--",
        "  Sanitised excerpt curated from a real Dynamics 365 F&O $metadata capture.",
        "  Object blocks are copied verbatim; only the selection is reduced.",
        `  Entity sets: ${chosenSetNames.join(", ")}`,
        `  Entity types: ${names(chosenTypes)}`,
        `  Enum types: ${names(chosenEnums)}`,
        `  Complex types: ${names(chosenComplex)}`,
        `  Operations: ${names(operations)}`,
        "-->",
        edmxOpen,
        "  <edmx:DataServices>",
        ...emitted,
        "  </edmx:DataServices>",
        "</edmx:Edmx>",
        "",
    ].join("\n");

    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, content, "utf8");

    if (args.provenance) {
        const label = typeof args.label === "string" ? args.label : "capture";
        const provenance = [
            `# Fixture provenance: ${label}`,
            "",
            "| Property | Value |",
            "| --- | --- |",
            `| Fixture file | \`${basename(args.out)}\` |`,
            "| Source | PPTB Operations provider, `GET /data/$metadata` |",
            `| Captured | ${new Date().toISOString().slice(0, 10)} (set the true capture date) |`,
            "| Environment | TODO (name, F&O version / PU) |",
            "| Host / PPTB version | TODO |",
            `| Size (capture) | ${statSync(args.in).size.toLocaleString()} bytes |`,
            `| Size (excerpt) | ${statSync(args.out).size.toLocaleString()} bytes |`,
            "| Reduction | Selected objects copied verbatim; other schema content omitted |",
            "| Redactions applied | None required (CSDL carries no environment identifiers or record data); review before committing |",
            `| Entity sets | ${chosenSetNames.join(", ")} |`,
            `| Entity types | ${names(chosenTypes)} |`,
            `| Enum types | ${names(chosenEnums)} |`,
            `| Complex types | ${names(chosenComplex)} |`,
            `| Operations | ${names(operations)} |`,
            "| Review status | Pending owner review |",
            "| Known limitations | Curated subset; entity sets whose navigation targets were omitted will report unresolved references |",
            "",
            "## Review checklist",
            "",
            "- [ ] No tokens, credentials, tenant/subscription ids or signed URLs are present.",
            "- [ ] The excerpt contains metadata only (no business record data).",
            "- [ ] Object names may be committed (or rename them and note it above).",
            "- [ ] `npm test` passes with the excerpt in place.",
            "",
        ].join("\n");
        mkdirSync(dirname(args.provenance), { recursive: true });
        writeFileSync(args.provenance, provenance, "utf8");
        console.log(`[curate] provenance written: ${args.provenance}`);
    }

    console.log(`[curate] excerpt written: ${args.out} (${statSync(args.out).size.toLocaleString()} bytes)`);
    console.log(`[curate] entity sets: ${chosenSetNames.join(", ")}`);
    console.log(`[curate] entity types: ${names(chosenTypes)}`);
    console.log(`[curate] enums: ${names(chosenEnums)}`);
    console.log(`[curate] complex: ${names(chosenComplex)}`);
    console.log(`[curate] operations: ${names(operations)}`);
}

main();
