import type { Annotation } from "@/metadata/model";
import { describeAnnotation } from "@/metadata/model";

/**
 * Annotation list for a metadata object. Recognised F&O terms show a friendly label and a
 * formatted value; everything else is preserved verbatim and labelled as such (design §3.1).
 */
export function AnnotationList({ annotations }: { annotations: Annotation[] }): JSX.Element {
    if (annotations.length === 0) {
        return <p className="muted">No annotations declared.</p>;
    }
    return (
        <ul className="annotation-list">
            {annotations.map((annotation, index) => {
                const view = describeAnnotation(annotation);
                return (
                    <li key={`${annotation.term}-${index}`} className="annotation">
                        <span className="annotation__term" title={annotation.term}>
                            {view.label}
                        </span>
                        {view.value !== undefined ? <span className="annotation__value">{view.value}</span> : null}
                        <span className="annotation__meta">
                            {view.vocabulary === "fno" ? "F&O · " : ""}
                            {view.vocabulary === "unknown" ? "unrecognised · " : ""}
                            {annotation.provenance}
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}
