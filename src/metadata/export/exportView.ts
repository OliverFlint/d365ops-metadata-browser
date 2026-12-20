import { describeAnnotation, readFnoFlag, summariseFnoAnnotations } from "@/metadata/model";
import type {
    Annotation,
    ComplexTypeMetadata,
    EntitySetMetadata,
    EntityTypeMetadata,
    EnumTypeMetadata,
    MetadataGraph,
    MetadataKind,
    MetadataObject,
    MetadataSource,
    NavigationMetadata,
    OperationMetadata,
    PropertyMetadata,
} from "@/metadata/model";

/**
 * Export view model (design section 10). Mirrors exactly what the detail panel and its tabs
 * display for one object: overview facts, keys, fields (including the recognised F&O annotation
 * columns), navigation properties and bindings, enum members, operation parameters and related
 * operations. Pure: no React, no host access. Derived values are labelled (`fnoRequired`,
 * `fnoReadOnly`) so they are never mistaken for OData facts.
 */

export interface ExportAnnotationView {
    term: string;
    label: string;
    value: string;
    vocabulary: "fno" | "standard" | "unknown";
}

export interface ExportOverviewEntry {
    label: string;
    value: string;
}

export interface ExportKeyView {
    order: number;
    name: string;
    type: string;
    declared: "declared" | "inherited";
}

export interface ExportFnoValue {
    label: string;
    value: string;
}

export interface ExportFieldView {
    name: string;
    type: string;
    isCollection: boolean;
    isKey: boolean;
    nullable?: boolean;
    maxLength?: number | "max";
    precision?: number;
    scale?: number | string;
    declaredIn?: string;
    /** From the F&O `IsRequired` annotation (not the OData nullability). */
    fnoRequired?: boolean;
    /** From the F&O `IsReadOnly` annotation. */
    fnoReadOnly?: boolean;
    fnoAnnotations: ExportFnoValue[];
    annotations: ExportAnnotationView[];
}

export interface ExportNavigationView {
    name: string;
    target: string;
    isCollection: boolean;
    partner?: string;
    nullable?: boolean;
    containsTarget?: boolean;
    constraints: Array<{ property: string; referencedProperty: string }>;
}

export interface ExportBindingView {
    path: string;
    target: string;
}

export interface ExportMemberView {
    name: string;
    value: string;
    annotations: ExportAnnotationView[];
}

export interface ExportParameterView {
    name: string;
    type: string;
    isCollection: boolean;
    nullable?: boolean;
    isBinding: boolean;
}

export interface ExportOperationRef {
    id: string;
    name: string;
    kind: "action" | "function";
}

export interface ExportObjectView {
    kind: MetadataKind;
    name: string;
    qualifiedName: string;
    namespace?: string;
    provenance: MetadataSource[];
    overview: ExportOverviewEntry[];
    annotations: ExportAnnotationView[];
    /** For an entity set: the entity type whose keys/fields/navigation are shown. */
    resolvedEntityType?: string;
    keys?: ExportKeyView[];
    fields?: ExportFieldView[];
    navigation?: ExportNavigationView[];
    navigationBindings?: ExportBindingView[];
    members?: ExportMemberView[];
    parameters?: ExportParameterView[];
    returnType?: string;
    relatedOperations?: ExportOperationRef[];
}

export function annotationViews(annotations: readonly Annotation[]): ExportAnnotationView[] {
    return annotations.map((annotation) => {
        const description = describeAnnotation(annotation);
        return { term: annotation.term, label: description.label, value: description.value ?? "", vocabulary: description.vocabulary };
    });
}

export function buildObjectView(graph: MetadataGraph, object: MetadataObject): ExportObjectView {
    const views: ExportObjectView = {
        kind: object.kind,
        name: object.name,
        qualifiedName: object.qualifiedName,
        namespace: object.namespace,
        provenance: [...object.provenance],
        overview: [],
        annotations: annotationViews(object.annotations),
    };

    switch (object.kind) {
        case "entitySet":
            buildEntitySet(graph, object, views);
            break;
        case "entityType":
            buildEntityType(graph, object, views);
            break;
        case "complexType":
            buildComplexType(graph, object, views);
            break;
        case "enumType":
            buildEnumType(object, views);
            break;
        case "action":
        case "function":
            buildOperation(object, views);
            break;
    }

    return views;
}

function buildEntitySet(graph: MetadataGraph, object: EntitySetMetadata, views: ExportObjectView): void {
    views.overview = [
        { label: "Collection name", value: object.name },
        { label: "Qualified name", value: object.qualifiedName },
        { label: "Container", value: object.containerName },
        { label: "Relative endpoint", value: `/data/${object.relativeEndpoint}` },
        { label: "Entity type", value: object.entityType },
        { label: "Internal name", value: object.internalName ?? "Not available" },
    ];

    const entityType = graph.entityTypes.find((type) => type.qualifiedName === object.entityType);
    if (entityType) {
        views.resolvedEntityType = entityType.qualifiedName;
        views.keys = keyViews(entityType);
        views.fields = fieldViews(entityType);
        views.navigation = navigationViews(entityType.navigationProperties);
    }
    views.navigationBindings = object.navigationBindings.map((binding) => ({ path: binding.path, target: binding.target }));
    views.relatedOperations = relatedOperations(graph, object.entityType);
}

