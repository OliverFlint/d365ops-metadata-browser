import { useMemo, useState } from "react";
import type { EntitySetMetadata, EntityTypeMetadata, MetadataGraph } from "@/metadata/model";
import { Tabs } from "@/components/Tabs";
import { KindBadge } from "@/components/KindBadge";
import { CopyButton } from "@/components/CopyButton";
import { formatType } from "@/features/detail/format";
import { AnnotationList } from "@/features/detail/AnnotationList";
import { buildTypeIndex } from "@/features/detail/typeIndex";
import type { TypeIndexEntry } from "@/features/detail/typeIndex";
import { RawMetadataView } from "@/features/raw-metadata/RawMetadataView";
import { PropertyTable } from "./PropertyTable";
import { NavigationTable } from "./NavigationTable";

const TABS = [
    { id: "overview", label: "Overview" },
    { id: "fields", label: "Fields" },
    { id: "keys", label: "Keys" },
    { id: "navigation", label: "Navigation" },
    { id: "raw", label: "Raw metadata" },
];

interface EntityDetailProps {
    object: EntitySetMetadata | EntityTypeMetadata;
    graph: MetadataGraph;
    rawXml: string;
    focusField: string | null;
    section: string | null;
    onSectionChange: (section: string) => void;
    onNavigate: (id: string) => void;
}

