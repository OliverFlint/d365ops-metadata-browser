import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * Feature-local selection state (constraint: keep extra state inside `src/features` rather
 * than editing `src/state`). Shared between the explorer tree, global search and the detail
 * panel so a search hit can navigate straight to an object and optionally a field.
 */
export interface ExplorerSelection {
    /** Selected object id (`metadata/model/ids`), or null when nothing is selected. */
    id: string | null;
    /** Field / enum-member / navigation name to focus within the object, when applicable. */
    field: string | null;
}

export interface SelectionController {
    selection: ExplorerSelection;
    select: (id: string, field?: string | null) => void;
    clear: () => void;
}

const SelectionContext = createContext<SelectionController | null>(null);

export function SelectionProvider({ children }: { children: ReactNode }): JSX.Element {
    const [selection, setSelection] = useState<ExplorerSelection>({ id: null, field: null });

    const select = useCallback((id: string, field: string | null = null) => {
        setSelection({ id, field });
    }, []);

    const clear = useCallback(() => setSelection({ id: null, field: null }), []);

    const value = useMemo<SelectionController>(() => ({ selection, select, clear }), [selection, select, clear]);

    return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useSelection(): SelectionController {
    const value = useContext(SelectionContext);
    if (!value) throw new Error("useSelection must be used within a SelectionProvider.");
    return value;
}