function buildEntityType(graph: MetadataGraph, object: EntityTypeMetadata, views: ExportObjectView): void {
    views.namespace = object.namespace;
    views.overview = [
        { label: "Qualified name", value: object.qualifiedName },
        { label: "Namespace", value: object.namespace ?? "—" },
        { label: "Base type", value: object.baseType ?? "None declared" },
        { label: "Flags", value: `${object.abstract ? "Abstract" : "Concrete"}${object.openType ? " · Open" : ""}` },
        { label: "Keys", value: `${object.effectiveKeys.length} effective (${object.declaredKeys.length} declared)` },
        { label: "Properties", value: `${object.properties.length} structural` },
        { label: "Navigation", value: `${object.navigationProperties.length} navigation properties` },
    ];
    views.keys = keyViews(object);
    views.fields = fieldViews(object);
    views.navigation = navigationViews(object.navigationProperties);
    views.relatedOperations = relatedOperations(graph, object.qualifiedName);
}

function buildComplexType(graph: MetadataGraph, object: ComplexTypeMetadata, views: ExportObjectView): void {
    views.namespace = object.namespace;
    views.overview = [
        { label: "Qualified name", value: object.qualifiedName },
        { label: "Namespace", value: object.namespace ?? "—" },
        { label: "Base type", value: object.baseType ?? "None declared" },
        { label: "Flags", value: object.abstract ? "Abstract" : "Concrete" },
        { label: "Properties", value: `${object.properties.length} structural` },
        { label: "Navigation", value: `${object.navigationProperties.length} navigation properties` },
    ];
    views.fields = fieldViews(object);
    views.navigation = navigationViews(object.navigationProperties);
    views.relatedOperations = relatedOperations(graph, object.qualifiedName);
}

function buildEnumType(object: EnumTypeMetadata, views: ExportObjectView): void {
    views.namespace = object.namespace;
    views.overview = [
        { label: "Qualified name", value: object.qualifiedName },
        { label: "Namespace", value: object.namespace ?? "—" },
        { label: "Underlying type", value: object.underlyingType ?? "unknown" },
        { label: "Flags", value: object.isFlags ? "yes" : "no" },
        { label: "Members", value: `${object.members.length}` },
    ];
    views.members = object.members.map((member) => ({ name: member.name, value: String(member.value), annotations: annotationViews(member.annotations) }));
}

function buildOperation(object: OperationMetadata, views: ExportObjectView): void {
    views.namespace = object.namespace;
    views.overview = [
        { label: "Qualified name", value: object.qualifiedName },
        { label: "Namespace", value: object.namespace ?? "—" },
        { label: "Kind", value: object.kind },
        { label: "Bound", value: object.isBound ? "yes" : "no" },
        { label: "Composable", value: object.isComposable === undefined ? "unspecified" : object.isComposable ? "yes" : "no" },
        { label: "Binding type", value: object.bindingType ? typeName(object.bindingType.qualifiedName, object.bindingType.isCollection) : "none" },
        { label: "Return type", value: object.returnType ? typeName(object.returnType.qualifiedName, object.returnType.isCollection) : "none" },
        { label: "Overload", value: object.overloadKey || "—" },
    ];
    views.returnType = object.returnType ? typeName(object.returnType.qualifiedName, object.returnType.isCollection) : undefined;
    views.parameters = object.parameters.map((parameter) => ({
        name: parameter.name,
        type: typeName(parameter.type.qualifiedName, parameter.type.isCollection),
        isCollection: parameter.type.isCollection,
        nullable: parameter.nullable,
        isBinding: parameter.bindingType !== undefined,
    }));
}

function keyViews(type: EntityTypeMetadata): ExportKeyView[] {
    const declared = new Set(type.declaredKeys);
    return type.effectiveKeys.map((name, index) => {
        const property = type.properties.find((candidate) => candidate.name === name);
        return {
            order: index + 1,
            name,
            type: property ? typeName(property.type.qualifiedName, property.type.isCollection) : "Unspecified",
            declared: declared.has(name) ? "declared" : "inherited",
        };
    });
}

function fieldViews(type: EntityTypeMetadata | ComplexTypeMetadata): ExportFieldView[] {
    const keys = type.kind === "entityType" ? type.effectiveKeys : [];
    return type.properties.map((property: PropertyMetadata) => ({
        name: property.name,
        type: typeName(property.type.qualifiedName, property.type.isCollection),
        isCollection: property.type.isCollection,
        isKey: keys.includes(property.name),
        nullable: property.nullable,
        maxLength: property.maxLength,
        precision: property.precision,
        scale: property.scale,
        declaredIn: property.declaredIn,
        fnoRequired: readFnoFlag(property.annotations, "IsRequired"),
        fnoReadOnly: readFnoFlag(property.annotations, "IsReadOnly"),
        fnoAnnotations: summariseFnoAnnotations(property.annotations).map((entry) => ({ label: entry.label, value: entry.value })),
        annotations: annotationViews(property.annotations),
    }));
}

function navigationViews(properties: readonly NavigationMetadata[]): ExportNavigationView[] {
    return properties.map((navigation) => ({
        name: navigation.name,
        target: typeName(navigation.target.qualifiedName, navigation.target.isCollection),
        isCollection: navigation.target.isCollection,
        partner: navigation.partner,
        nullable: navigation.nullable,
        containsTarget: navigation.containsTarget,
        constraints: navigation.referentialConstraints.map((constraint) => ({
            property: constraint.property,
            referencedProperty: constraint.referencedProperty,
        })),
    }));
}

function relatedOperations(graph: MetadataGraph, typeQualifiedName: string): ExportOperationRef[] {
    return graph.operations
        .filter((operation) => operation.bindingType?.qualifiedName === typeQualifiedName)
        .map((operation) => ({ id: operation.id, name: operation.name, kind: operation.kind as "action" | "function" }));
}

function typeName(qualifiedName: string, isCollection: boolean): string {
    return isCollection ? `Collection(${qualifiedName})` : qualifiedName;
}
