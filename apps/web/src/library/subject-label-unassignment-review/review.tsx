import { Button } from '@rezics/ui/shadcn/button';
import { useId, type Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import type { SlotLifetime } from '../subject-library-current-origin';
import type { SubjectReference } from '../subject-ref';
import type { SubjectLabel } from '../subject-labels.ts';
import { LabelRelationship } from '../subject-label-assignment-review/relationship';

export type SubjectLabelReviewBasis = {
  subjectId: string;
  assignmentId: string;
  labelId: string;
  revision: number;
};

/** Private, one-assignment display evidence. The Label name is presentation, never identity. */
export type ReviewedSubjectLabel = SubjectLabelReviewBasis & {
  subjectLabel: string;
  labelName: string;
  locale: string;
  originKey: string;
  lifetime: SlotLifetime;
};

export function captureSubjectLabelReview(
  subject: SubjectReference,
  locale: string,
  assignment: SubjectLabel,
  originKey: string,
  lifetime: SlotLifetime,
): ReviewedSubjectLabel {
  return {
    subjectId: subject.id,
    assignmentId: assignment.id,
    labelId: assignment.labelId,
    revision: assignment.revision,
    subjectLabel: subject.label,
    labelName: assignment.name,
    locale,
    originKey,
    lifetime,
  };
}

/** A confirmation is valid only for the same received relationship and exact private read lifetime. */
export function subjectLabelReviewIsCurrent(
  review: ReviewedSubjectLabel,
  input: {
    subject: SubjectReference;
    locale: string;
    assignments: readonly SubjectLabel[] | null;
    originKey: string;
    lifetime: SlotLifetime;
  },
): boolean {
  return (
    review.subjectId === input.subject.id &&
    review.locale === input.locale &&
    review.originKey === input.originKey &&
    review.lifetime === input.lifetime &&
    input.lifetime.current('library_label.assignment_list', 'library_label.unassign') &&
    !!input.assignments?.some(
      (assignment) =>
        assignment.id === review.assignmentId &&
        assignment.labelId === review.labelId &&
        assignment.revision === review.revision,
    )
  );
}

export function SubjectLabelUnassignmentReview({
  review,
  canConfirm,
  actionRef,
  onConfirm,
  onCancel,
}: {
  review: ReviewedSubjectLabel | null;
  canConfirm: boolean;
  actionRef?: Ref<HTMLButtonElement>;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const headingId = useId();
  if (!review) return null;
  return (
    <section
      aria-labelledby={headingId}
      data-subject-label-review-card
      className="grid min-w-0 max-w-2xl basis-full scroll-my-20 gap-2 rounded-xl border bg-muted/20 p-3 [overflow-wrap:anywhere]"
    >
      <h2 id={headingId} className="m-0 font-semibold">
        {m.library_subject_label_unassign_review_heading()}
      </h2>
      <LabelRelationship subjectName={review.subjectLabel} labelName={review.labelName} />
      <p className="text-sm text-muted-foreground">{m.library_subject_label_review_effect()}</p>
      <p className="text-sm text-muted-foreground">{m.library_labels_member_scope()}</p>
      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
        <Button
          type="button"
          aria-description={m.library_subject_label_review_relationship({
            name: review.labelName,
            subject: review.subjectLabel,
          })}
          data-subject-label-review-confirm
          ref={actionRef}
          disabled={!canConfirm}
          variant="default"
          className="ui-control"
          onClick={() => {
            if (canConfirm) onConfirm();
          }}
        >
          {m.library_subject_label_review_remove()}
        </Button>
        <Button
          type="button"
          data-subject-label-review-cancel
          variant="outline"
          className="ui-control"
          onClick={onCancel}
        >
          {m.library_subject_label_review_keep()}
        </Button>
      </div>
    </section>
  );
}
