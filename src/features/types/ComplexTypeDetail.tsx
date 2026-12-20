import { useMemo, useState } from "react";
import type { ComplexTypeMetadata, MetadataGraph } from "@/metadata/model";
import { Tabs } from "@/components/Tabs";
import { KindBadge } from "@/components/KindBadge";
import { AnnotationList } from "@/features/detail/AnnotationList";
import { buildTypeIndex } from "@/features/detail/typeIndex";
import { RawMetadataView } from "@/features/raw-metadata/RawMetadataView";
import { PropertyTable } from "@/features/entities/PropertyTable";
import { NavigationTable } from "@/features/entities/NavigationTable";

const TABS = [
    { id: "overview", label: "Overview" },
    { id: "fields", label: "Fields" },
    { id: "navigation", label: "Navigation" },
    { id: "raw", label: "Raw metadata" },
];

export function ComplexTypeDetail({
    object,
    graph,
    rawXml,
    section,
    onSectionChange,
    onNavigate,
}: {
    object: ComplexTypeMetadata;
    graph: MetadataGraph;
    rawXml: string;
    section: string | null;
    onSectionChange: (section: string) => void;
    onNavigate: (id: string) => void;
}): JSX.Element {
    const [activeTab, setActiveTab] = useState(section ?? "overview");
    const typeIndex = useMemo(() => buildTypeIndex(graph), [graph]);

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
            </header>

            <Tabs tabs={TABS} activeId={activeTab} onChange={changeTab} ariaLabel={`${object.name} views`} />

            {activeTab === "overview" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-overview" aria-labelledby="tab-overview">
                    <dl className="definition-list">
                        <dt>Qualified name</dt>
                        <dd>{object.qualifiedName}</dd>
                        <dt>Namespace</dt>
                        <dd>{object.namespace ?? "—"}</dd>
                        <dt>Base type</dt>
                        <dd>{object.baseType ?? "None declared"}</dd>
                        <dt>Flags</dt>
                        <dd>{object.abstract ? "Abstract" : "Concrete"}</dd>
                        <dt>Properties</dt>
                        <dd>{object.properties.length} structural</dd>
                        <dt>Navigation</dt>
                        <dd>{object.navigationProperties.length} navigation properties</dd>
                    </dl>
                    <section className="overview__section">
                        <h3>Annotations</h3>
                        <AnnotationList annotations={object.annotations} />
                    </section>
                </div>
            ) : null}

            {activeTab === "fields" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-fields" aria-labelledby="tab-fields">
                    <PropertyTable properties={object.properties} effectiveKeys={[]} typeIndex={typeIndex} onNavigate={onNavigate} />
                </div>
            ) : null}

            {activeTab === "navigation" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-navigation" aria-labelledby="tab-navigation">
                    <div className="navigation">
                        <NavigationTable properties={object.navigationProperties} typeIndex={typeIndex} onNavigate={onNavigate} />
                    </div>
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
