import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { SubjectLabelReview } from './choice';
import { shelfHref } from '../shelf/shelf-params';
import { LabelRelationship } from './relationship';

const actionClass = 'ui-control min-w-0';

export function SubjectLabelAssignmentReview({
  review,
  subjectName,
  alreadyAssigned,
  applyAction,
  removalAction,
  onEdit,
  onDiscard,
}: {
  review: SubjectLabelReview;
  subjectName: string;
  alreadyAssigned: boolean;
  applyAction: ReactNode;
  removalAction?: ReactNode;
  onEdit: () => void;
  onDiscard: () => void;
}) {
  const titleId = useId();
  const effectId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const existing = review.choice.kind === 'existing';
  const choiceName = review.choice.kind === 'existing' ? review.choice.label.name : review.choice.name;

  useEffect(() => {
    heading.current?.focus();
    heading.current?.parentElement?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  return (
    <section
      data-subject-label-review
      data-choice-kind={review.choice.kind}
      role="region"
      aria-labelledby={titleId}
      aria-describedby={effectId}
      className="mt-2 grid min-w-0 scroll-my-20 gap-2 rounded-xl border bg-muted/20 p-3 [overflow-wrap:anywhere]"
    >
      <h2
        id={titleId}
        ref={heading}
        tabIndex={-1}
        className="rounded-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {m.library_subject_label_review_heading()}
      </h2>
      <LabelRelationship subjectName={subjectName} labelName={choiceName} />
      <div className="min-w-0 space-y-3">
        <div id={effectId} className="min-w-0 space-y-2 text-sm text-muted-foreground">
          <p>{alreadyAssigned ? m.library_labels_member_scope() : m.library_labels_assignment_effect()}</p>
          {!alreadyAssigned ? (
            <p>
              {existing
                ? m.library_subject_label_review_existing_note()
                : m.library_subject_label_review_proposal_note()}
            </p>
          ) : null}
          {alreadyAssigned ? <p role="status">{m.library_subject_label_review_already_assigned()}</p> : null}
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          {review.choice.kind === 'existing' ? (
            <a
              href={shelfHref(review.origin.locale, { label: review.choice.label.id })}
              className={buttonVariants({ variant: 'link', className: `${actionClass} me-auto px-0` })}
            >
              {m.library_labels_view_members()}
            </a>
          ) : null}
          {alreadyAssigned ? removalAction : applyAction}
          <Button
            type="button"
            variant="outline"
            className={actionClass}
            onClick={onEdit}
            data-subject-label-review-edit
          >
            {m.library_subject_label_review_edit()}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={actionClass}
            onClick={onDiscard}
            data-subject-label-review-discard
          >
            {m.library_subject_label_review_discard()}
          </Button>
        </div>
      </div>
    </section>
  );
}
