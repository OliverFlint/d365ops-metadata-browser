import { EmptyState } from "@/components/EmptyState";

/**
 * Shown when no Operations-enabled connection is selected (design section 8.2). No request is
 * issued in this state.
 */
export function ConnectionGuidance(): JSX.Element {
    return (
        <div className="detail detail--empty">
            <EmptyState title="No Operations connection" tone="error">
                <ol className="guidance-list">
                    <li>Open the Power Platform ToolBox connection manager.</li>
                    <li>Select or create a connection whose type is <strong>Finance &amp; Operations</strong>.</li>
                    <li>Return to this tool; metadata loads automatically once a compatible connection is active.</li>
                </ol>
                <p className="muted">No metadata requests are issued until a compatible connection is selected.</p>
            </EmptyState>
        </div>
    );
}
