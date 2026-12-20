# PPTB Operations provider contract (WP0 findings)

Validated against `D:\repos\pptb-desktop-app` (read-only) on 20 December 2026.

> The reference application is the source of truth. This document records the contract the
> tool depends on so implementation is not blocked on assumptions. Do not edit the reference
> repository.

## Host APIs available to a tool webview

| Global | Purpose |
| --- | --- |
| `window.toolboxAPI` | Connections, utils (theme/clipboard/notifications), file system (save/open dialogs), events, settings, invocation, `getToolContext()`. |
| `window.financeOperationsAPI` | Authenticated F&O OData access (see below). |
| `window.TOOLBOX_CONTEXT` | Initial tool context (`connectionId`, `connectionIds`, `connectionUrl`, ...). |

A tool's UI is loaded from `dist/index.html` via `pptb-webview://<toolId>/index.html`, so all
asset URLs must be relative (Vite `base: "./"`).

## `window.financeOperationsAPI`

```ts
declare namespace FinanceOperationsAPI {
    type ConnectionTarget = "primary" | "secondary" | number;
    type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    type Key = Record<string, string | number | boolean | { odataLiteral: string }>;

    interface Options {
        connectionTarget?: ConnectionTarget;
        headers?: Record<string, string>; // custom headers require per-tool consent
        timeoutMs?: number;               // 1_000..120_000; default 30_000, 120_000 for metadata
    }
    interface Response<T = unknown> { status: number; headers: Record<string, string>; body?: T; }
    interface Page<T = Record<string, unknown>> {
        value: T[];
        "@odata.context"?: string;
        "@odata.nextLink"?: string;
        "@odata.count"?: number;
    }
    interface ServiceDocument { value: Array<{ name: string; kind: string; url: string }>; "@odata.context"?: string; }
    interface RequestError {
        name: string; message: string; code?: string;
        status?: number; requestId?: string; retryAfter?: string;
    }
    interface API {
        request<T = unknown>(method: Method, path: string, body?: unknown, options?: Options): Promise<Response<T>>;
        queryData<T = Record<string, unknown>>(path: string, options?: Options): Promise<Page<T>>;
        retrieve<T = Record<string, unknown>>(entitySet: string, key: Key, select?: string[], options?: Options): Promise<T>;
        create<T = Record<string, unknown>>(entitySet: string, data: Record<string, unknown>, options?: Options): Promise<Response<T>>;
        update(entitySet: string, key: Key, data: Record<string, unknown>, options?: Options): Promise<Response>;
        delete(entitySet: string, key: Key, options?: Options): Promise<Response>;
        getServiceDocument(options?: Options): Promise<ServiceDocument>;
        getMetadata(options?: Options): Promise<string>;
    }
}
```

Behaviour confirmed from `src/common/financeOperationsApi.ts` and
`docs/FINANCE_OPERATIONS_CONNECTION_AND_API_PLAN.md`:

- Paths are **relative to `/data`**; absolute URLs are rejected unless they are the selected
  environment's exact `/data` origin. Redirects are rejected.
- `getMetadata()` returns **raw XML text** (a live capture was ~54 MB; the host allows 100 MB and
  a 120 s metadata timeout). Do not force JSON deserialisation of metadata.
- `queryData()` returns exactly **one page**; pass `@odata.nextLink` back to continue.
- Errors are structured `RequestError` objects with `status`, `code`, `requestId`, `retryAfter`
  (custom properties survive the Electron bridge).
- Only GET retries once after a 401; writes are never auto-replayed. Throttling surfaces
  `Retry-After`.

**MVP usage:** this tool is read-only, so it only uses `getMetadata()`, `getServiceDocument()`
and `request("GET", ...)` (for optional `/Metadata/*` REST enrichment).

## Connection lifecycle

- Connections are addressed by slot (`ConnectionTarget`); index 0 is primary. Read them with
  `toolboxAPI.connections.getConnections()` / `getConnection(target)`.
- On connection change the host sends a `toolbox:context` message and emits toolbox events
  (`connection:created|updated|deleted`). Tools subscribe via `toolboxAPI.events.on(...)` and
  must re-read connections and discard stale (previous-connection) results.
- Connection metadata is tool-safe: it never contains tokens.

## Host utilities used

- `toolboxAPI.utils.getCurrentTheme()` → `"light" | "dark"`.
- `toolboxAPI.utils.copyToClipboard(text)`.
- `toolboxAPI.utils.showNotification({ title, body, type, duration })`.
- `toolboxAPI.fileSystem.saveFile(defaultPath, content, filters?)` → saved path or `null`.

## Manifest

`package.json` must declare (validated by `pptb-validate`):

```json
{
    "features": {
        "minAPI": "1.3.0",
        "connections": 1,
        "connectionTypes": ["financeOperations"]
    }
}
```

- `features.minAPI: "1.3.0"` is the first desktop release carrying F&O support.
- `features.connections` is an exact count (0..10) or `{ min, max }`. Legacy `multiConnection` /
  `connectionRequirement` must not be combined with it.
- `features.connectionTypes` is a non-empty unique allow-list; omission means `["dataverse"]`.
- Required review fields: `name`, `version`, `displayName`, `description`, `license`
  (approved OSS list), non-empty `contributors`, and `configurations.repository` +
  `configurations.readmeUrl` (must not be hosted on `github.com`).
- `icon` is an optional relative `.svg` path bundled under `dist/` (Vite copies `public/`).

## WP0 status

The provider contract above is confirmed from the shipped declarations and implementation docs.
Live-sandbox validation (real authenticated metadata retrieval and large-response handling) is
still required before release; record it in the diagnostics/README rather than assuming it.
