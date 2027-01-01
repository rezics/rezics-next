import { BOOK_REVIEW_QUESTION_ID } from '@rezics/composition';
import { Check, ChevronRight } from 'lucide-react';
import { createContext, type MouseEventHandler, useContext, useEffect, useState } from 'react';
import { RealmPicker, type RealmChoice } from '../../community/realm-picker';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import {
  reviewQuestionGrain,
  reviewQuestionLabels,
  useReviewQuestions,
  type ReviewCriterion as Criterion,
} from '../../threads/review-questions';
import { readSelectedReviewCriterion } from '../../threads/review-vote-read';
import { OverviewContext } from './overview-context';
import { RatingChoiceList } from './rating-choice-list';
import { SubjectCommunityContext } from './subject-community-window';
import { WorkQuestionSearch } from './work-question-search';

export type { Criterion };
export const SelectedReviewQuestion = createContext<Criterion | undefined>(undefined);

/** One current label for the whole admitted window. It cannot supply a citation's historical scale. */
export function useSelectedReviewQuestion(id: string | undefined, locale: string) {
  const community = useContext(SubjectCommunityContext);
  const expectedReader = community?.reader ?? null;
  const source = community?.sourceKey;
  const [selected, setSelected] = useState<{
    question: Criterion;
    locale: string;
    reader: string | null;
    source: string | undefined;
  }>();
  useEffect(() => {
    setSelected(undefined);
    if (!id || id === BOOK_REVIEW_QUESTION_ID) return;
    const abort = new AbortController();
    void readSelectedReviewCriterion({
      data: { locale: locale as Locale, questionId: id, expectedReader },
      signal: abort.signal,
    })
      .then((question) => {
        if (!abort.signal.aborted && question?.id === id && (question.grain === 'work' || question.grain === 'release'))
          setSelected({ question, locale, reader: expectedReader, source });
      })
      .catch(() => {
        /* The filter remains removable without its current label. */
      });
    return () => abort.abort();
  }, [id, locale, expectedReader, source]);
  return selected?.locale === locale &&
    selected.reader === expectedReader &&
    selected.source === source &&
    selected.question.id === id
    ? selected.question
    : undefined;
}

export function useReviewCriteria(locale: string, question: Criterion | undefined, active?: string) {
  const selected = useContext(SelectedReviewQuestion);
  const expectedReader = useContext(SubjectCommunityContext)?.reader ?? null;
  const page = useContext(OverviewContext);
  const grain: 'work' | 'release' =
    reviewQuestionGrain(page?.subjectType) ?? (selected?.grain === 'release' ? 'release' : 'work');
  // The first review card cannot tell us which source owns a custom question.
  const standard = question?.id === BOOK_REVIEW_QUESTION_ID ? question : undefined;
  const pinned = selected ?? (standard?.id === active ? standard : undefined);
  const current = pinned && reviewQuestionLabels([pinned], locale as Locale, active)[0];
  return { expectedReader, grain, standard, pinned, current };
}

export function CriterionLabel({ item }: { item: ReturnType<typeof reviewQuestionLabels>[number] }) {
  return (
    <span className="min-w-0 text-start wrap-anywhere">
      {item.current && <span className="font-normal">{item.current} · </span>}
      <bdi>{item.label}</bdi>
      {item.details && (
        <span className="flex flex-wrap gap-x-2 text-sm font-normal text-muted-foreground">
          {item.realmLabel && <bdi>{item.realmLabel}</bdi>}
          {item.meaning && <bdi>{item.meaning}</bdi>}
          <bdi>{item.scale}</bdi>
          {item.identifier && <bdi>{item.identifier}</bdi>}
        </span>
      )}
    </span>
  );
}

type CriteriaProps = ReturnType<typeof useReviewCriteria> & {
  locale: string;
  active: string | undefined;
  href: (id: string) => string;
  follow: MouseEventHandler<HTMLAnchorElement>;
  actionClass: string;
};

export function ReviewCriteria(props: CriteriaProps) {
  const subject = useContext(OverviewContext)?.subject;
  return <SourceCriteria key={JSON.stringify([subject, props.locale, props.expectedReader, props.grain])} {...props} />;
}

function SourceCriteria(props: CriteriaProps) {
  const { expectedReader, locale } = props;
  const [choice, choose] = useState<RealmChoice | null>();
  const [prefix, submit] = useState('');
  const source = props.pinned;
  const realm =
    choice === undefined && source?.realmId
      ? { viewer: expectedReader, realmId: source.realmId, title: source.realmLabel ?? '', address: null }
      : (choice ?? null);
  const realmId = realm?.viewer === expectedReader ? realm.realmId : '';
  const options = { locale: locale as Locale };
  return (
    <div
      className="mt-1 flex min-h-0 min-w-0 flex-auto flex-col gap-2"
      data-rating-directory={realmId ? 'community' : 'global'}
    >
      <RealmPicker
        viewer={expectedReader}
        label={m.review_rating_source({}, options)}
        emptyLabel={m.review_rating_global({}, options)}
        value={realm}
        onValueChange={(choice) => {
          choose(choice);
          submit('');
        }}
      />
      {realmId && <WorkQuestionSearch key={realmId} value={prefix} submit={submit} />}
      <QuestionLinks
        key={JSON.stringify([locale, expectedReader, props.grain, realmId, prefix])}
        {...props}
        realmId={realmId}
        prefix={realmId ? prefix : ''}
      />
    </div>
  );
}

function QuestionLinks({
  expectedReader,
  locale,
  realmId,
  grain,
  prefix,
  standard,
  pinned,
  active,
  href,
  follow,
  actionClass,
}: CriteriaProps & { realmId: string; prefix: string }) {
  const directory = useReviewQuestions({
    enabled: true,
    locale: locale as Locale,
    expectedReader,
    realmId,
    grain,
    prefix,
  });
  const choices: Criterion[] = [...(directory.page?.rows ?? [])];
  // Opening a different source or searching a prefix must never seed unrelated hits.
  if (!prefix) {
    for (const item of [pinned, standard]) {
      if (
        item &&
        (item.realmId ?? '') === realmId &&
        (!item.grain || item.grain === grain) &&
        !choices.some((q) => q.id === item.id)
      )
        choices.unshift(item);
    }
  }
  const criteria = reviewQuestionLabels(choices, locale as Locale, active);
  const label = m.subject_book_review_criteria({}, { locale: locale as Locale });
  return (
    <>
      {criteria.length > 0 && <strong>{label}</strong>}
      <RatingChoiceList
        label={label}
        directory={directory}
        className="min-h-0 max-h-[min(46dvh,23rem)] has-[li+li]:min-h-24"
      >
        {criteria.length > 0 ? (
          criteria.map((q) => (
            <li key={q.id}>
              <a
                className={
                  actionClass +
                  ' w-full min-h-11 justify-between gap-3 py-1 aria-current:font-semibold md:pointer-fine:min-h-9'
                }
                href={href(q.id)}
                // Keep the private follow selection before Menu retires this link.
                onClickCapture={follow}
                aria-current={active === q.id || undefined}
              >
                <CriterionLabel item={q} />
                {q.id === active ? (
                  <Check aria-hidden="true" className="size-4 shrink-0" />
                ) : (
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                )}
              </a>
            </li>
          ))
        ) : directory.page && !directory.failed && !directory.pending ? (
          <li role="status" className="text-sm text-muted-foreground">
            {directory.next
              ? m.work_rating_directory_next()
              : prefix
                ? m.work_rating_no_match()
                : m.home_questions_empty()}
          </li>
        ) : null}
      </RatingChoiceList>
    </>
  );
}