export function EntityDetail({ object, graph, rawXml, focusField, section, onSectionChange, onNavigate }: EntityDetailProps): JSX.Element {
    const [activeTab, setActiveTab] = useState(section ?? (focusField ? "fields" : "overview"));

    const changeTab = (id: string): void => {
        setActiveTab(id);
        onSectionChange(id);
    };

    const typeIndex = useMemo(() => buildTypeIndex(graph), [graph]);
    const entityType = useMemo(() => resolveEntityType(object, graph), [object, graph]);

    const relatedOperations = useMemo(() => {
        const target = entityType?.qualifiedName ?? (object.kind === "entitySet" ? object.entityType : object.qualifiedName);
        return graph.operations.filter((operation) => operation.bindingType?.qualifiedName === target);
    }, [entityType, object, graph.operations]);

    const keys = entityType?.effectiveKeys ?? [];
    const declaredKeys = new Set(entityType?.declaredKeys ?? []);

    return (
        <div className="detail">
            <header className="detail__header">
                <div>
                    <KindBadge kind={object.kind} />
                    <h2 className="detail__title">{object.name}</h2>
                    <p className="detail__qualified">{object.qualifiedName}</p>
                </div>
            </header>

            <Tabs tabs={TABS} activeId={activeTab} onChange={changeTab} ariaLabel={`${object.name} views`} />

            {activeTab === "overview" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-overview" aria-labelledby="tab-overview">
                    <Overview object={object} relatedOperations={relatedOperations} onNavigate={onNavigate} typeIndex={typeIndex} />
                </div>
            ) : null}

            {activeTab === "fields" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-fields" aria-labelledby="tab-fields">
                    {entityType ? (
                        <PropertyTable
                            properties={entityType.properties}
                            effectiveKeys={entityType.effectiveKeys}
                            focusField={focusField}
                            typeIndex={typeIndex}
                            onNavigate={onNavigate}
                        />
                    ) : (
                        <p className="muted">
                            The entity type <code>{object.kind === "entitySet" ? object.entityType : object.qualifiedName}</code> is not present in this
                            metadata snapshot, so its fields cannot be shown.
                        </p>
                    )}
                </div>
            ) : null}

            {activeTab === "keys" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-keys" aria-labelledby="tab-keys">
                    {keys.length === 0 ? (
                        <p className="muted">No keys are declared for this type.</p>
                    ) : (
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th scope="col">#</th>
                                        <th scope="col">Key field</th>
                                        <th scope="col">Type</th>
                                        <th scope="col">Declared</th>
                                        <th scope="col">Copy</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {keys.map((key, index) => {
                                        const property = entityType?.properties.find((candidate) => candidate.name === key);
                                        return (
                                            <tr key={key}>
                                                <td>{index + 1}</td>
                                                <th scope="row">{key}</th>
                                                <td>{property ? formatType(property.type) : "Unspecified"}</td>
                                                <td>{declaredKeys.has(key) ? "On this type" : "Inherited"}</td>
                                                <td>
                                                    <CopyButton value={key} label="Copy" title={`Copy key field "${key}"`} />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            ) : null}

            {activeTab === "navigation" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-navigation" aria-labelledby="tab-navigation">
                    <Navigation object={object} entityType={entityType} typeIndex={typeIndex} graph={graph} onNavigate={onNavigate} />
                </div>
            ) : null}

            {activeTab === "raw" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-raw" aria-labelledby="tab-raw">
                    <RawMetadataView xml={rawXml} label="CSDL metadata" />
                </div>
            ) : null}
        </div>
    );
}

function resolveEntityType(object: EntitySetMetadata | EntityTypeMetadata, graph: MetadataGraph): EntityTypeMetadata | undefined {
    if (object.kind === "entityType") return object;
    return graph.entityTypes.find((type) => type.qualifiedName === object.entityType);
}

function Overview({
    object,
    relatedOperations,
    onNavigate,
    typeIndex,
}: {
    object: EntitySetMetadata | EntityTypeMetadata;
    relatedOperations: MetadataGraph["operations"];
    onNavigate: (id: string) => void;
    typeIndex: ReadonlyMap<string, TypeIndexEntry>;
}): JSX.Element {
    const baseTarget = object.kind === "entityType" && object.baseType ? typeIndex.get(object.baseType) : undefined;
    return (
        <div className="overview">
            <dl className="definition-list">
                {object.kind === "entitySet" ? (
                    <>
                        <dt>Collection name</dt>
                        <dd>{object.name}</dd>
                        <dt>Qualified name</dt>
                        <dd>{object.qualifiedName}</dd>
                        <dt>Container</dt>
                        <dd>{object.containerName}</dd>
                        <dt>Relative endpoint</dt>
                        <dd className="inline-copy">
                            <code>/data/{object.relativeEndpoint}</code>
                            <CopyButton value={object.relativeEndpoint} label="Copy" title="Copy the relative endpoint" />
                        </dd>
                        <dt>Entity type</dt>
                        <dd>
                            {typeIndex.get(object.entityType) ? (
                                <button type="button" className="link-button" onClick={() => onNavigate(typeIndex.get(object.entityType)!.id)}>
                                    {object.entityType}
                                </button>
                            ) : (
                                <span>
                                    {object.entityType} <span className="muted">(type not present in this snapshot)</span>
                                </span>
                            )}
                        </dd>
                        <dt>Internal name</dt>
                        <dd>{object.internalName ?? <span className="muted">Not available</span>}</dd>
                    </>
                ) : (
                    <>
                        <dt>Qualified name</dt>
                        <dd>{object.qualifiedName}</dd>
                        <dt>Namespace</dt>
                        <dd>{object.namespace ?? "—"}</dd>
                        <dt>Base type</dt>
                        <dd>
                            {object.baseType ? (
                                baseTarget ? (
                                    <button type="button" className="link-button" onClick={() => onNavigate(baseTarget.id)}>
                                        {object.baseType}
                                    </button>
                                ) : (
                                    object.baseType
                                )
                            ) : (
                                "None declared"
                            )}
                        </dd>
                        <dt>Flags</dt>
                        <dd>
                            {object.abstract ? "Abstract" : "Concrete"}
                            {object.openType ? " · Open" : ""}
                        </dd>
                        <dt>Keys</dt>
                        <dd>
                            {object.effectiveKeys.length} effective ({object.declaredKeys.length} declared)
                        </dd>
                        <dt>Properties</dt>
                        <dd>{object.properties.length} structural</dd>
                        <dt>Navigation</dt>
                        <dd>{object.navigationProperties.length} navigation properties</dd>
                    </>
                )}
            </dl>

            <section className="overview__section">
                <h3>Related operations</h3>
                {relatedOperations.length === 0 ? (
                    <p className="muted">No operations are bound to this type in this snapshot.</p>
                ) : (
                    <ul className="link-list">
                        {relatedOperations.map((operation) => (
                            <li key={operation.id}>
                                <button type="button" className="link-button" onClick={() => onNavigate(operation.id)}>
                                    {operation.name}
                                </button>
                                <span className="muted"> {operation.kind}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="overview__section">
                <h3>Annotations</h3>
                <AnnotationList annotations={object.annotations} />
            </section>
        </div>
    );
}

function Navigation({
    object,
    entityType,
    typeIndex,
    graph,
    onNavigate,
}: {
    object: EntitySetMetadata | EntityTypeMetadata;
    entityType: EntityTypeMetadata | undefined;
    typeIndex: ReadonlyMap<string, TypeIndexEntry>;
    graph: MetadataGraph;
    onNavigate: (id: string) => void;
}): JSX.Element {
    const navigation = entityType?.navigationProperties ?? [];
    const bindings = object.kind === "entitySet" ? object.navigationBindings : [];

    return (
        <div className="navigation">
            <NavigationTable properties={navigation} typeIndex={typeIndex} onNavigate={onNavigate} />

            {object.kind === "entitySet" ? (
                <section className="overview__section">
                    <h3>Navigation bindings</h3>
                    {bindings.length === 0 ? (
                        <p className="muted">No navigation bindings are declared on this entity set.</p>
                    ) : (
                        <ul className="link-list">
                            {bindings.map((binding) => {
                                const targetId = graph.entitySets.find((set) => set.name === binding.target)?.id;
                                return (
                                    <li key={binding.path}>
                                        <code>{binding.path}</code> →{" "}
                                        {targetId ? (
                                            <button type="button" className="link-button" onClick={() => onNavigate(targetId)}>
                                                {binding.target}
                                            </button>
                                        ) : (
                                            binding.target
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            ) : null}
        </div>
    );
}
