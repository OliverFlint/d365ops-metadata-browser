import type { StatusPresentation } from "@/app/statusPresentation";

/**
 * Status chip that pairs a colour tone with a glyph and text label, so state is never
 * conveyed by colour alone (design section 9, accessibility).
 */
export function StatusIndicator({ presentation, className }: { presentation: StatusPresentation; className?: string }): JSX.Element {
    return (
        <span
            className={`status-indicator status-indicator--${presentation.tone}${className ? ` ${className}` : ""}`}
            role="status"
            aria-label={`${presentation.label}: ${presentation.description}`}
            title={presentation.description}
        >
            <span className="status-indicator__symbol" aria-hidden="true">
                {presentation.symbol}
            </span>
            <span className="status-indicator__label">{presentation.label}</span>
        </span>
    );
}
