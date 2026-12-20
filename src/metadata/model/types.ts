/**
 * Normalised, versioned metadata model (design section 7).
 *
 * Pure data only: no React, no PPTB, no parsing. An entity set and an entity type are
 * separate objects; multiple sets may reference the same type. Unresolved links are kept
 * rather than dropped. Identifiers are stable and kind-qualified.
 */

export type MetadataKind = "entitySet" | "entityType" | "complexType" | "enumType" | "action" | "function";

export type MetadataSource = "odata-csdl" | "odata-service-document" | "rest-metadata";

/** Where a value came from, for fields that can be enriched or declared in several places. */
export interface Provenance {
    source: MetadataSource;
    /** true when the value is inherited from a base type rather than declared on this node. */
    inherited?: boolean;
}

export interface Annotation {
    /** Qualified term name (e.g. `Org.OData.Core.V1.Description`). */
    term: string;
    /** Raw string value when the annotation carries a literal. */
    value?: string;
    /** Parsed form when recognised; otherwise the raw string is retained. */
    kind: "term" | "unknown";
    /** Original serialised fragment, retained for inspection. */
    raw?: string;
    provenance: MetadataSource;
}

export interface TypeReference {
    /** Fully qualified type name (e.g. `Edm.String`, `Microsoft.Dynamics.DataEntities.CustomerV3`). */
    qualifiedName: string;
    isCollection: boolean;
}

export interface PropertyMetadata {
    name: string;
    type: TypeReference;
    /** Resolved CSDL value; not a statement of business-requiredness. */
    nullable?: boolean;
    maxLength?: number | "max";
    precision?: number;
    scale?: number | string;
    /** Type declared on the owning type (the base type when inherited). */
    declaredIn?: string;
    annotations: Annotation[];
    provenance: Provenance[];
}

export interface NavigationMetadata {
    name: string;
    target: TypeReference;
    /** Referential constraints declared on the navigation property. */
    referentialConstraints: Array<{ property: string; referencedProperty: string }>;
    /** Declared `Partner` attribute, when present. */
    partner?: string;
    nullable?: boolean;
    containsTarget?: boolean;
    annotations: Annotation[];
    provenance: Provenance[];
}

export interface NavigationBinding {
    /** Navigation property path on the entity set (e.g. `Customers`). */
    path: string;
    /** Target entity set name. */
    target: string;
}

export interface EnumMember {
    name: string;
    value: string | number;
    annotations: Annotation[];
}

export interface OperationParameter {
    name: string;
    type: TypeReference;
    nullable?: boolean;
    /** The bound parameter's type, when this operation is bound. */
    bindingType?: TypeReference;
}

export interface MetadataNode {
    /** Stable id: `<kind>:<qualifiedName>` (operations add an overload signature). */
    id: string;
    kind: MetadataKind;
    /** Simple (unqualified) name. */
    name: string;
    /** Fully qualified name including namespace. */
    qualifiedName: string;
    namespace?: string;
    annotations: Annotation[];
    provenance: MetadataSource[];
}

export interface EntityTypeMetadata extends MetadataNode {
    kind: "entityType";
    baseType?: string;
    abstract?: boolean;
    openType?: boolean;
    /** Keys declared directly on this type, in order. */
    declaredKeys: string[];
    /** Keys effective for this type, including inherited keys, in order. */
    effectiveKeys: string[];
    properties: PropertyMetadata[];
    navigationProperties: NavigationMetadata[];
}

export interface EntitySetMetadata extends MetadataNode {
    kind: "entitySet";
    containerName: string;
    /** Fully qualified entity type name this set exposes. */
    entityType: string;
    /** Relative endpoint under `/data` (e.g. `CustomersV3`). */
    relativeEndpoint: string;
    navigationBindings: NavigationBinding[];
    /** Internal entity name from enrichment, when verified. */
    internalName?: string;
}

export interface ComplexTypeMetadata extends MetadataNode {
    kind: "complexType";
    baseType?: string;
    abstract?: boolean;
    properties: PropertyMetadata[];
    navigationProperties: NavigationMetadata[];
}

export interface EnumTypeMetadata extends MetadataNode {
    kind: "enumType";
    underlyingType?: string;
    isFlags: boolean;
    members: EnumMember[];
}

export interface OperationMetadata extends MetadataNode {
    kind: "action" | "function";
    isBound: boolean;
    isComposable?: boolean;
    /** For bound operations, the type the operation binds to. */
    bindingType?: TypeReference;
    parameters: OperationParameter[];
    returnType?: TypeReference;
    /** Signature that distinguishes overloads (e.g. `(Collection(NS.SystemNotification))`). */
    overloadKey: string;
}

export type MetadataObject = EntitySetMetadata | EntityTypeMetadata | ComplexTypeMetadata | EnumTypeMetadata | OperationMetadata;

export interface Diagnostic {
    severity: "info" | "warning" | "error";
    code: string;
    message: string;
    source?: MetadataSource;
    /** Optional pointer to the offending object or fragment. */
    detail?: string;
}

export interface MetadataGraph {
    /** Model schema version, independent of the tool version. */
    version: string;
    /** Namespace alias -> namespace URI/name. */
    aliases: Record<string, string>;
    namespaces: string[];
    entitySets: EntitySetMetadata[];
    entityTypes: EntityTypeMetadata[];
    complexTypes: ComplexTypeMetadata[];
    enumTypes: EnumTypeMetadata[];
    operations: OperationMetadata[];
    diagnostics: Diagnostic[];
}

export const METADATA_MODEL_VERSION = "1.0.0";

export function emptyGraph(): MetadataGraph {
    return {
        version: METADATA_MODEL_VERSION,
        aliases: {},
        namespaces: [],
        entitySets: [],
        entityTypes: [],
        complexTypes: [],
        enumTypes: [],
        operations: [],
        diagnostics: [],
    };
}
