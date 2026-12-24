import { Check, ChevronRight } from 'lucide-react';
import { type MouseEventHandler, useCallback, useEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ReviewPageControls, useReviewPage } from '../../threads/review-page';
import { readHomeQuestions } from './home-queries';

type Criterion = { id: string; label: string };

export function ActiveReviewCriterion({ id, locale }: { id: string; locale: string }) {
  const [question, setQuestion] = useState<Criterion>();
  useEffect(() => {
    const abort = new AbortController();
    void readHomeQuestions({ data: { locale, questionId: id }, signal: abort.signal })
      .then((result) => {
        if (
          !abort.signal.aborted &&
          result.status === 'ready' &&
          'question' in result &&
          result.question.grain === 'work'
        )
          setQuestion(result.question);
      })
      .catch(() => {
        /* The filter remains removable without its current label. */
      });
    return () => abort.abort();
  }, [id, locale]);
  return question?.id === id ? question.label : m.subject_book_review_filtered({}, { locale: locale as never });
}

export function ReviewCriteria({
  open,
  locale,
  question,
  active,
  href,
  follow,
  actionClass,
}: {
  open: boolean;
  locale: string;
  question: Criterion | undefined;
  active: string | undefined;
  href: (id: string) => string;
  follow: MouseEventHandler<HTMLAnchorElement>;
  actionClass: string;
}) {
  const directory = useReviewPage(
    open,
    useCallback(
      async (cursor, signal) => {
        const result = await readHomeQuestions({ data: { locale, ...(cursor ? { cursor } : {}) }, signal });
        if (result.status !== 'ready' || !('page' in result)) throw new Error('Rating questions unavailable');
        return { rows: result.page.ratingQuestions.filter((q) => q.grain === 'work'), next: result.page.next };
      },
      [locale],
    ),
  );
  const choices = directory.page?.rows ?? [];
  const criteria = question && !choices.some((q) => q.id === question.id) ? [question, ...choices] : choices;
  const label = m.subject_book_review_criteria({}, { locale: locale as never });
  return (
    <>
      {criteria.length > 0 && (
        <div role="group" aria-label={label} className="mt-4 grid gap-1 text-sm">
          <strong>{label}</strong>
          {criteria.map((q) => (
            <a
              key={q.id}
              className={actionClass + ' min-h-11 justify-between gap-3 py-2 aria-current:underline'}
              href={href(q.id)}
              onClick={follow}
              aria-current={active === q.id || undefined}
            >
              <bdi>{q.label}</bdi>
              {q.id === active ? (
                <Check aria-hidden="true" className="size-4 shrink-0" />
              ) : (
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              )}
            </a>
          ))}
        </div>
      )}
      <ReviewPageControls {...directory} label={label} />
    </>
  );
}
