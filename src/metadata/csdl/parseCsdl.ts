import { emptyGraph, entitySetId, nodeId } from "@/metadata/model";
import type {
    Annotation,
    ComplexTypeMetadata,
    Diagnostic,
    EntitySetMetadata,
    EntityTypeMetadata,
    EnumMember,
    EnumTypeMetadata,
    MetadataGraph,
    MetadataSource,
    NavigationBinding,
    NavigationMetadata,
    OperationMetadata,
    OperationParameter,
    PropertyMetadata,
    Provenance,
    TypeReference,
} from "@/metadata/model";
import { parseAnnotations } from "./annotations";
import { formatTypeReference, parseTypeReference, resolveQualifiedName, type TypeReferenceContext } from "./typeReference";
import { attr, boolAttr, childEntries, getChild, getChildren, parseXmlDocument, type XmlNode } from "./xml";

/**
 * CSDL parser (design section 3). Pure and React/PPTB-free.
 *
 * Parses an Edmx 4.0 document into the normalised metadata graph: multiple schemas and
 * namespace aliases, entity types (declared and inherited keys/properties), entity sets,
 * complex and enum types, and bound/unbound actions and functions with overload signatures.
 * Unresolved references, unknown annotations and invalid XML produce diagnostics; the parser
 * never throws for recoverable issues and keeps unaffected objects.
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

interface SchemaContext {
    namespace: string;
    alias?: string;
    node: XmlNode;
}

interface ParserState {
    source: MetadataSource;
    aliases: Record<string, string>;
    diagnostics: Diagnostic[];
    unknownTerms: Set<string>;
    declaredTypes: Set<string>;
}

export function parseCsdl(xml: string, options: ParseOptions = {}): ParseResult {
    const source = options.source ?? "odata-csdl";
    const graph = emptyGraph();
    const state: ParserState = {
        source,
        aliases: { ...(options.aliases ?? {}) },
        diagnostics: [],
        unknownTerms: new Set(),
        declaredTypes: new Set(),
    };

    const xmlResult = parseXmlDocument(xml, source);
    state.diagnostics.push(...xmlResult.diagnostics);
    const root = xmlResult.root;
    if (!root) return finalise(graph, state);

    const edmx = getChild(root, "Edmx") ?? root;
    collectReferenceAliases(edmx, state);

    const dataServices = getChild(edmx, "DataServices");
    if (!dataServices) {
        state.diagnostics.push({
            severity: "error",
            code: "csdl-missing-dataservices",
            message: "The Edmx document does not contain a DataServices element.",
            source,
        });
        return finalise(graph, state);
    }

    const schemas: SchemaContext[] = [];
    for (const schemaNode of getChildren(dataServices, "Schema")) {
        const namespace = attr(schemaNode, "Namespace");
        if (!namespace) {
            state.diagnostics.push({
                severity: "warning",
                code: "csdl-schema-missing-namespace",
                message: "A Schema element without a Namespace attribute was skipped.",
                source,
            });
            continue;
        }
        const alias = attr(schemaNode, "Alias");
        if (alias) state.aliases[alias] = namespace;
        schemas.push({ namespace, alias, node: schemaNode });
    }
    if (schemas.length === 0) {
        state.diagnostics.push({
            severity: "warning",
            code: "csdl-no-schemas",
            message: "The Edmx document contains no usable Schema elements.",
            source,
        });
        return finalise(graph, state);
    }
    graph.namespaces = schemas.map((schema) => schema.namespace);

    collectDeclaredTypes(schemas, state);

    const pendingAnnotations: Array<{ target: string; annotations: Annotation[] }> = [];
    for (const schema of schemas) {
        const context = contextFor(schema, state);
        for (const { name, node } of childEntries(schema.node)) {
            switch (name) {
                case "EntityType":
                    graph.entityTypes.push(buildEntityType(schema, node, context, state));
                    break;
                case "ComplexType":
                    graph.complexTypes.push(buildComplexType(schema, node, context, state));
                    break;
                case "EnumType":
                    graph.enumTypes.push(buildEnumType(schema, node, context, state));
                    break;
                case "Action":
                    graph.operations.push(buildOperation(schema, node, "action", context, state));
                    break;
                case "Function":
                    graph.operations.push(buildOperation(schema, node, "function", context, state));
                    break;
                case "EntityContainer":
                    graph.entitySets.push(...buildContainer(schema, node, context, state));
                    break;
                case "Annotations": {
                    const target = attr(node, "Target");
                    if (target) pendingAnnotations.push({ target, annotations: readAnnotations(node, state) });
                    break;
                }
                default:
                    break;
            }
        }
    }

    resolveInheritance(graph, state);
    attachTargetedAnnotations(graph, pendingAnnotations, state);
    checkReferences(graph, state);
    emitUnknownTermDiagnostics(state);

    return finalise(graph, state);
}

function finalise(graph: MetadataGraph, state: ParserState): ParseResult {
    graph.aliases = { ...state.aliases };
    graph.diagnostics = state.diagnostics;
    return { graph, diagnostics: state.diagnostics };
}

function contextFor(schema: SchemaContext, state: ParserState): TypeReferenceContext {
    return { aliases: state.aliases, namespace: schema.namespace };
}

function collectReferenceAliases(edmx: XmlNode, state: ParserState): void {
    for (const reference of getChildren(edmx, "Reference")) {
        const includes = getChildren(reference, "Include");
        for (const include of includes) {
            const namespace = attr(include, "Namespace");
            const alias = attr(include, "Alias");
            if (namespace && alias) state.aliases[alias] = namespace;
        }
        if (includes.length > 0) {
            state.diagnostics.push({
                severity: "info",
                code: "csdl-external-reference-not-resolved",
                message: `External reference '${attr(reference, "Uri") ?? "(no Uri)"}' is recorded for aliases only and is not resolved over the network.`,
                source: state.source,
            });
        }
    }
}

function collectDeclaredTypes(schemas: SchemaContext[], state: ParserState): void {
    for (const schema of schemas) {
        for (const { name, node } of childEntries(schema.node)) {
            if (name === "EntityType" || name === "ComplexType" || name === "EnumType" || name === "TypeDefinition") {
                const typeName = attr(node, "Name");
                if (typeName) state.declaredTypes.add(`${schema.namespace}.${typeName}`);
            }
        }
    }
}

function readAnnotations(node: XmlNode, state: ParserState): Annotation[] {
    const parsed = parseAnnotations(node, state.source);
    for (const term of parsed.unknownTerms) state.unknownTerms.add(term);
    for (const raw of parsed.malformed) {
        state.diagnostics.push({
            severity: "warning",
            code: "csdl-invalid-annotation",
            message: "An annotation without a Term attribute was ignored.",
            source: state.source,
            detail: raw,
        });
    }
    return parsed.annotations;
}

function buildEntityType(schema: SchemaContext, node: XmlNode, context: TypeReferenceContext, state: ParserState): EntityTypeMetadata {
    const name = attr(node, "Name") ?? "";
    const qualifiedName = `${schema.namespace}.${name}`;
    const baseTypeRaw = attr(node, "BaseType");
    const declaredKeys = getChildren(getChild(node, "Key") ?? {}, "PropertyRef")
        .map((propertyRef) => attr(propertyRef, "Name"))
        .filter((value): value is string => typeof value === "string" && value.length > 0);
    return {
        id: nodeId("entityType", qualifiedName),
        kind: "entityType",
        name,
        qualifiedName,
        namespace: schema.namespace,
        annotations: readAnnotations(node, state),
        provenance: [state.source],
        baseType: baseTypeRaw ? resolveQualifiedName(baseTypeRaw, context) : undefined,
        abstract: boolAttr(node, "Abstract"),
        openType: boolAttr(node, "OpenType"),
        declaredKeys,
        effectiveKeys: [...declaredKeys],
        properties: getChildren(node, "Property").map((property) => buildProperty(property, qualifiedName, context, state)),
        navigationProperties: getChildren(node, "NavigationProperty").map((navigation) => buildNavigation(navigation, context, state)),
    };
}

function buildComplexType(schema: SchemaContext, node: XmlNode, context: TypeReferenceContext, state: ParserState): ComplexTypeMetadata {
    const name = attr(node, "Name") ?? "";
    const qualifiedName = `${schema.namespace}.${name}`;
    const baseTypeRaw = attr(node, "BaseType");
    return {
        id: nodeId("complexType", qualifiedName),
        kind: "complexType",
        name,
        qualifiedName,
        namespace: schema.namespace,
        annotations: readAnnotations(node, state),
        provenance: [state.source],
        baseType: baseTypeRaw ? resolveQualifiedName(baseTypeRaw, context) : undefined,
        abstract: boolAttr(node, "Abstract"),
        properties: getChildren(node, "Property").map((property) => buildProperty(property, qualifiedName, context, state)),
        navigationProperties: getChildren(node, "NavigationProperty").map((navigation) => buildNavigation(navigation, context, state)),
    };
}

function buildEnumType(schema: SchemaContext, node: XmlNode, context: TypeReferenceContext, state: ParserState): EnumTypeMetadata {
    const name = attr(node, "Name") ?? "";
    const qualifiedName = `${schema.namespace}.${name}`;
    const underlyingRaw = attr(node, "UnderlyingType");
    const members: EnumMember[] = getChildren(node, "Member").map((member) => ({
        name: attr(member, "Name") ?? "",
        value: normaliseEnumValue(attr(member, "Value")),
        annotations: readAnnotations(member, state),
    }));
    return {
        id: nodeId("enumType", qualifiedName),
        kind: "enumType",
        name,
        qualifiedName,
        namespace: schema.namespace,
        annotations: readAnnotations(node, state),
        provenance: [state.source],
        underlyingType: underlyingRaw ? resolveQualifiedName(underlyingRaw, context) : undefined,
        isFlags: boolAttr(node, "IsFlags") ?? false,
        members,
    };
}

function buildOperation(
    schema: SchemaContext,
    node: XmlNode,
    kind: "action" | "function",
    context: TypeReferenceContext,
    state: ParserState,
): OperationMetadata {
    const name = attr(node, "Name") ?? "";
    const qualifiedName = `${schema.namespace}.${name}`;
    const isBound = boolAttr(node, "IsBound") ?? false;
    const parameters: OperationParameter[] = getChildren(node, "Parameter").map((parameter) => ({
        name: attr(parameter, "Name") ?? "",
        type: parseTypeReference(attr(parameter, "Type"), context) ?? { qualifiedName: "", isCollection: false },
        nullable: boolAttr(parameter, "Nullable") ?? true,
    }));
    let bindingType: TypeReference | undefined;
    if (isBound && parameters.length > 0) {
        bindingType = parameters[0].type;
        parameters[0].bindingType = parameters[0].type;
    }
    const returnNode = getChild(node, "ReturnType");
    const returnType = returnNode ? parseTypeReference(attr(returnNode, "Type"), context) : undefined;
    const overloadKey = `(${parameters.map((parameter) => formatTypeReference(parameter.type)).join(",")})`;

    const operation: OperationMetadata = {
        id: nodeId(kind, qualifiedName, overloadKey),
        kind,
        name,
        qualifiedName,
        namespace: schema.namespace,
        annotations: readAnnotations(node, state),
        provenance: [state.source],
        isBound,
        parameters,
        overloadKey,
    };
    const isComposable = boolAttr(node, "IsComposable");
    if (isComposable !== undefined) operation.isComposable = isComposable;
    if (bindingType) operation.bindingType = bindingType;
    if (returnType) operation.returnType = returnType;
    return operation;
}

function buildContainer(schema: SchemaContext, node: XmlNode, context: TypeReferenceContext, state: ParserState): EntitySetMetadata[] {
    const containerName = attr(node, "Name") ?? "";
    const sets: EntitySetMetadata[] = [];
    for (const setNode of getChildren(node, "EntitySet")) {
        const name = attr(setNode, "Name") ?? "";
        const entityTypeRaw = attr(setNode, "EntityType");
        const navigationBindings: NavigationBinding[] = getChildren(setNode, "NavigationPropertyBinding").map((binding) => ({
            path: attr(binding, "Path") ?? "",
            target: attr(binding, "Target") ?? "",
        }));
        sets.push({
            id: entitySetId(containerName, name),
            kind: "entitySet",
            name,
            qualifiedName: `${containerName}.${name}`,
            namespace: schema.namespace,
            annotations: readAnnotations(setNode, state),
            provenance: [state.source],
            containerName,
            entityType: entityTypeRaw ? resolveQualifiedName(entityTypeRaw, context) : "",
            relativeEndpoint: name,
            navigationBindings,
        });
    }
    return sets;
}

function buildProperty(node: XmlNode, ownerQualifiedName: string, context: TypeReferenceContext, state: ParserState): PropertyMetadata {
    const name = attr(node, "Name") ?? "";
    const type = parseTypeReference(attr(node, "Type"), context);
    if (!type) {
        state.diagnostics.push({
            severity: "warning",
            code: "csdl-property-missing-type",
            message: `Property '${ownerQualifiedName}.${name}' has no Type attribute.`,
            source: state.source,
        });
    }
    return {
        name,
        type: type ?? { qualifiedName: "", isCollection: false },
        nullable: boolAttr(node, "Nullable") ?? true,
        maxLength: parseMaxLength(attr(node, "MaxLength")),
        precision: parseInteger(attr(node, "Precision")),
        scale: parseScale(attr(node, "Scale")),
        declaredIn: ownerQualifiedName,
        annotations: readAnnotations(node, state),
        provenance: [{ source: state.source }],
    };
}

function buildNavigation(node: XmlNode, context: TypeReferenceContext, state: ParserState): NavigationMetadata {
    const type = parseTypeReference(attr(node, "Type"), context);
    return {
        name: attr(node, "Name") ?? "",
        target: type ?? { qualifiedName: "", isCollection: false },
        referentialConstraints: getChildren(node, "ReferentialConstraint").map((constraint) => ({
            property: attr(constraint, "Property") ?? "",
            referencedProperty: attr(constraint, "ReferencedProperty") ?? "",
        })),
        partner: attr(node, "Partner"),
        nullable: boolAttr(node, "Nullable") ?? true,
        containsTarget: boolAttr(node, "ContainsTarget"),
        annotations: readAnnotations(node, state),
        provenance: [{ source: state.source }],
    };
}

function parseMaxLength(raw: string | undefined): number | "max" | undefined {
    if (raw === undefined) return undefined;
    if (raw.toLowerCase() === "max") return "max";
    const value = Number(raw);
    return Number.isFinite(value) ? value : undefined;
}

function parseInteger(raw: string | undefined): number | undefined {
    if (raw === undefined) return undefined;
    const value = Number(raw);
    return Number.isInteger(value) ? value : undefined;
}

function parseScale(raw: string | undefined): number | string | undefined {
    if (raw === undefined) return undefined;
    const trimmed = raw.trim();
    const value = Number(trimmed);
    return trimmed.length > 0 && Number.isFinite(value) ? value : raw;
}

function normaliseEnumValue(raw: string | undefined): string | number {
    if (raw === undefined) return "";
    return /^-?\d+$/.test(raw) ? Number(raw) : raw;
}

function resolveInheritance(graph: MetadataGraph, state: ParserState): void {
    const byName = new Map<string, EntityTypeMetadata | ComplexTypeMetadata>();
    for (const type of graph.entityTypes) byName.set(type.qualifiedName, type);
    for (const type of graph.complexTypes) byName.set(type.qualifiedName, type);

    const resolved = new Set<string>();
    const resolving = new Set<string>();

    const resolve = (type: EntityTypeMetadata | ComplexTypeMetadata): void => {
        if (resolved.has(type.qualifiedName)) return;
        if (resolving.has(type.qualifiedName)) {
            state.diagnostics.push({
                severity: "warning",
                code: "csdl-inheritance-cycle",
                message: `Inheritance cycle detected at '${type.qualifiedName}'.`,
                source: state.source,
            });
            resolved.add(type.qualifiedName);
            return;
        }
        resolving.add(type.qualifiedName);
        const base = type.baseType ? byName.get(type.baseType) : undefined;
        if (type.baseType && !base) {
            state.diagnostics.push({
                severity: "warning",
                code: "csdl-unresolved-base-type",
                message: `Base type '${type.baseType}' of '${type.qualifiedName}' was not found in the document.`,
                source: state.source,
            });
        }
        if (base) {
            resolve(base);
            type.properties = mergeMembers(base.properties, type.properties);
            type.navigationProperties = mergeMembers(base.navigationProperties, type.navigationProperties);
            if (type.kind === "entityType" && base.kind === "entityType") {
                type.effectiveKeys = dedupe([...base.effectiveKeys, ...type.declaredKeys]);
            }
        }
        resolving.delete(type.qualifiedName);
        resolved.add(type.qualifiedName);
    };

    for (const type of [...graph.entityTypes, ...graph.complexTypes]) resolve(type);
}

function mergeMembers<T extends { name: string; provenance: Provenance[] }>(base: T[], own: T[]): T[] {
    const merged: T[] = base.map(
        (member) =>
            ({
                ...member,
                provenance: member.provenance.map((entry) => ({ ...entry, inherited: true })),
            }) as T,
    );
    for (const member of own) {
        const index = merged.findIndex((existing) => existing.name === member.name);
        if (index >= 0) merged[index] = member;
        else merged.push(member);
    }
    return merged;
}

function dedupe(values: string[]): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const value of values) {
        if (!seen.has(value)) {
            seen.add(value);
            result.push(value);
        }
    }
    return result;
}

function attachTargetedAnnotations(
    graph: MetadataGraph,
    pending: Array<{ target: string; annotations: Annotation[] }>,
    state: ParserState,
): void {
    if (pending.length === 0) return;
    const objects = [...graph.entityTypes, ...graph.complexTypes, ...graph.enumTypes, ...graph.operations, ...graph.entitySets];
    for (const { target, annotations } of pending) {
        const base = target.split("/")[0].split("(")[0];
        const match =
            objects.find((object) => object.qualifiedName === base || object.qualifiedName === target) ??
            graph.entitySets.find((set) => target.endsWith(`/${set.name}`) && target.includes(set.containerName));
        if (match) match.annotations.push(...annotations);
        else {
            state.diagnostics.push({
                severity: "info",
                code: "csdl-unresolved-annotation-target",
                message: `Annotations target '${target}' did not match a parsed object.`,
                source: state.source,
            });
        }
    }
}

function checkReferences(graph: MetadataGraph, state: ParserState): void {
    const localNamespaces = new Set(graph.namespaces);
    const reported = new Set<string>();
    const check = (qualifiedName: string | undefined): void => {
        if (!qualifiedName || qualifiedName.startsWith("Edm.")) return;
        const dot = qualifiedName.lastIndexOf(".");
        if (dot < 0) return;
        if (!localNamespaces.has(qualifiedName.slice(0, dot))) return;
        if (state.declaredTypes.has(qualifiedName) || reported.has(qualifiedName)) return;
        reported.add(qualifiedName);
        state.diagnostics.push({
            severity: "warning",
            code: "csdl-unresolved-reference",
            message: `Reference to '${qualifiedName}' could not be resolved within the document.`,
            source: state.source,
        });
    };
    const checkReference = (reference: TypeReference | undefined): void => check(reference?.qualifiedName);

    for (const set of graph.entitySets) check(set.entityType);
    for (const type of graph.entityTypes) {
        check(type.baseType);
        for (const property of type.properties) checkReference(property.type);
        for (const navigation of type.navigationProperties) checkReference(navigation.target);
    }
    for (const type of graph.complexTypes) {
        check(type.baseType);
        for (const property of type.properties) checkReference(property.type);
        for (const navigation of type.navigationProperties) checkReference(navigation.target);
    }
    for (const type of graph.enumTypes) check(type.underlyingType);
    for (const operation of graph.operations) {
        for (const parameter of operation.parameters) checkReference(parameter.type);
        checkReference(operation.returnType);
        checkReference(operation.bindingType);
    }
}

function emitUnknownTermDiagnostics(state: ParserState): void {
    for (const term of [...state.unknownTerms].sort()) {
        state.diagnostics.push({
            severity: "info",
            code: "csdl-unknown-annotation",
            message: `Annotation term '${term}' was preserved without interpretation.`,
            source: state.source,
            detail: term,
        });
    }
}
