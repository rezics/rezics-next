import { BOOK_REVIEW_QUESTION_ID } from '@rezics/composition';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Check, ChevronRight } from 'lucide-react';
import { createContext, type MouseEventHandler, useCallback, useContext, useEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { voteDisplayNumber, type RatingQuestion } from '../../ratings/question-contract';
import { meaningExcerpt } from '../../ratings/question-presentation';
import { ReviewPageControls, useReviewPage } from '../../threads/review-page';
import { readHomeQuestions } from './home-queries';

export type Criterion = Pick<RatingQuestion, 'id' | 'label' | 'meaning' | 'scale'> &
  Partial<Pick<RatingQuestion, 'grain'>>;
export const SelectedReviewQuestion = createContext<Criterion | undefined>(undefined);

/** One current label for the whole window. It cannot supply a citation's historical scale. */
export function useSelectedReviewQuestion(id: string | undefined, locale: string) {
  const [selected, setSelected] = useState<{ question: Criterion; locale: string }>();
  useEffect(() => {
    setSelected(undefined);
    if (!id || id === BOOK_REVIEW_QUESTION_ID) return;
    const abort = new AbortController();
    void readHomeQuestions({ data: { locale, questionId: id }, signal: abort.signal })
      .then((result) => {
        if (
          !abort.signal.aborted &&
          result.status === 'ready' &&
          'question' in result &&
          result.question.id === id &&
          result.question.grain === 'work'
        )
          setSelected({ question: result.question, locale });
      })
      .catch(() => {
        /* The filter remains removable without its current label. */
      });
    return () => abort.abort();
  }, [id, locale]);
  return selected?.locale === locale && selected.question.id === id ? selected.question : undefined;
}

export function useReviewCriteria(open: boolean, locale: string, question: Criterion | undefined, active?: string) {
  const selected = useContext(SelectedReviewQuestion);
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
  const choices: Criterion[] = [...(directory.page?.rows ?? [])];
  for (const candidate of [selected, question]) {
    if (candidate && !choices.some((q) => q.id === candidate.id)) choices.unshift(candidate);
  }
  const options = { locale: locale as never };
  const names = identityPeers(
    choices,
    (q) => q.id,
    (q) => [q.label],
  );
  const rows = choices.map((q) => {
    const scale = voteDisplayNumber(locale, q);
    const meaning = q.meaning && q.meaning !== q.label ? meaningExcerpt(q.meaning) : undefined;
    return {
      id: q.id,
      label: q.label,
      meaning: q.id === BOOK_REVIEW_QUESTION_ID ? m.review_rating_overall({}, options) : meaning,
      scale: m.rating_native_scale({ min: scale.min, max: scale.max, step: scale.step }, options),
      current: q.grain === 'release' && q.id === active ? m.thread_review_current_question({}, options) : undefined,
    };
  });
  const peers = identityPeers(
    rows,
    (q) => q.id,
    (q) => [q.label, q.meaning, q.scale],
  );
  const criteria = rows.map((q) => ({
    ...q,
    details: names.has(q.id) || active === q.id,
    identifier: peers.has(q.id) ? shortenIdentifier(q.id, peers.get(q.id)) : undefined,
  }));
  return { directory, criteria, current: criteria.find((q) => q.id === active) };
}

export function CriterionLabel({ item }: { item: ReturnType<typeof useReviewCriteria>['criteria'][number] }) {
  return (
    <span className="min-w-0 text-start wrap-anywhere">
      {item.current && <span className="font-normal">{item.current} · </span>}
      <bdi>{item.label}</bdi>
      {item.details && (
        <span className="flex flex-wrap gap-x-2 text-sm font-normal text-muted-foreground">
          {item.meaning && <bdi>{item.meaning}</bdi>}
          <bdi>{item.scale}</bdi>
          {item.identifier && <bdi>{item.identifier}</bdi>}
        </span>
      )}
    </span>
  );
}

export function ReviewCriteria({
  directory,
  criteria,
  locale,
  active,
  href,
  follow,
  actionClass,
}: ReturnType<typeof useReviewCriteria> & {
  locale: string;
  active: string | undefined;
  href: (id: string) => string;
  follow: MouseEventHandler<HTMLAnchorElement>;
  actionClass: string;
}) {
  const label = m.subject_book_review_criteria({}, { locale: locale as never });
  return (
    <>
      {criteria.length > 0 && (
        <div role="group" aria-label={label} className="mt-4 grid gap-1 text-sm">
          <strong>{label}</strong>
          {criteria.map((q) => (
            <a
              key={q.id}
              className={actionClass + ' min-h-11 justify-between gap-3 py-2 aria-current:font-semibold'}
              href={href(q.id)}
              onClick={follow}
              aria-current={active === q.id || undefined}
            >
              <CriterionLabel item={q} />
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
