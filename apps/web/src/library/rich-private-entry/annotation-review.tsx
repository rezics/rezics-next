import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import type { PersonalEntry, PersonalEntryFieldChange } from '@rezics/client';
import { m } from '../../paraglide/messages.js';
import type { AnnotationConfirmation, AnnotationField } from './contract';
import { Button } from '@rezics/ui/shadcn/button';

export function AnnotationNote({ value }: { value: string | null }) {
  return value === null ? (
    <span className="text-muted-foreground">{m.library_annotation_no_note()}</span>
  ) : (
    <span className="h-auto block whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</span>
  );
}

export function AnnotationPriority({ value }: { value: number | null }) {
  return value === null ? (
    <span>{m.library_rich_entry_unranked()}</span>
  ) : (
    <span>{m.library_rich_entry_priority_value({ value })}</span>
  );
}

function intendedValue<T>(before: T | null, operand: PersonalEntryFieldChange<T>): T | null {
  if (operand.op === 'unchanged') return before;
  if (operand.op === 'clear') return null;
  return operand.value;
}

function changeText<T>(operand: PersonalEntryFieldChange<T>) {
  if (operand.op === 'unchanged') return m.library_annotation_unchanged();
  if (operand.op === 'clear') return m.library_annotation_clear();
  return m.library_annotation_set();
}

function ReviewField({
  label,
  before,
  after,
  change,
  help,
  editLabel,
  disabled,
  onEdit,
}: {
  label: string;
  before: ReactNode;
  after: ReactNode;
  change: string;
  help: string;
  editLabel: string;
  disabled: boolean;
  onEdit: () => void;
}) {
  return (
    <div className="min-w-0 space-y-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-medium">{label}</h4>
        <span className="rounded-md bg-muted px-2 py-1 text-sm">{change}</span>
      </div>
      <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="mb-2 text-sm font-medium text-muted-foreground">{m.library_annotation_received()}</dt>
          <dd className="h-auto min-w-0 break-words">{before}</dd>
        </div>
        <div className="min-w-0">
          <dt className="mb-2 text-sm font-medium text-muted-foreground">{m.library_annotation_proposed()}</dt>
          <dd className="h-auto min-w-0 break-words">{after}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">{help}</p>
      <Button type="button" variant="outline" className="ui-control w-full sm:w-auto" disabled={disabled} onClick={onEdit}>
        {editLabel}
      </Button>
    </div>
  );
}

type AnnotationReviewProps = {
  subject: { label: string };
  confirmation: AnnotationConfirmation;
  blocked: boolean;
  submitted: boolean;
  onEdit: (field: AnnotationField) => void;
  onSave: () => void;
  onClose: () => void;
  onDiscard: (trigger: HTMLButtonElement) => void;
};

export function AnnotationReview({
  subject,
  confirmation,
  blocked,
  submitted,
  onEdit,
  onSave,
  onClose,
  onDiscard,
}: AnnotationReviewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const { entry, body } = confirmation;
  return (
    <section aria-labelledby={id + '-heading'} className="min-w-0 space-y-4 rounded-md border p-4">
      <div>
        <h3 ref={heading} tabIndex={-1} id={id + '-heading'} className="font-semibold outline-none">
          {m.library_annotation_review_title()}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">{m.library_annotation_review_scope()}</p>
      </div>
      <dl className="rounded-md bg-muted p-3">
        <dt className="text-sm font-medium">{m.library_annotation_subject()}</dt>
        <dd className="h-auto mt-1 break-words font-semibold">{subject.label}</dd>
      </dl>
      <ReviewField
        label={m.library_rich_entry_note()}
        before={<AnnotationNote value={entry.note} />}
        after={<AnnotationNote value={intendedValue(entry.note, body.note)} />}
        change={changeText(body.note)}
        help={
          body.note.op === 'unchanged'
            ? m.library_annotation_note_preserved()
            : body.note.op === 'clear'
              ? m.library_annotation_note_cleared()
              : m.library_annotation_note_replaced()
        }
        editLabel={m.library_annotation_edit_note()}
        disabled={submitted}
        onEdit={() => onEdit('note')}
      />
      <ReviewField
        label={m.library_rich_entry_priority()}
        before={<AnnotationPriority value={entry.priority} />}
        after={<AnnotationPriority value={intendedValue(entry.priority, body.priority)} />}
        change={changeText(body.priority)}
        help={
          body.priority.op === 'unchanged'
            ? m.library_annotation_priority_preserved()
            : body.priority.op === 'clear'
              ? m.library_annotation_priority_cleared()
              : m.library_annotation_priority_replaced()
        }
        editLabel={m.library_annotation_edit_priority()}
        disabled={submitted}
        onEdit={() => onEdit('priority')}
      />
      <p className="text-sm text-muted-foreground">{m.library_annotation_review_exact()}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          type="button"
          variant="default"
          className="ui-control w-full sm:w-auto"
          disabled={blocked || submitted}
          onClick={onSave}
        >
          {m.library_rich_entry_save()}
        </Button>
        <Button type="button" variant="outline" className="ui-control w-full sm:w-auto" disabled={submitted} onClick={onClose}>
          {m.library_annotation_back()}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="ui-control w-full sm:w-auto"
          disabled={submitted}
          onClick={(event) => onDiscard(event.currentTarget)}
        >
          {m.library_annotation_discard()}
        </Button>
      </div>
      {blocked && !submitted ? (
        <p role="status" className="text-sm">
          {m.library_annotation_review_blocked()}
        </p>
      ) : null}
    </section>
  );
}

/** Confirmed values are rendered from the native response, never from the submitted draft. */
export function AnnotationSaved({
  entry,
  heading,
  target,
}: {
  target: string;
  entry: PersonalEntry;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <div className="space-y-3 border-t border-border pt-3" role="status">
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-20 font-semibold">
        {m.library_annotation_saved()}
      </h3>
      <p className="text-sm wrap-anywhere">
        <bdi>{target}</bdi>
      </p>
      <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="mb-1 text-sm font-medium">{m.library_rich_entry_note()}</dt>
          <dd>
            <AnnotationNote value={entry.note} />
          </dd>
        </div>
        <div>
          <dt className="mb-1 text-sm font-medium">{m.library_rich_entry_priority()}</dt>
          <dd>
            <AnnotationPriority value={entry.priority} />
          </dd>
        </div>
      </dl>
    </div>
  );
}
