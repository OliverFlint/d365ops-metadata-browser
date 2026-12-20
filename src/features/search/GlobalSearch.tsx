import { useMemo, useState, type KeyboardEvent } from "react";
import type { MetadataKind } from "@/metadata/model";
import { querySearchIndex, type SearchHit } from "@/metadata/search/searchIndex";
import { KIND_LABELS } from "@/components/KindBadge";
import { useMetadataStoreSelector } from "@/app/storeContext";
import { useSelection } from "@/features/explorer/selectionContext";

const GROUP_ORDER: MetadataKind[] = ["entitySet", "entityType", "enumType", "complexType", "action", "function"];

interface HitGroup {
    kind: MetadataKind;
    hits: SearchHit[];
}

function groupHits(hits: SearchHit[]): HitGroup[] {
    const groups: HitGroup[] = [];
    for (const kind of GROUP_ORDER) {
        const kindHits = hits.filter((hit) => hit.kind === kind);
        if (kindHits.length > 0) groups.push({ kind, hits: kindHits });
    }
    return groups;
}

function optionId(hit: SearchHit): string {
    return `search-option-${hit.id}${hit.field ? `-${hit.field}` : ""}`.replace(/[^A-Za-z0-9_-]/g, "_");
}

/**
 * Global search over the search index (design section 4.3). Results are grouped by object kind
 * and shown in the engine's ranked order; selecting a hit navigates to the object (and field).
 */
export function GlobalSearch(): JSX.Element {
    const index = useMetadataStoreSelector((state) => state.index);
    const { select } = useSelection();
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);

    const hits = useMemo(() => {
        const trimmed = query.trim();
        if (!trimmed) return [];
        return querySearchIndex(index, trimmed, { limit: 60 });
    }, [index, query]);

    const groups = useMemo(() => groupHits(hits), [hits]);

    const choose = (hit: SearchHit): void => {
        select(hit.id, hit.field ?? null);
        setOpen(false);
        setQuery("");
    };

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
        if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((indexValue) => Math.min(indexValue + 1, Math.max(hits.length - 1, 0)));
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((indexValue) => Math.max(indexValue - 1, 0));
        } else if (event.key === "Enter") {
            const hit = hits[activeIndex];
            if (hit) {
                event.preventDefault();
                choose(hit);
            }
        } else if (event.key === "Escape") {
            setOpen(false);
        }
    };

    const showResults = open && query.trim().length > 0;

    return (
        <div className="global-search">
            <label className="visually-hidden" htmlFor="global-search-input">
                Search all metadata
            </label>
            <input
                id="global-search-input"
                className="global-search__input"
                type="search"
                role="combobox"
                aria-expanded={showResults}
                aria-controls="global-search-results"
                aria-autocomplete="list"
                aria-activedescendant={showResults && hits[activeIndex] ? optionId(hits[activeIndex]) : undefined}
                placeholder="Search all metadata…"
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(event) => {
                    setQuery(event.target.value);
                    setActiveIndex(0);
                    setOpen(true);
                }}
                onFocus={() => setOpen(true)}
                onBlur={() => window.setTimeout(() => setOpen(false), 120)}
                onKeyDown={onKeyDown}
            />
            {showResults ? (
                <div className="global-search__results" id="global-search-results" role="listbox" aria-label="Search results">
                    {hits.length === 0 ? (
                        <p className="global-search__empty">No matching metadata objects.</p>
                    ) : (
                        groups.map((group) => (
                            <div key={group.kind} className="global-search__group" role="group" aria-label={KIND_LABELS[group.kind]}>
                                <p className="global-search__group-label">{KIND_LABELS[group.kind]}</p>
                                <ul>
                                    {group.hits.map((hit) => {
                                        const flatIndex = hits.indexOf(hit);
                                        return (
                                            <li key={optionId(hit)}>
                                                <button
                                                    type="button"
                                                    id={optionId(hit)}
                                                    role="option"
                                                    aria-selected={flatIndex === activeIndex}
                                                    className={`global-search__option${flatIndex === activeIndex ? " global-search__option--active" : ""}`}
                                                    onMouseDown={(event) => event.preventDefault()}
                                                    onClick={() => choose(hit)}
                                                >
                                                    <span className="global-search__option-name">{hit.field ?? hit.name}</span>
                                                    <span className="global-search__option-meta">
                                                        {KIND_LABELS[hit.kind]} · {hit.qualifiedName}
                                                        {hit.field ? ` · ${hit.name}` : ""}
                                                    </span>
                                                    <span className="global-search__option-match" aria-hidden="true">
                                                        {hit.matchedOn === "label" ? "label" : hit.matchedOn}
                                                    </span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ))
                    )}
                </div>
            ) : null}
        </div>
    );
}
