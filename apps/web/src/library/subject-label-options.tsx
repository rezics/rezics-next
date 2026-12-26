import { Button } from '@rezics/ui/shadcn/button';
import type { RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import type { LibraryLabelSummary, SubjectLabel } from './subject-labels.ts';
import type { SubjectLabelReviewChoice } from './subject-label-assignment-review/choice';
import { resolveSubjectLabelReviewChoice } from './subject-label-assignment-review/choice';
import { normalizeLibraryLabelName } from './subject-label-name';

const row =
  'ui-control h-auto min-h-11 w-full min-w-0 justify-start gap-2 py-2 text-start whitespace-normal wrap-anywhere aria-pressed:bg-muted';

export function SubjectLabelOptions({
  choices,
  query,
  assignments,
  draft,
  disabled,
  canCreate,
  onReview,
  buttons,
  createButton,
}: {
  choices: LibraryLabelSummary[];
  query: string;
  assignments: SubjectLabel[];
  draft: SubjectLabelReviewChoice | null;
  disabled: boolean;
  canCreate: boolean;
  onReview: (choice: SubjectLabelReviewChoice) => void;
  buttons: RefObject<Map<string, HTMLButtonElement>>;
  createButton: RefObject<HTMLButtonElement | null>;
}) {
  const proposal = resolveSubjectLabelReviewChoice(query, choices);
  const assigned = new Set(assignments.map((item) => item.labelId));
  return (
    <>
      {!choices.length ? (
        <p role="status" className="text-sm text-muted-foreground">
          {normalizeLibraryLabelName(query) ? m.library_subject_label_no_results() : m.library_labels_empty()}
        </p>
      ) : (
        <ul aria-label={m.library_subject_label_input()} className="max-h-[32dvh] divide-y overflow-y-auto px-1">
          {choices.map((choice) => (
            <li key={choice.id}>
              <Button
                type="button"
                variant="ghost"
                className={row}
                ref={(button) => {
                  if (button) buttons.current.set(choice.id, button);
                  else buttons.current.delete(choice.id);
                }}
                disabled={disabled}
                aria-label={choice.name}
                aria-description={assigned.has(choice.id) ? m.library_selected_labels_present() : undefined}
                aria-pressed={draft?.kind === 'existing' && draft.label.id === choice.id}
                onClick={() => onReview({ kind: 'existing', label: choice, rawName: query })}
              >
                <bdi className="min-w-0">{choice.name}</bdi>
                {assigned.has(choice.id) && (
                  <span className="ms-auto text-xs text-muted-foreground">{m.library_selected_labels_present()}</span>
                )}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {canCreate && proposal?.kind === 'proposed' && (
        <Button
          type="button"
          variant="outline"
          ref={createButton}
          disabled={disabled}
          className={row}
          aria-pressed={draft?.kind === 'proposed'}
          onClick={() => onReview(proposal)}
        >
          {m.library_subject_label_create({ name: normalizeLibraryLabelName(query) })}
        </Button>
      )}
    </>
  );
}
