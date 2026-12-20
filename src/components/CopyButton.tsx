import { useCallback, useEffect, useRef, useState } from "react";
import { hostUtilities } from "@/infrastructure/pptb";

/**
 * Copies text through the host clipboard utility. Failures are swallowed: this is a
 * read-only convenience and must never surface as an application error.
 */
export function CopyButton({ value, label = "Copy", title }: { value: string; label?: string; title?: string }): JSX.Element {
    const [copied, setCopied] = useState(false);
    const timer = useRef<number | null>(null);

    useEffect(() => {
        return () => {
            if (timer.current !== null) window.clearTimeout(timer.current);
        };
    }, []);

    const onCopy = useCallback(async () => {
        try {
            await hostUtilities.copyToClipboard(value);
            setCopied(true);
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setCopied(false), 1500);
        } catch {
            setCopied(false);
        }
    }, [value]);

    return (
        <button
            type="button"
            className="copy-button"
            onClick={() => void onCopy()}
            title={title ?? `Copy "${value}" to the clipboard`}
            aria-label={`${label}: ${value}`}
        >
            {copied ? "Copied" : label}
        </button>
    );
}
