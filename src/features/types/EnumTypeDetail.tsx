import { useState } from "react";
import type { EnumTypeMetadata } from "@/metadata/model";
import { Tabs } from "@/components/Tabs";
import { KindBadge } from "@/components/KindBadge";
import { CopyButton } from "@/components/CopyButton";
import { AnnotationList } from "@/features/detail/AnnotationList";
import { RawMetadataView } from "@/features/raw-metadata/RawMetadataView";

const TABS = [
    { id: "overview", label: "Overview" },
    { id: "members", label: "Members" },
    { id: "raw", label: "Raw metadata" },
];

export function EnumTypeDetail({
    object,
    rawXml,
    section,
    onSectionChange,
}: {
    object: EnumTypeMetadata;
    rawXml: string;
    section: string | null;
    onSectionChange: (section: string) => void;
}): JSX.Element {
    const [activeTab, setActiveTab] = useState(section ?? "overview");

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
                        <dt>Underlying type</dt>
                        <dd>{object.underlyingType ?? "Unspecified"}</dd>
                        <dt>Flags enum</dt>
                        <dd>{object.isFlags ? "Yes" : "No"}</dd>
                        <dt>Members</dt>
                        <dd>{object.members.length}</dd>
                    </dl>
                    <section className="overview__section">
                        <h3>Annotations</h3>
                        <AnnotationList annotations={object.annotations} />
                    </section>
                </div>
            ) : null}

            {activeTab === "members" ? (
                <div className="detail__panel" role="tabpanel" id="tabpanel-members" aria-labelledby="tab-members">
                    {object.members.length === 0 ? (
                        <p className="muted">This enum declares no members.</p>
                    ) : (
                        <div className="table-scroll">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th scope="col">Member</th>
                                        <th scope="col">Value</th>
                                        <th scope="col">Annotations</th>
                                        <th scope="col">Copy</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {object.members.map((member) => (
                                        <tr key={member.name}>
                                            <th scope="row">{member.name}</th>
                                            <td>{String(member.value)}</td>
                                            <td>{member.annotations.length === 0 ? "—" : member.annotations.map((a) => a.term).join(", ")}</td>
                                            <td>
                                                <CopyButton value={member.name} label="Copy" title={`Copy enum member "${member.name}"`} />
                                            </td>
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
