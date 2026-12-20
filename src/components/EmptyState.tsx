import type { ReactNode } from "react";

export function EmptyState({
    title,
    children,
    tone = "neutral",
}: {
    title: string;
    children?: ReactNode;
    tone?: "neutral" | "warn" | "error";
}): JSX.Element {
    return (
        <div className={`empty-state empty-state--${tone}`} role="note">
            <p className="empty-state__title">{title}</p>
            {children ? <div className="empty-state__body">{children}</div> : null}
        </div>
    );
}
