import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "@/app/App";
import { createMetadataStore } from "@/state/store";
import type { OperationsMetadataTransport } from "@/infrastructure/pptb";

/**
 * UI integration tests. The store transport is mocked, and the metadata source / search index
 * (currently stubs in `src/metadata`) are mocked so the shell, explorer, detail views and search
 * can be exercised against a representative graph.
 */

const state = vi.hoisted(() => ({ failNext: false }));

const connection = { connectionId: "c1", environmentUrl: "https://env.example.dynamics.com", name: "F&O Sandbox" };

vi.mock("@/metadata/sources/metadataSource", async () => {
    const { sampleGraph } = await import("../../fixtures/sampleGraph");
    return {
        loadODataMetadata: async (_transport: unknown, generation: number) => {
            if (state.failNext) {
                return { diagnostics: [{ severity: "error", code: "metadata-retrieval-failed", message: "Simulated refresh failure." }] };
            }
            return {
                snapshot: {
                    generation,
                    connection: { connectionId: "c1", environmentUrl: "https://env.example.dynamics.com", name: "F&O Sandbox" },
                    retrievedAt: "2026-12-20T10:00:00.000Z",
                    graph: sampleGraph(),
                    rawXml: "<edmx:Edmx><edmx:DataServices /></edmx:Edmx>",
                    diagnostics: [],
                },
                diagnostics: [],
            };
        },
    };
});

interface MockEntry {
    id: string;
    kind: string;
    name: string;
    qualifiedName: string;
    field?: string;
}

vi.mock("@/metadata/search/searchIndex", () => ({
    buildSearchIndex: (graph: {
        entityTypes: Array<{ id: string; name: string; qualifiedName: string; properties: Array<{ name: string }> }>;
        entitySets: Array<{ id: string; name: string; qualifiedName: string }>;
        enumTypes: Array<{ id: string; name: string; qualifiedName: string }>;
        complexTypes: Array<{ id: string; name: string; qualifiedName: string }>;
        operations: Array<{ id: string; kind: string; name: string; qualifiedName: string }>;
    }) => {
        const entries: MockEntry[] = [];
        for (const type of graph.entityTypes) {
            entries.push({ id: type.id, kind: "entityType", name: type.name, qualifiedName: type.qualifiedName });
            for (const property of type.properties) {
                entries.push({ id: type.id, kind: "entityType", name: type.name, qualifiedName: type.qualifiedName, field: property.name });
            }
        }
        for (const set of graph.entitySets) entries.push({ id: set.id, kind: "entitySet", name: set.name, qualifiedName: set.qualifiedName });
        for (const type of graph.enumTypes) entries.push({ id: type.id, kind: "enumType", name: type.name, qualifiedName: type.qualifiedName });
        for (const type of graph.complexTypes) entries.push({ id: type.id, kind: "complexType", name: type.name, qualifiedName: type.qualifiedName });
        for (const operation of graph.operations)
            entries.push({ id: operation.id, kind: operation.kind, name: operation.name, qualifiedName: operation.qualifiedName });
        return { entries };
    },
    querySearchIndex: (index: { entries: MockEntry[] }, query: string, options: { limit?: number } = {}) => {
        const needle = query.toLowerCase();
        const matches = index.entries.filter(
            (entry) => entry.name.toLowerCase().includes(needle) || (entry.field ?? "").toLowerCase().includes(needle),
        );
        return matches.slice(0, options.limit ?? matches.length).map((entry, position) => ({
            ...entry,
            score: 1 - position * 0.01,
            matchedOn: entry.field ? "field" : "name",
        }));
    },
}));

function transportFor(activeConnection: typeof connection | null): OperationsMetadataTransport {
    return {
        getConnection: async () => activeConnection,
        get: async () => ({ status: 200, body: "<edmx:Edmx/>" }),
        onConnectionChanged: () => () => undefined,
    };
}

function renderApp(activeConnection: typeof connection | null = connection) {
    const store = createMetadataStore(transportFor(activeConnection));
    return render(<App store={store} />);
}

beforeAll(() => {
    // jsdom performs no layout, so give elements a measurable viewport for the virtualiser
    // (`getRect` in @tanstack/virtual-core reads `clientWidth`/`clientHeight`).
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 600 });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 800 });
    Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
        configurable: true,
        value: () => ({ width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }),
    });
    Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: () => undefined });
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: () => undefined });
    if (!("ResizeObserver" in globalThis)) {
        Object.defineProperty(globalThis, "ResizeObserver", {
            configurable: true,
            value: class {
                observe(): void {}
                unobserve(): void {}
                disconnect(): void {}
            },
        });
    }
});

