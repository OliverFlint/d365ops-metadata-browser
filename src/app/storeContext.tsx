import { createContext, useContext, type ReactNode } from "react";
import type { StoreApi, UseBoundStore } from "zustand";
import { useMetadataStore } from "@/state/store";
import type { MetadataStoreState } from "@/state/store";

/**
 * Presentation-side access to the metadata store (design section 8.1).
 *
 * The store is owned by the state workstream; the UI never mutates it directly beyond the
 * public `initialise` / `refresh` / `dispose` actions. A context lets tests inject a store
 * built over a mock transport without editing `src/state`.
 */
export type MetadataStore = UseBoundStore<StoreApi<MetadataStoreState>>;

const MetadataStoreContext = createContext<MetadataStore>(useMetadataStore);

export function MetadataStoreProvider({ store, children }: { store: MetadataStore; children: ReactNode }): JSX.Element {
    return <MetadataStoreContext.Provider value={store}>{children}</MetadataStoreContext.Provider>;
}

export function useMetadataStoreSelector<T>(selector: (state: MetadataStoreState) => T): T {
    return useContext(MetadataStoreContext)(selector);
}
