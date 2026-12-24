import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { useRecordDefault } from '../../library/record-audience';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Pencil } from 'lucide-react';
import { useContext, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { websiteSignInHref } from '../../session/return-target';
import { bookRatingText, bookStarUnits, CoverRatingContext } from './book-rating-stars';
import { OverviewContext } from './overview-context';
import type { RatingControlState } from './rating-control';
import { ReadingDomainContext } from './reading-overview';
import { displayRating, validRatingUnits, type RatingQuestion } from './subject-ratings';

/** Open the personal score without placing an editable draft in the public review list. */
export function CoverRating({
  saved,
  bookStars,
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
  saved: number;
  bookStars: boolean;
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
  const cover = useContext(CoverRatingContext);
  const subject = useContext(OverviewContext)?.subjectLabel;
  const book = useContext(ReadingDomainContext) === 'book';
  const options = { locale: locale as never };
  const label = book ? m.subject_book_rate_label({}, options) : m.work_rating_rate({}, options);
  const edit = () => setOpenedAt(saved);
  const secondary = useSecondaryAction(edit, pending);
  if (!cover && (!bookStars || (state.kind !== 'ready' && !recovering))) return children;
  if (state.kind === 'signed-out')
    return (
      <div data-slot="rating-control-reserved">
        <a
          href={websiteSignInHref(returnTo)}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-full text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Pencil aria-hidden className="size-3.5" />
          {label}
          <span className="sr-only"> {m.subject_rating_control_signed_out({}, options)}</span>
        </a>
      </div>
    );
  if (state.kind !== 'ready' && !recovering)
    return (
      <>
        {children}
        {state.kind === 'unknown' && fallback}
      </>
    );
  const units = state.kind === 'ready' ? state.units : null;
  const text = pending
    ? m.subject_rating_control_saving({}, options)
    : recovering
      ? m.subject_rating_control_label({}, options)
      : units !== null && bookStarUnits(question) && validRatingUnits(units, question.scale)
        ? bookRatingText(displayRating(units, question.scale), locale)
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
        className="h-auto min-h-11 w-full gap-1 px-0.5 text-sm tabular-nums whitespace-normal wrap-anywhere"
        onClick={edit}
      >
        <span>{text}</span>
        <Pencil aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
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
        title={m.subject_rating_control_label({}, options)}
        description={subject ?? question.label}
        closeLabel={m.library_entry_reading_close({}, options)}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-sm"
      >
        {open && <div className="min-w-0 pb-2">{children}</div>}
      </ResponsiveDialog>
      {fallback}
    </div>
  );
}
