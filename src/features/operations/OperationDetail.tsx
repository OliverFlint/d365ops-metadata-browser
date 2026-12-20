import { useMemo, useState } from "react";
import type { MetadataGraph, OperationMetadata } from "@/metadata/model";
import { Tabs } from "@/components/Tabs";
import { KindBadge } from "@/components/KindBadge";
import { formatNullable, formatType } from "@/features/detail/format";
import { AnnotationList } from "@/features/detail/AnnotationList";
import { buildTypeIndex } from "@/features/detail/typeIndex";
import { RawMetadataView } from "@/features/raw-metadata/RawMetadataView";

const TABS = [
    { id: "overview", label: "Overview" },
    { id: "parameters", label: "Parameters" },
    { id: "raw", label: "Raw metadata" },
];

export function OperationDetail({
    object,
    graph,
    rawXml,
    section,
    onSectionChange,
    onNavigate,
}: {
    object: OperationMetadata;
    graph: MetadataGraph;
    rawXml: string;
    section: string | null;
    onSectionChange: (section: string) => void;
    onNavigate: (id: string) => void;
}): JSX.Element {
    const [activeTab, setActiveTab] = useState(section ?? "overview");
    const typeIndex = useMemo(() => buildTypeIndex(graph), [graph]);
    const bindingTarget = object.bindingType ? typeIndex.get(object.bindingType.qualifiedName) : undefined;
    const returnTarget = object.returnType ? typeIndex.get(object.returnType.qualifiedName) : undefined;

    const changeTab = (id: string): void => {
        setActiveTab(id);
        onSectionChange(id);
    };

    return (
        <div className="detail">
            <header className="detail__header">
                <div>
                    <KindBadge kind={object.kind} />
                    <h2 className="detail__title">{object.name}</h2>
                    <p className="detail__qualified">{object.qualifiedName}</p>
                </div>
                <p className="detail__readonly" role="note">
                    Read-only: this tool never executes actions or functions.
                </p>
            </header>

            <Tabs tabs={TABS} activeId={activeTab} onChange={changeTab} ariaLabel={`${object.name} views`} />

            {activeTab === "overview" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-overview" aria-labelledby="tab-overview">
                    <dl className="definition-list">
                        <dt>Kind</dt>
                        <dd>{object.kind}</dd>
                        <dt>Qualified name</dt>
                        <dd>{object.qualifiedName}</dd>
                        <dt>Namespace</dt>
                        <dd>{object.namespace ?? "—"}</dd>
                        <dt>Signature</dt>
                        <dd>
                            <code>{object.overloadKey}</code>
                        </dd>
                        <dt>Bound</dt>
                        <dd>{object.isBound ? "Yes" : "No"}</dd>
                        {object.kind === "function" ? (
                            <>
                                <dt>Composable</dt>
                                <dd>{object.isComposable === undefined ? "Unspecified" : object.isComposable ? "Yes" : "No"}</dd>
                            </>
                        ) : null}
                        <dt>Binding type</dt>
                        <dd>
                            {object.bindingType ? (
                                bindingTarget ? (
                                    <button type="button" className="link-button" onClick={() => onNavigate(bindingTarget.id)}>
                                        {formatType(object.bindingType)}
                                    </button>
                                ) : (
                                    formatType(object.bindingType)
                                )
                            ) : (
                                "None declared"
                            )}
                        </dd>
                        <dt>Return type</dt>
                        <dd>
                            {object.returnType ? (
                                returnTarget ? (
                                    <button type="button" className="link-button" onClick={() => onNavigate(returnTarget.id)}>
                                        {formatType(object.returnType)}
                                    </button>
                                ) : (
                                    formatType(object.returnType)
                                )
                            ) : (
                                "No return type declared"
                            )}
                        </dd>
                    </dl>
                    <section className="overview__section">
                        <h3>Annotations</h3>
                        <AnnotationList annotations={object.annotations} />
                    </section>
                </div>
            ) : null}

            {activeTab === "parameters" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-parameters" aria-labelledby="tab-parameters">
                    {object.parameters.length === 0 ? (
                        <p className="muted">This operation declares no parameters.</p>
                    ) : (
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th scope="col">Parameter</th>
                                        <th scope="col">Type</th>
                                        <th scope="col">Nullable</th>
                                        <th scope="col">Binding parameter</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {object.parameters.map((parameter) => (
                                        <tr key={parameter.name}>
                                            <th scope="row">{parameter.name}</th>
                                            <td>{formatType(parameter.type)}</td>
                                            <td>{formatNullable(parameter.nullable)}</td>
                                            <td>{parameter.bindingType ? formatType(parameter.bindingType) : "—"}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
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
