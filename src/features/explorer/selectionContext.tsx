import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * Feature-local selection and open-tab state (constraint: keep extra state inside `src/features`
 * rather than editing `src/state`).
 *
 * The main panel is tabbed: selecting an object from the explorer or search opens it in its own
 * tab, or switches to the existing tab when the object is already open. Each tab remembers the
 * inner view (section) and the field to focus so switching tabs restores what was shown.
 */

export interface ExplorerSelection {
    /** Active object id (`metadata/model/ids`), or null when no tab is open. */
    id: string | null;
    /** Field / enum-member / navigation name to focus within the active object, when applicable. */
    field: string | null;
}

export interface OpenObjectTab {
    /** Object id. */
    id: string;
    /** Field to focus when the tab is shown. */
    field: string | null;
    /** Inner view (tab) the object was last showing, or null to use the object's default. */
    section: string | null;
}

export interface SelectionController {
    selection: ExplorerSelection;
    openTabs: OpenObjectTab[];
    activeId: string | null;
    /** Open the object in a tab, or switch to its existing tab. */
    select: (id: string, field?: string | null) => void;
    /** Switch to an already-open tab without changing its focused field. */
    activateTab: (id: string) => void;
    closeTab: (id: string) => void;
    closeAllTabs: () => void;
    /** Record the inner view a tab is showing so it is restored when the tab is revisited. */
    setTabSection: (id: string, section: string) => void;
    /** Drop tabs whose objects are not present in the current snapshot. */
    retainTabs: (validIds: ReadonlySet<string>) => void;
    clear: () => void;
}

interface TabState {
    tabs: OpenObjectTab[];
    activeId: string | null;
}

const SelectionContext = createContext<SelectionController | null>(null);

export function SelectionProvider({ children }: { children: ReactNode }): JSX.Element {
    const [state, setState] = useState<TabState>({ tabs: [], activeId: null });

    const select = useCallback((id: string, field: string | null = null) => {
        setState((previous) => {
            const index = previous.tabs.findIndex((tab) => tab.id === id);
            if (index >= 0) {
                const existing = previous.tabs[index];
                if (previous.activeId === id && existing.field === field) return previous;
                const tabs = previous.tabs.map((tab, position) => (position === index ? { ...tab, field } : tab));
                return { tabs, activeId: id };
            }
            return { tabs: [...previous.tabs, { id, field, section: null }], activeId: id };
        });
    }, []);

    const activateTab = useCallback((id: string) => {
        setState((previous) => (previous.activeId === id || !previous.tabs.some((tab) => tab.id === id) ? previous : { ...previous, activeId: id }));
    }, []);

    const setTabSection = useCallback((id: string, section: string) => {
        setState((previous) => {
            const index = previous.tabs.findIndex((tab) => tab.id === id);
            if (index < 0 || previous.tabs[index].section === section) return previous;
            const tabs = previous.tabs.map((tab, position) => (position === index ? { ...tab, section } : tab));
            return { ...previous, tabs };
        });
    }, []);

    const closeTab = useCallback((id: string) => {
        setState((previous) => {
            const index = previous.tabs.findIndex((tab) => tab.id === id);
            if (index < 0) return previous;
            const tabs = previous.tabs.filter((tab) => tab.id !== id);
            const next = tabs[Math.min(index, tabs.length - 1)];
            const activeId = previous.activeId === id ? (next?.id ?? null) : previous.activeId;
            return { tabs, activeId };
        });
    }, []);

    const closeAllTabs = useCallback(() => setState({ tabs: [], activeId: null }), []);

    const retainTabs = useCallback((validIds: ReadonlySet<string>) => {
        setState((previous) => {
            const tabs = previous.tabs.filter((tab) => validIds.has(tab.id));
            if (tabs.length === previous.tabs.length) return previous;
            const activeId = previous.activeId && validIds.has(previous.activeId) ? previous.activeId : (tabs[tabs.length - 1]?.id ?? null);
            return { tabs, activeId };
        });
    }, []);

    const value = useMemo<SelectionController>(() => {
        const active = state.tabs.find((tab) => tab.id === state.activeId);
        return {
            selection: { id: state.activeId, field: active?.field ?? null },
            openTabs: state.tabs,
            activeId: state.activeId,
            select,
            activateTab,
            closeTab,
            closeAllTabs,
            setTabSection,
            retainTabs,
            clear: closeAllTabs,
        };
    }, [state, select, activateTab, closeTab, closeAllTabs, setTabSection, retainTabs]);

    return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useSelection(): SelectionController {
    const value = useContext(SelectionContext);
    if (!value) throw new Error("useSelection must be used within a SelectionProvider.");
    return value;
}
