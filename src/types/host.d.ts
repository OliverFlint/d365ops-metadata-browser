/**
 * Minimal ambient declarations for the PPTB host globals this tool consumes.
 *
 * These mirror the shipped `@pptb/types` declarations (validated in WP0) but only the
 * subset the tool uses, so the repository does not vendor third-party declaration files.
 * Only `src/infrastructure/pptb/` may reference these globals directly.
 */

export type ConnectionTarget = "primary" | "secondary" | number;
export type FinanceOperationsMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface FinanceOperationsOptions {
    connectionTarget?: ConnectionTarget;
    headers?: Record<string, string>;
    timeoutMs?: number;
}

export interface FinanceOperationsResponse<T = unknown> {
    status: number;
    headers: Record<string, string>;
    body?: T;
}

export interface FinanceOperationsPage<T = Record<string, unknown>> {
    value: T[];
    "@odata.context"?: string;
    "@odata.nextLink"?: string;
    "@odata.count"?: number;
}

export interface FinanceOperationsServiceDocument {
    value: Array<{ name: string; kind: string; url: string }>;
    "@odata.context"?: string;
}

export interface FinanceOperationsAPI {
    request<T = unknown>(method: FinanceOperationsMethod, path: string, body?: unknown, options?: FinanceOperationsOptions): Promise<FinanceOperationsResponse<T>>;
    queryData<T = Record<string, unknown>>(path: string, options?: FinanceOperationsOptions): Promise<FinanceOperationsPage<T>>;
    getServiceDocument(options?: FinanceOperationsOptions): Promise<FinanceOperationsServiceDocument>;
    getMetadata(options?: FinanceOperationsOptions): Promise<string>;
}

export interface ToolboxConnection {
    connectionType?: "dataverse" | "financeOperations";
    id: string;
    name: string;
    url: string;
    environment?: "Dev" | "Test" | "UAT" | "Production";
    category?: string;
}

export interface ToolboxToolContext {
    toolId: string | null;
    instanceId?: string | null;
    connectionUrl: string | null;
    connectionId?: string | null;
    connectionIds?: Array<string | null>;
    connectionUrls?: Array<string | null>;
}

export interface ToolboxNotificationOptions {
    title: string;
    body: string;
    type?: "info" | "success" | "warning" | "error";
    duration?: number;
}

export interface ToolboxFileDialogFilter {
    name: string;
    extensions: string[];
}

export interface ToolboxEventPayload {
    event: string;
    data: unknown;
    timestamp: string;
}

export interface ToolboxAPI {
    connections: {
        getConnections: () => Promise<Array<ToolboxConnection | null>>;
        getConnection: (target: ConnectionTarget) => Promise<ToolboxConnection | null>;
        getActiveConnection: () => Promise<ToolboxConnection | null>;
    };
    utils: {
        getCurrentTheme: () => Promise<"light" | "dark">;
        copyToClipboard: (text: string) => Promise<void>;
        showNotification: (options: ToolboxNotificationOptions) => Promise<void>;
    };
    fileSystem: {
        saveFile: (defaultPath: string, content: string, filters?: ToolboxFileDialogFilter[]) => Promise<string | null>;
    };
    events: {
        on: (callback: (event: string, payload: ToolboxEventPayload) => void) => void;
        off: (callback: (event: string, payload: ToolboxEventPayload) => void) => void;
    };
    getToolContext: () => Promise<ToolboxToolContext>;
}

declare global {
    interface Window {
        toolboxAPI: ToolboxAPI;
        financeOperationsAPI: FinanceOperationsAPI;
        TOOLBOX_CONTEXT?: ToolboxToolContext;
    }
    // eslint-disable-next-line no-var
    var toolboxAPI: ToolboxAPI;
    // eslint-disable-next-line no-var
    var financeOperationsAPI: FinanceOperationsAPI;
}