describe("App shell", () => {
    beforeEach(() => {
        state.failNext = false;
    });

    it("renders entity sets grouped by kind once metadata loads", async () => {
        renderApp();
        expect(await screen.findByText("Data entities")).toBeTruthy();
        expect(screen.getByText("CustomersV3")).toBeTruthy();
        expect(screen.getByRole("status", { name: /^Ready:/ })).toBeTruthy();
    });

    it("shows the detail tabs and fields when an entity set is selected", async () => {
        const user = userEvent.setup();
        renderApp();
        const row = await screen.findByRole("treeitem", { name: "CustomersV3" });
        await user.click(row);

        expect(await screen.findByRole("tab", { name: "Fields" })).toBeTruthy();
        await user.click(screen.getByRole("tab", { name: "Fields" }));
        expect(screen.getByText("CustomerAccount")).toBeTruthy();
    });

    it("searches metadata and navigates to the selected hit", async () => {
        const user = userEvent.setup();
        renderApp();
        await screen.findByText("Data entities");

        const input = screen.getByRole("combobox", { name: "Search all metadata" });
        await user.type(input, "CustomerGroup");

        const listbox = await screen.findByRole("listbox", { name: "Search results" });
        const options = within(listbox).getAllByRole("option");
        expect(options.length).toBeGreaterThan(0);

        await user.click(options[0]);
        expect(await screen.findByRole("heading", { level: 2, name: "CustomerGroups" })).toBeTruthy();
    });

    it("shows connection guidance when no compatible connection is selected", async () => {
        renderApp(null);
        expect(await screen.findByText("No Operations connection")).toBeTruthy();
    });

    it("shows a prominent stale warning when a same-connection refresh fails", async () => {
        const user = userEvent.setup();
        renderApp();
        await screen.findByText("Data entities");

        state.failNext = true;
        await user.click(screen.getByRole("button", { name: "Refresh" }));

        expect(await screen.findByRole("alert")).toBeTruthy();
        expect(screen.getByText(/Stale data/)).toBeTruthy();
    });

    it("opens each object in its own tab and reuses an already-open tab", async () => {
        const user = userEvent.setup();
        renderApp();
        await screen.findByText("Data entities");

        await user.click(screen.getByRole("treeitem", { name: "CustomersV3" }));
        const tablist = await screen.findByRole("tablist", { name: "Open objects" });
        expect(within(tablist).getAllByRole("tab")).toHaveLength(1);
        expect(within(tablist).getByRole("tab", { name: "CustomersV3" })).toBeTruthy();

        // Selecting the same object again switches to the existing tab instead of adding one.
        await user.click(screen.getByRole("treeitem", { name: "CustomersV3" }));
        expect(within(tablist).getAllByRole("tab")).toHaveLength(1);

        // A different object opens a second tab.
        await user.click(screen.getByRole("treeitem", { name: "CustomerV3" }));
        expect(within(tablist).getAllByRole("tab")).toHaveLength(2);
        expect(await screen.findByRole("heading", { level: 2, name: "CustomerV3" })).toBeTruthy();

        // Switching back to the first tab restores that object's detail.
        await user.click(within(tablist).getByRole("tab", { name: "CustomersV3" }));
        expect(await screen.findByRole("heading", { level: 2, name: "CustomersV3" })).toBeTruthy();
    });

    it("closes a tab and activates a remaining one", async () => {
        const user = userEvent.setup();
        renderApp();
        await screen.findByText("Data entities");

        await user.click(screen.getByRole("treeitem", { name: "CustomersV3" }));
        await user.click(screen.getByRole("treeitem", { name: "CustomerV3" }));
        const tablist = await screen.findByRole("tablist", { name: "Open objects" });
        expect(within(tablist).getAllByRole("tab")).toHaveLength(2);

        await user.click(within(tablist).getByRole("button", { name: "Close CustomerV3 tab" }));

        expect(within(tablist).getAllByRole("tab")).toHaveLength(1);
        expect(await screen.findByRole("heading", { level: 2, name: "CustomersV3" })).toBeTruthy();
    });
});
