#!/usr/bin/env node
/**
 * Large synthetic CSDL generator (offline stand-in for a real capture).
 *
 * Produces a deterministic Edmx 4.0 document with many entity sets/types so the parse and search
 * pipeline can be exercised (and timed) without an F&O environment. See docs/wp0-live-validation.md.
 *
 * Usage:
 *   node scripts/generate-large-fixture.mjs [--out <path>] [--sets <n>] [--props <n>]
 * Defaults: out=.wp0-captures/synthetic-large-metadata.xml, sets=1500, props=30.
 */

import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const NS = "Microsoft.Dynamics.DataEntities";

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

function fail(message) {
    console.error(`[wp0] ${message}`);
    process.exit(1);
}

function pad(value, width) {
    return String(value).padStart(width, "0");
}

function propertyTemplate(index) {
    const templates = [
        { type: "Edm.String", extra: ' MaxLength="100"' },
        { type: "Edm.Decimal", extra: ' Precision="32" Scale="variable"' },
        { type: "Edm.Int32", extra: "" },
        { type: "Edm.DateTimeOffset", extra: "" },
        { type: "Edm.Boolean", extra: "" },
        { type: "Edm.Guid", extra: "" },
        { type: `${NS}.NoYes`, extra: "" },
        { type: `${NS}.AddressBase`, extra: "" },
    ];
    return templates[index % templates.length];
}

function main() {
    const args = parseArgs(process.argv.slice(2));
    const out = typeof args.out === "string" ? args.out : ".wp0-captures/synthetic-large-metadata.xml";
    const sets = Number(args.sets ?? 1500);
    const props = Number(args.props ?? 30);
    if (!Number.isInteger(sets) || sets < 1) fail("--sets must be a positive integer.");
    if (!Number.isInteger(props) || props < 2) fail("--props must be an integer >= 2.");

    const lines = [];
    lines.push('<?xml version="1.0" encoding="utf-8"?>');
    lines.push('<edmx:Edmx Version="4.0" xmlns:edmx="http://docs.oasis-open.org/odata/ns/edmx">');
    lines.push("  <edmx:DataServices>");
    lines.push(`    <Schema Namespace="${NS}" Alias="D365" xmlns="http://docs.oasis-open.org/odata/ns/edm">`);

    lines.push('      <EnumType Name="NoYes" UnderlyingType="Edm.Int32">');
    lines.push('        <Member Name="No" Value="0" />');
    lines.push('        <Member Name="Yes" Value="1" />');
    lines.push("      </EnumType>");
    lines.push('      <EnumType Name="SalesStatus" UnderlyingType="Edm.Int32">');
    lines.push('        <Member Name="Backorder" Value="1" />');
    lines.push('        <Member Name="Delivered" Value="2" />');
    lines.push('        <Member Name="Invoiced" Value="3" />');
    lines.push("      </EnumType>");
    lines.push('      <ComplexType Name="AddressBase">');
    lines.push('        <Property Name="CountryRegionId" Type="Edm.String" MaxLength="10" />');
    lines.push('        <Property Name="Street" Type="Edm.String" MaxLength="250" />');
    lines.push('        <Property Name="ZipCode" Type="Edm.String" MaxLength="10" />');
    lines.push("      </ComplexType>");
    lines.push('      <ComplexType Name="MonetaryAmount">');
    lines.push('        <Property Name="Amount" Type="Edm.Decimal" Precision="32" Scale="variable" />');
    lines.push('        <Property Name="Currency" Type="Edm.String" MaxLength="3" />');
    lines.push("      </ComplexType>");

    for (let index = 1; index <= sets; index += 1) {
        const name = `Entity${pad(index, 5)}`;
        lines.push(`      <EntityType Name="${name}">`);
        lines.push("        <Key>");
        lines.push('          <PropertyRef Name="dataAreaId" />');
        lines.push('          <PropertyRef Name="Id" />');
        lines.push("        </Key>");
        lines.push('        <Property Name="dataAreaId" Type="Edm.String" Nullable="false" MaxLength="4" />');
        lines.push('        <Property Name="Id" Type="Edm.String" Nullable="false" MaxLength="40" />');
        for (let field = 1; field < props; field += 1) {
            const template = propertyTemplate(field);
            lines.push(`        <Property Name="Field${pad(field, 3)}" Type="${template.type}"${template.extra} />`);
        }
        const target = `Entity${pad(((index % sets) + 1), 5)}`;
        lines.push(`        <NavigationProperty Name="Related" Type="${NS}.${target}" Partner="BackReference" />`);
        lines.push("      </EntityType>");
    }

    lines.push('      <EntityContainer Name="Default">');
    for (let index = 1; index <= sets; index += 1) {
        const name = `Entity${pad(index, 5)}`;
        const target = `Entity${pad(((index % sets) + 1), 5)}`;
        lines.push(`        <EntitySet Name="${name}" EntityType="${NS}.${name}">`);
        lines.push(`          <NavigationPropertyBinding Path="Related" Target="${target}" />`);
        lines.push("        </EntitySet>");
    }
    lines.push("      </EntityContainer>");

    lines.push('      <Action Name="ProcessEntity00001" IsBound="true">');
    lines.push(`        <Parameter Name="bindingParameter" Type="${NS}.Entity00001" />`);
    lines.push('        <Parameter Name="message" Type="Edm.String" />');
    lines.push('        <ReturnType Type="Edm.Boolean" />');
    lines.push("      </Action>");
    lines.push('      <Function Name="FindEntity00001" IsBound="true" IsComposable="true">');
    lines.push(`        <Parameter Name="bindingParameter" Type="${NS}.Entity00001" />`);
    lines.push('        <Parameter Name="code" Type="Edm.String" Nullable="false" />');
    lines.push(`        <ReturnType Type="${NS}.Entity00001" />`);
    lines.push("      </Function>");

    lines.push("    </Schema>");
    lines.push("  </edmx:DataServices>");
    lines.push("</edmx:Edmx>");

    const content = lines.join("\n");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, content, "utf8");

    console.log(`[wp0] synthetic metadata written: ${out}`);
    console.log(`[wp0] size: ${statSync(out).size.toLocaleString()} bytes, entity sets: ${sets}, properties per type: ${props}`);
    console.log(`[wp0] next: $env:WP0_CAPTURE="${out}"; npm run wp0:smoke`);
}

main();
