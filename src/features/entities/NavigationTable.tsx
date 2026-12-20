import type { NavigationMetadata } from "@/metadata/model";
import { formatType } from "@/features/detail/format";
import type { TypeIndexEntry } from "@/features/detail/typeIndex";

/** Shared navigation property table used by entity and complex type views. */
export function NavigationTable({
    properties,
    typeIndex,
    onNavigate,
}: {
    properties: NavigationMetadata[];
    typeIndex: ReadonlyMap<string, TypeIndexEntry>;
    onNavigate: (id: string) => void;
}): JSX.Element {
    if (properties.length === 0) {
        return <p className="muted">No navigation properties are declared for this type.</p>;
    }
    return (
        <table className="data-table">
            <thead>
                <tr>
                    <th scope="col">Navigation</th>
                    <th scope="col">Target</th>
                    <th scope="col">Cardinality</th>
                    <th scope="col">Partner</th>
                    <th scope="col">Constraints</th>
                </tr>
            </thead>
            <tbody>
                {properties.map((property) => {
                    const targetId = typeIndex.get(property.target.qualifiedName)?.id;
                    return (
                        <tr key={property.name}>
                            <th scope="row">{property.name}</th>
                            <td>
                                {targetId ? (
                                    <button type="button" className="link-button" onClick={() => onNavigate(targetId)}>
                                        {formatType(property.target)}
                                    </button>
                                ) : (
                                    formatType(property.target)
                                )}
                            </td>
                            <td>{property.target.isCollection ? "Collection" : "Single"}</td>
                            <td>{property.partner ?? "—"}</td>
                            <td>
                                {property.referentialConstraints.length === 0
                                    ? "—"
                                    : property.referentialConstraints
                                          .map((constraint) => `${constraint.property} → ${constraint.referencedProperty}`)
                                          .join(", ")}
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}
