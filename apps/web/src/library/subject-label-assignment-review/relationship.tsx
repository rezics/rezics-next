import { TagIcon } from 'lucide-react';
import { m } from '../../paraglide/messages.js';

/** Presentation only: command identity and currentness stay with the originating review. */
export function LabelRelationship({ subjectName, labelName }: { subjectName: string; labelName: string }) {
  return (
    <dl className="@container min-w-0 divide-y" data-label-relationship>
      <div className="grid min-w-0 gap-1 py-2 @xs:grid-cols-[5rem_minmax(0,1fr)] @xs:gap-x-3">
        <dt className="text-sm text-muted-foreground">{m.library_labels_review_subject()}</dt>
        <dd
          className="min-w-0 whitespace-pre-wrap break-words font-medium [overflow-wrap:anywhere]"
          dir="auto"
          data-label-review-subject
        >
          {subjectName}
        </dd>
      </div>
      <div className="grid min-w-0 gap-1 py-2 @xs:grid-cols-[5rem_minmax(0,1fr)] @xs:gap-x-3">
        <dt className="flex items-start gap-1.5 text-sm text-muted-foreground">
          <TagIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          {m.library_labels_review_label()}
        </dt>
        <dd
          className="min-w-0 whitespace-pre-wrap break-words font-medium [overflow-wrap:anywhere]"
          dir="auto"
          data-subject-label-review-name
        >
          {labelName}
        </dd>
      </div>
    </dl>
  );
}
