import type { Annotation } from "@/metadata/model";

export function AnnotationList({ annotations }: { annotations: Annotation[] }): JSX.Element {
    if (annotations.length === 0) {
        return <p className="muted">No annotations declared.</p>;
    }
    return (
        <ul className="annotation-list">
            {annotations.map((annotation, index) => (
                <li key={`${annotation.term}-${index}`} className="annotation">
                    <span className="annotation__term">{annotation.term}</span>
                    {annotation.value !== undefined ? <span className="annotation__value">{annotation.value}</span> : null}
                    <span className="annotation__meta">
                        {annotation.kind === "unknown" ? "unrecognised" : "term"} · {annotation.provenance}
                    </span>
                </li>
            ))}
        </ul>
    );
}
