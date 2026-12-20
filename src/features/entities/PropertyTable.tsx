import { useEffect, useMemo, useRef, useState } from "react";
import type { PropertyMetadata } from "@/metadata/model";
import { formatMaxLength, formatNullable, formatScalar, formatType } from "@/features/detail/format";
import type { TypeIndexEntry } from "@/features/detail/typeIndex";

type SortColumn = "name" | "type" | "nullable" | "key";
type SortDirection = "asc" | "desc";

interface PropertyTableProps {
    properties: PropertyMetadata[];
    effectiveKeys: readonly string[];
    focusField?: string | null;
    typeIndex?: ReadonlyMap<string, TypeIndexEntry>;
    onNavigate?: (id: string) => void;
}

/**
 * Sortable, filterable field table shared by entity and complex type views (design section
 * 4.3). Facets are shown as declared; unknown values read as "Unspecified" rather than being
 * inferred.
 */
export function PropertyTable({ properties, effectiveKeys, focusField, typeIndex, onNavigate }: PropertyTableProps): JSX.Element {
    const [filter, setFilter] = useState("");
    const [sort, setSort] = useState<{ column: SortColumn; direction: SortDirection }>({ column: "name", direction: "asc" });
    const focusRef = useRef<HTMLTableRowElement | null>(null);

    const keySet = useMemo(() => new Set(effectiveKeys), [effectiveKeys]);

    const rows = useMemo(() => {
        const needle = filter.trim().toLowerCase();
        const filtered = needle
            ? properties.filter(
                  (property) =>
                      property.name.toLowerCase().includes(needle) || property.type.qualifiedName.toLowerCase().includes(needle),
              )
            : properties;
        const sorted = filtered.slice().sort((a, b) => compare(a, b, sort.column, keySet));
        if (sort.direction === "desc") sorted.reverse();
        return sorted;
    }, [properties, filter, sort, keySet]);

    useEffect(() => {
        focusRef.current?.scrollIntoView({ block: "nearest" });
    }, [focusField, rows]);

    function toggleSort(column: SortColumn): void {
        setSort((previous) =>
            previous.column === column
                ? { column, direction: previous.direction === "asc" ? "desc" : "asc" }
                : { column, direction: "asc" },
        );
    }

    if (properties.length === 0) {
        return <p className="muted">This object declares no structural properties.</p>;
    }

    return (
        <div className="table-wrap">
            <div className="table-toolbar">
                <label className="table-toolbar__filter">
                    <span className="visually-hidden">Filter fields</span>
                    <input
                        type="search"
                        placeholder="Filter fields…"
                        value={filter}
                        spellCheck={false}
                        onChange={(event) => setFilter(event.target.value)}
                    />
                </label>
                <span className="muted">
                    {rows.length.toLocaleString()} of {properties.length.toLocaleString()} fields
                </span>
            </div>
            <table className="data-table">
                <thead>
                    <tr>
                        <SortableHeader label="Field" column="name" sort={sort} onToggle={toggleSort} />
                        <SortableHeader label="Type" column="type" sort={sort} onToggle={toggleSort} />
                        <th scope="col">Collection</th>
                        <SortableHeader label="Key" column="key" sort={sort} onToggle={toggleSort} />
                        <SortableHeader label="Nullable" column="nullable" sort={sort} onToggle={toggleSort} />
                        <th scope="col">Max length</th>
                        <th scope="col">Precision</th>
                        <th scope="col">Scale</th>
                        <th scope="col">Declared in</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((property) => {
                        const isFocus = focusField === property.name;
                        const target = typeIndex?.get(property.type.qualifiedName);
                        return (
                            <tr
                                key={property.name}
                                ref={isFocus ? focusRef : undefined}
                                className={isFocus ? "data-table__row--focus" : undefined}
                            >
                                <th scope="row">{property.name}</th>
                                <td>
                                    {target && onNavigate ? (
                                        <button type="button" className="link-button" onClick={() => onNavigate(target.id)}>
                                            {formatType(property.type)}
                                        </button>
                                    ) : (
                                        formatType(property.type)
                                    )}
                                </td>
                                <td>{property.type.isCollection ? "Yes" : "No"}</td>
                                <td>{keySet.has(property.name) ? "Yes" : ""}</td>
                                <td>{formatNullable(property.nullable)}</td>
                                <td>{formatMaxLength(property.maxLength)}</td>
                                <td>{formatScalar(property.precision)}</td>
                                <td>{formatScalar(property.scale)}</td>
                                <td>{property.declaredIn ?? "—"}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

function SortableHeader({
    label,
    column,
    sort,
    onToggle,
}: {
    label: string;
    column: SortColumn;
    sort: { column: SortColumn; direction: SortDirection };
    onToggle: (column: SortColumn) => void;
}): JSX.Element {
    const active = sort.column === column;
    return (
        <th scope="col" aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
            <button type="button" className="sort-header" onClick={() => onToggle(column)}>
                {label}
                <span aria-hidden="true">{active ? (sort.direction === "asc" ? " ▲" : " ▼") : ""}</span>
            </button>
        </th>
    );
}

function compare(a: PropertyMetadata, b: PropertyMetadata, column: SortColumn, keys: ReadonlySet<string>): number {
    switch (column) {
        case "type":
            return a.type.qualifiedName.localeCompare(b.type.qualifiedName);
        case "nullable":
            return Number(a.nullable ?? false) - Number(b.nullable ?? false);
        case "key":
            return Number(keys.has(a.name)) - Number(keys.has(b.name));
        case "name":
        default:
            return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    }
}
