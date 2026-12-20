import { useRef, type KeyboardEvent } from "react";

export interface TabDefinition {
    id: string;
    label: string;
}

/**
 * Accessible tab strip. Arrow keys move between tabs; the active tab is the only one in the
 * tab order and points at its panel with `aria-controls`.
 */
export function Tabs({
    tabs,
    activeId,
    onChange,
    ariaLabel,
}: {
    tabs: TabDefinition[];
    activeId: string;
    onChange: (id: string) => void;
    ariaLabel: string;
}): JSX.Element {
    const refs = useRef<Array<HTMLButtonElement | null>>([]);

    function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
        const currentIndex = tabs.findIndex((tab) => tab.id === activeId);
        if (currentIndex < 0) return;
        let nextIndex = currentIndex;
        if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
        else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = tabs.length - 1;
        else return;
        event.preventDefault();
        const next = tabs[nextIndex];
        onChange(next.id);
        refs.current[nextIndex]?.focus();
    }

    return (
        <div className="tabs" role="tablist" aria-label={ariaLabel} onKeyDown={onKeyDown}>
            {tabs.map((tab, index) => {
                const selected = tab.id === activeId;
                return (
                    <button
                        key={tab.id}
                        ref={(element) => {
                            refs.current[index] = element;
                        }}
                        type="button"
                        role="tab"
                        id={`tab-${tab.id}`}
                        aria-selected={selected}
                        aria-controls={`tabpanel-${tab.id}`}
                        tabIndex={selected ? 0 : -1}
                        className={`tabs__tab${selected ? " tabs__tab--active" : ""}`}
                        onClick={() => onChange(tab.id)}
                    >
                        {tab.label}
                    </button>
                );
            })}
        </div>
    );
}
