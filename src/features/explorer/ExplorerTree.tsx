import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { MetadataGraph, MetadataKind } from "@/metadata/model";
import { buildExplorerRows, type ExplorerGroupKind, type ExplorerRow } from "./treeModel";
import { useSelection } from "./selectionContext";

/**
 * Virtualised explorer tree with keyboard navigation (design section 4.2). Rows are grouped
 * by object kind and the whole list is virtualised so large catalogues stay responsive.
 */
export function ExplorerTree({ graph }: { graph: MetadataGraph }): JSX.Element {
    const { selection, select } = useSelection();
    const [collapsed, setCollapsed] = useState<ReadonlySet<ExplorerGroupKind>>(() => new Set());
    const [activeIndex, setActiveIndex] = useState(0);
    const scrollRef = useRef<HTMLDivElement | null>(null);

    const rows = useMemo(() => buildExplorerRows(graph, collapsed), [graph, collapsed]);
    const virtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => 30,
        overscan: 12,
    });

    useEffect(() => {
        setActiveIndex((index) => Math.min(Math.max(index, 0), Math.max(rows.length - 1, 0)));
    }, [rows.length]);

    // Keep the tree in sync when selection changes elsewhere (e.g. a search hit).
    useEffect(() => {
        if (!selection.id) return;
        const kind = selection.id.slice(0, selection.id.indexOf(":")) as ExplorerGroupKind;
        setCollapsed((previous) => {
            if (!previous.has(kind)) return previous;
            const next = new Set(previous);
            next.delete(kind);
            return next;
        });
    }, [selection.id]);

    useEffect(() => {
        const index = rows.findIndex((row) => row.rowType === "item" && row.objectId === selection.id);
        if (index >= 0) setActiveIndex(index);
    }, [rows, selection.id]);

    useEffect(() => {
        virtualizer.scrollToIndex(activeIndex, { align: "auto" });
    }, [activeIndex, virtualizer]);

    const toggleGroup = (groupKind: ExplorerGroupKind): void => {
        setCollapsed((previous) => {
            const next = new Set(previous);
            if (next.has(groupKind)) next.delete(groupKind);
            else next.add(groupKind);
            return next;
        });
    };

    const activate = (index: number): void => {
        const row = rows[index];
        if (!row) return;
        if (row.rowType === "group") toggleGroup(row.groupKind);
        else select(row.objectId);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
        const current = rows[activeIndex];
        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                setActiveIndex((index) => Math.min(index + 1, rows.length - 1));
                return;
            case "ArrowUp":
                event.preventDefault();
                setActiveIndex((index) => Math.max(index - 1, 0));
                return;
            case "Home":
                event.preventDefault();
                setActiveIndex(0);
                return;
            case "End":
                event.preventDefault();
                setActiveIndex(Math.max(rows.length - 1, 0));
                return;
            case "ArrowRight":
                event.preventDefault();
                if (current?.rowType === "group") {
                    if (!current.expanded) toggleGroup(current.groupKind);
                    else setActiveIndex((index) => Math.min(index + 1, rows.length - 1));
                }
                return;
            case "ArrowLeft":
                event.preventDefault();
                if (current?.rowType === "group" && current.expanded) {
                    toggleGroup(current.groupKind);
                } else {
                    const parent = findParentGroupIndex(rows, activeIndex);
                    if (parent >= 0) setActiveIndex(parent);
                }
                return;
            case "Enter":
            case " ":
                event.preventDefault();
                activate(activeIndex);
                return;
            default:
                return;
        }
    };

    const activeRowId = rows[activeIndex]?.id;

    return (
        <div
            ref={scrollRef}
            className="explorer-tree"
            role="tree"
            aria-label="Metadata explorer"
            aria-activedescendant={activeRowId}
            tabIndex={0}
            onKeyDown={onKeyDown}
        >
            <div className="explorer-tree__sizer" style={{ height: virtualizer.getTotalSize() }}>
                {virtualizer.getVirtualItems().map((virtualItem) => {
                    const row = rows[virtualItem.index];
                    const selected = row.rowType === "item" && row.objectId === selection.id;
                    const active = virtualItem.index === activeIndex;
                    return (
                        <div
                            key={row.id}
                            id={row.id}
                            role="treeitem"
                            aria-level={row.rowType === "group" ? 1 : 2}
                            aria-expanded={row.rowType === "group" ? row.expanded : undefined}
                            aria-selected={row.rowType === "item" ? selected : undefined}
                            data-active={active || undefined}
                            className={[
                                "explorer-row",
                                row.rowType === "group" ? "explorer-row--group" : "explorer-row--item",
                                selected ? "explorer-row--selected" : "",
                            ]
                                .filter(Boolean)
                                .join(" ")}
                            style={{ transform: `translateY(${virtualItem.start}px)` }}
                            onClick={() => {
                                scrollRef.current?.focus();
                                setActiveIndex(virtualItem.index);
                                activate(virtualItem.index);
                            }}
                        >
                            {row.rowType === "group" ? (
                                <>
                                    <span className="explorer-row__twisty" aria-hidden="true">
                                        {row.expanded ? "▾" : "▸"}
                                    </span>
                                    <span className="explorer-row__label">{row.label}</span>
                                    <span className="explorer-row__count">{row.count}</span>
                                </>
                            ) : (
                                <>
                                    <span className="explorer-row__kind" aria-hidden="true">
                                        {rowGlyph(row.metadataKind)}
                                    </span>
                                    <span className="explorer-row__label">{row.name}</span>
                                </>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function findParentGroupIndex(rows: ExplorerRow[], index: number): number {
    for (let candidate = index - 1; candidate >= 0; candidate -= 1) {
        if (rows[candidate].rowType === "group") return candidate;
    }
    return -1;
}

function rowGlyph(kind: MetadataKind): string {
    if (kind === "entitySet") return "◈";
    if (kind === "action" || kind === "function") return "⚙";
    return "•";
}
