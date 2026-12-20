import { useEffect, useState } from "react";
import { hostUtilities } from "@/infrastructure/pptb";

export type HostTheme = "light" | "dark";

/**
 * Reflects the PPTB host theme (design section 4.4) onto the document so CSS can switch
 * palettes. The host theme is authoritative; a system preference is only a pre-load fallback
 * handled in CSS. Colour is never the sole status signal (see `statusPresentation`).
 */
export function useHostTheme(): HostTheme {
    const [theme, setTheme] = useState<HostTheme>("light");

    useEffect(() => {
        let active = true;
        void hostUtilities
            .getTheme()
            .then((value) => {
                if (active) setTheme(value);
            })
            .catch(() => undefined);
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        const root = document.documentElement;
        root.dataset.theme = theme;
        return () => {
            delete root.dataset.theme;
        };
    }, [theme]);

    return theme;
}
