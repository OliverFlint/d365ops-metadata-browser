import { useRef, type KeyboardEvent } from "react";
import type { MetadataKind } from "@/metadata/model";
import { KIND_LABELS } from "@/components/KindBadge";

/**
 * Tab strip for the main panel: one tab per open object (design section 4). Arrow keys move
 * between tabs, Home/End jump to the ends, and each tab has its own close button.
 */

export interface DetailTabItem {
    id: string;
    label: string;
    kind: MetadataKind;
}

function domId(prefix: string, id: string): string {
    return `${prefix}-${id.replace(/[^\w-]+/g, "_")}`;
}

export function tabButtonId(id: string): string {
    return domId("object-tab", id);
}

export function tabPanelId(id: string): string {
    return domId("object-panel", id);
}

export function DetailTabs({
    items,
    activeId,
    onActivate,
    onClose,
    onCloseAll,
}: {
    items: DetailTabItem[];
    activeId: string | null;
    onActivate: (id: string) => void;
    onClose: (id: string) => void;
    onCloseAll: () => void;
}): JSX.Element {
    const refs = useRef<Array<HTMLButtonElement | null>>([]);
    const activeIndex = items.findIndex((item) => item.id === activeId);

    function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
        if (items.length === 0) return;
        const current = activeIndex < 0 ? 0 : activeIndex;
        let nextIndex: number | null = null;
        if (event.key === "ArrowRight") nextIndex = (current + 1) % items.length;
        else if (event.key === "ArrowLeft") nextIndex = (current - 1 + items.length) % items.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = items.length - 1;
        if (nextIndex === null) return;
        event.preventDefault();
        const next = items[nextIndex];
        onActivate(next.id);
        refs.current[nextIndex]?.focus();
    }

    return (
        <div className="detail-tabs" role="tablist" aria-label="Open objects" onKeyDown={onKeyDown}>
            {items.map((item, index) => {
                const selected = item.id === activeId;
                return (
                    <div key={item.id} className={`detail-tabs__item${selected ? " detail-tabs__item--active" : ""}`} role="presentation">
                        <button
                            ref={(element) => {
                                refs.current[index] = element;
                            }}
                            type="button"
                            role="tab"
                            id={tabButtonId(item.id)}
                            aria-selected={selected}
                            aria-controls={tabPanelId(item.id)}
                            tabIndex={selected ? 0 : -1}
                            className="detail-tabs__tab"
                            title={`${KIND_LABELS[item.kind]}: ${item.label}`}
                            onClick={() => onActivate(item.id)}
                        >
                            {item.label}
                        </button>
                        <button
                            type="button"
                            className="detail-tabs__close"
                            aria-label={`Close ${item.label} tab`}
                            title="Close tab"
                            onClick={() => onClose(item.id)}
                        >
                            <span aria-hidden="true">×</span>
                        </button>
                    </div>
                );
            })}
            {items.length > 1 ? (
                <button type="button" className="detail-tabs__close-all" onClick={onCloseAll}>
                    Close all
                </button>
            ) : null}
        </div>
    );
}
