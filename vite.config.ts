/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

// PPTB serves a tool's UI from `dist/index.html` through a custom protocol
// (pptb-webview://<toolId>/index.html), so assets must resolve relatively.
export default defineConfig({
    base: "./",
    plugins: [react()],
    resolve: {
        alias: {
            "@": fileURLToPath(new URL("./src", import.meta.url)),
        },
    },
    build: {
        outDir: "dist",
        emptyOutDir: true,
        target: "es2022",
        sourcemap: true,
    },
    worker: {
        format: "es",
    },
    test: {
        globals: true,
        environment: "jsdom",
        setupFiles: ["./tests/setup.ts"],
        include: ["tests/**/*.test.ts", "tests/**/*.test.tsx", "src/**/*.test.ts", "src/**/*.test.tsx"],
        coverage: {
            reporter: ["text", "html"],
            include: ["src/**"],
        },
    },
});
