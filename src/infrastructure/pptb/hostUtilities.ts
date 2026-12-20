import type { ToolboxFileDialogFilter, ToolboxNotificationOptions } from "@/types/host";

/**
 * Thin wrapper over the host utilities this tool uses (theme, clipboard, notifications,
 * file export). Kept in the adapter layer so no presentation code touches globals.
 */
export interface HostUtilities {
    getTheme(): Promise<"light" | "dark">;
    copyToClipboard(text: string): Promise<void>;
    notify(options: ToolboxNotificationOptions): Promise<void>;
    saveFile(defaultPath: string, content: string, filters?: ToolboxFileDialogFilter[]): Promise<string | null>;
}

class PptbHostUtilities implements HostUtilities {
    async getTheme(): Promise<"light" | "dark"> {
        return (await globalThis.toolboxAPI?.utils.getCurrentTheme()) ?? "light";
    }

    async copyToClipboard(text: string): Promise<void> {
        await globalThis.toolboxAPI?.utils.copyToClipboard(text);
    }

    async notify(options: ToolboxNotificationOptions): Promise<void> {
        await globalThis.toolboxAPI?.utils.showNotification(options);
    }

    async saveFile(defaultPath: string, content: string, filters?: ToolboxFileDialogFilter[]): Promise<string | null> {
        const api = globalThis.toolboxAPI;
        if (!api) return null;
        return api.fileSystem.saveFile(defaultPath, content, filters);
    }
}

export const hostUtilities: HostUtilities = new PptbHostUtilities();
