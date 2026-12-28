import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { useRecordDefault } from '../../library/record-audience';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import {
  BookRatingQuestions,
  bookRatingText,
  isStarRating,
  CoverRatingContext,
  GuestRatingLink,
  ratingTriggerClass,
  RatingTriggerLabel,
} from './book-rating-stars';
import { PersonalQuestions, type PersonalRetry } from './personal-questions';
import type { SubjectPersonalLease } from './subject-personal-reader';
import { OverviewContext } from './overview-context';
import type { RatingControlState } from './rating-control-view';
import { ReadingDomainContext } from './reading-overview';
import type { RatingQuestion } from './subject-ratings';

/** Open the personal score without placing an editable draft in the public review list. */
export function CoverRating({
  score,
  saved,
  binding,
  inDialog,
  state,
  question,
  locale,
  returnTo,
  pending,
  recovering,
  failure,
  children,
  fallback,
}: {
  score: number | undefined;
  saved: number;
  binding?: SubjectPersonalLease;
  inDialog: boolean;
  state: RatingControlState;
  question: RatingQuestion;
  locale: string;
  returnTo: string;
  pending: boolean;
  recovering: boolean;
  failure: string | null;
  children: ReactNode;
  fallback: ReactNode;
}) {
  // Request the preference before a new rating draft is opened.
  useRecordDefault('rating');
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const open = openedAt === saved;
  const trigger = useRef<HTMLButtonElement>(null);
  const retry = useRef<PersonalRetry | null>(null);
  const cover = useContext(CoverRatingContext);
  const questions = useContext(BookRatingQuestions);
  const page = useContext(OverviewContext);
  const hasQuestions = !!(cover && questions?.first && questions.subjectId === page?.subject);
  const book = useContext(ReadingDomainContext) === 'book';
  // Series and volumes share the book layout. Only the bound Book owns this private editor.
  const personalBook =
    book && page?.subjectType === 'schema:Book' && page.subject === binding?.subjectId && question.grain === 'work';
  const options = { locale: locale as never };
  const label = book ? m.subject_book_rate_label({}, options) : m.work_rating_rate({}, options);
  const edit = () => setOpenedAt(saved);
  const secondary = useSecondaryAction(edit, pending);
  if (!cover && (!inDialog || (state.kind !== 'ready' && !recovering))) return children;
  if (state.kind === 'signed-out')
    return (
      <div data-slot="rating-control-reserved">
        <GuestRatingLink locale={locale} returnTo={returnTo} />
      </div>
    );
  if (state.kind !== 'ready' && !recovering)
    return (
      <>
        {children}
        {state.kind === 'unknown' && fallback}
      </>
    );
  const text = pending
    ? m.subject_rating_control_saving({}, options)
    : recovering
      ? m.subject_rating_control_label({}, options)
      : score !== undefined
        ? bookRatingText(score, locale, hasQuestions)
        : label;
  return (
    <div data-slot="rating-control-reserved" aria-busy={pending}>
      <Button
        ref={trigger}
        {...secondary}
        aria-keyshortcuts="Shift+F10"
        type="button"
        variant="ghost"
        data-slot="personal-rating-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={ratingTriggerClass}
        onClick={edit}
      >
        <RatingTriggerLabel text={text} />
      </Button>
      {!open && failure && (
        <p className="text-sm wrap-anywhere" role="status">
          {failure}
        </p>
      )}
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => setOpenedAt(next ? saved : null)}
        onOpenChangeComplete={(next) => {
          if (!next && document.activeElement === document.body) trigger.current?.focus({ preventScroll: true });
        }}
        title={hasQuestions ? m.review_rating_overall({}, options) : m.subject_rating_control_label({}, options)}
        description={page?.subjectLabel ?? question.label}
        closeLabel={m.library_entry_reading_close({}, options)}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-sm"
      >
        {open && (
          <div className="min-w-0 pb-2">
            {personalBook && binding && isStarRating(question) && !recovering ? (
              <PersonalQuestions binding={binding} returnTo={returnTo} retry={retry} disabled={pending}>
                {children}
              </PersonalQuestions>
            ) : (
              children
            )}
          </div>
        )}
      </ResponsiveDialog>
      {fallback}
    </div>
  );
}
