import { useQuery } from '@tanstack/react-query';
import { useEffectEvent, useId, useLayoutEffect, useRef, useState, type ContextType, type ReactNode } from 'react';
import { ArrowLeft, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';
import { IdentifierDetail } from '../../resource-identifier';
import { bookRatingText, formatBookRating } from './book-rating-stars';
import { admitPopulationEnvelope } from './population-envelope-admission';
import { ratingCounts } from './rating-counts';
import { ADVANCED_RATINGS } from './subject-community-navigation';
import { subjectRatingQuery } from './subject-queries';
import { readSubjectRatingPopulations } from './subject-rating-populations-actions';
import {
  QUESTION,
  displayRating,
  hasPublicMean,
  validRatingUnits,
  type RatingQuestion,
  type RatingOutcome,
  type Figure,
} from './subject-ratings';
import { RatingSourceStatus } from './subject-ratings-view';
import { type RatingControlContext } from './rating-control-context';
import { WorkQuestionAnswer } from './work-question-answer';
import { WorkRatingDistribution, workRatingBands } from './work-rating-distribution';
import { CommunityPicker, WorkQuestionPicker, type RatingVisit } from './work-rating-picker';
import { aggregateMean, RealmQuestionFigure } from './work-ratings';
import { WorkReviewLink } from './work-review-link';

type Control = NonNullable<ContextType<typeof RatingControlContext>>;
type Props = {
  header: (trigger?: ReactNode) => ReactNode;
  linked: boolean;
  children: (compact: boolean) => ReactNode;
  control: Control;
  visit: RatingVisit;
  title: string;
  href: string;
};
type Selection = Omit<Props, 'header' | 'linked' | 'children'> & {
  realmId: string;
  lock: (value: boolean) => void;
  locked: boolean;
};

function focusSelection(element: HTMLElement | null) {
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: 'nearest' });
}

/** Mounted by the primary Reviews route. A collapsed first visit performs no directory or private vote reads. */
export function AdvancedRatings({ header, linked, children, control, visit, title, href }: Props) {
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);
  const [realmId, select] = useState(visit.realm);
  const [locked, lock] = useState(false);
  const region = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  function toggle(next: boolean) {
    if (next && !visited) {
      setVisited(true);
      control.reviews?.readOverall();
    }
    setOpen(next);
  }
  const reveal = useEffectEvent(() => {
    toggle(true);
    focusSelection(trigger.current);
  });
  useLayoutEffect(() => {
    if (linked) reveal();
  }, [linked]);
  return (
    <>
      {header(
        <Button
          variant="outline"
          type="button"
          id={ADVANCED_RATINGS}
          ref={trigger}
          aria-expanded={open}
          aria-controls={region}
          className="ui-control h-auto min-h-11 max-w-full scroll-mt-52 whitespace-normal"
          onClick={() => toggle(!open)}
        >
          <SlidersHorizontal aria-hidden data-icon="inline-start" />
          {m.work_rating_advanced()}
          <ChevronDown aria-hidden className={open ? 'rotate-180' : ''} data-icon="inline-end" />
        </Button>,
      )}
      <section
        id={region}
        aria-labelledby={ADVANCED_RATINGS}
        hidden={!open}
        data-slot="advanced-ratings"
        className="min-w-0 scroll-mt-24 border-b pb-5"
      >
        {visited && (
          <>
            <CommunityPicker visit={visit} visible={!realmId} choose={(row) => select(row.id)} />
            {realmId && (
              <CommunityRatings
                key={realmId}
                control={control}
                title={title}
                href={href}
                visit={visit}
                realmId={realmId}
                locked={locked}
                lock={lock}
                change={() => select(undefined)}
              />
            )}
          </>
        )}
      </section>
      {children(open && !!realmId)}
    </>
  );
}

/** One exact population only. No row in a directory implicitly grants a label, score or permission. */
function usePopulation(visit: RatingVisit, control: Control, realmId: string, question: string) {
  const { subjectId, locale, expectedReader } = visit;
  const query = useQuery({
    queryKey: ['work-rating-selection', subjectId, question, realmId, locale, expectedReader, control.binding?.key],
    queryFn: async ({ signal }) => {
      const data = { id: subjectId, locale, expectedReader, question, selected: [realmId] };
      const response = await readSubjectRatingPopulations({ data, signal });
      signal.throwIfAborted();
      const page = admitPopulationEnvelope(response, data);
      if (!page) return { kind: 'unavailable' as const };
      if (page.result.kind !== 'ready') return page.result;
      const item = page.result.value.items.find((row) => row.id === realmId);
      return item ? { kind: 'ready' as const, item } : { kind: 'unavailable' as const };
    },
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const result = query.isError ? { kind: 'failed' as const } : query.data;
  const item = result?.kind === 'ready' ? result.item : undefined;
  const outcome: RatingOutcome<Figure> = result?.kind === 'ready' ? result.item.figure : (result ?? { kind: 'idle' });
  return { item, outcome, retry: () => void query.refetch({ cancelRefetch: false }) };
}

function CommunityRatings({ change, ...props }: Selection & { change: () => void }) {
  const { visit, control, realmId, locked, href } = props;
  const { subjectId, locale } = visit;
  const [question, select] = useState<RatingQuestion>();
  const [revision, refresh] = useState(0);
  const changeSource = useRef<HTMLButtonElement>(null);
  const group = usePopulation(visit, control, realmId, QUESTION);
  const standard = useQuery(subjectRatingQuery(subjectId, locale, 'question')).data?.question;
  const publicResult = useQuery(subjectRatingQuery(subjectId, locale, 'figure')).data?.figure;
  const global = publicResult?.kind === 'ready' ? publicResult.value : undefined;
  const overall = standard?.kind === 'ready' && standard.value.id === QUESTION ? standard.value : undefined;
  const own = control.own;
  const score =
    overall &&
    own?.kind === 'ready' &&
    own.reader === visit.expectedReader &&
    own.units !== null &&
    validRatingUnits(own.units, overall.scale)
      ? displayRating(own.units, overall.scale)
      : undefined;
  const figure = group.outcome.kind === 'ready' ? group.outcome.value : undefined;
  const mean = overall && figure ? aggregateMean(overall, figure) : undefined;
  const name = group.item?.name;
  const counts = ratingCounts(locale);
  useLayoutEffect(() => {
    focusSelection(changeSource.current);
  }, []);
  return (
    <div className="min-w-0 space-y-4" data-slot="rating-community">
      <div className="min-w-0 wrap-anywhere">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          {name && (
            <div className="flex min-w-0 flex-1 basis-44 flex-wrap items-baseline gap-x-2">
              <h3 dir="auto" className="min-w-0 text-lg font-semibold text-pretty">
                {name}
              </h3>
              {group.item?.address && (
                <bdi dir="ltr" className="min-w-0 text-sm text-muted-foreground">
                  r/{group.item.address}
                </bdi>
              )}
            </div>
          )}
          <Button
            type="button"
            variant="ghost"
            ref={changeSource}
            className="-me-2 min-h-11 scroll-mt-28 px-2"
            disabled={locked}
            onClick={change}
          >
            {m.work_rating_back_groups()}
            <ChevronDown data-icon="inline-end" aria-hidden />
          </Button>
        </div>
        <RatingSourceStatus
          outcome={group.outcome}
          locale={locale}
          source="comparison"
          showLabel={false}
          retry={group.retry}
          owner={{ subject: subjectId, population: realmId }}
        >
          {name && figure && (
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-1 text-sm tabular-nums">
              <span>
                {mean !== undefined && (
                  <strong className="me-1 text-xl">
                    {formatBookRating(mean, locale)}
                    <span className="text-sm font-normal text-muted-foreground"> /10</span>
                  </strong>
                )}{' '}
                {counts.total(figure.count)}
                {figure.freshness?.updating
                  ? ' · ' + m.rating_public_updating()
                  : figure.remaining
                    ? ' · ' + counts.remaining(figure.remaining)
                    : figure.count > 0 && mean === undefined
                      ? ' · ' + m.rating_public_insufficient()
                      : null}
              </span>
              {global && hasPublicMean(global) && (
                <span className="text-muted-foreground">
                  {m.prq_global()} {formatBookRating(global.mean, locale)}/10 · {counts.total(global.count)}
                </span>
              )}
            </div>
          )}
        </RatingSourceStatus>
        {score !== undefined && (
          <p className="mt-1 text-sm font-medium tabular-nums">{bookRatingText(score, locale, true)}</p>
        )}
        {name && (
          <div className="flex min-w-0 flex-wrap items-start gap-x-4">
            {overall && figure && workRatingBands(overall, figure, realmId) && (
              <details className="min-w-0 max-w-full open:basis-full">
                <NativeDisclosureSummary className="min-h-10 w-fit cursor-pointer py-2 text-sm font-medium">
                  {m.subject_ratings_distribution()}
                </NativeDisclosureSummary>
                <WorkRatingDistribution question={overall} figure={figure} population={realmId} locale={locale} />
              </details>
            )}
            {visit.realm !== realmId && <WorkReviewLink href={href} id={realmId} name={name} locale={locale} compact />}
          </div>
        )}
      </div>
      {name && (
        <WorkQuestionPicker key={revision} visit={visit} realmId={realmId} visible={!question} choose={select} />
      )}
      {name && question && (
        <ChosenQuestion
          {...props}
          question={question}
          back={() => select(undefined)}
          reload={() => {
            select(undefined);
            refresh((value) => value + 1);
            focusSelection(changeSource.current);
          }}
        />
      )}
    </div>
  );
}

function ChosenQuestion({
  question,
  back,
  reload,
  visit,
  control,
  title,
  realmId,
  lock,
  locked,
}: Selection & {
  question: RatingQuestion;
  back: () => void;
  reload: () => void;
}) {
  const { locale, subjectId } = visit;
  const { item, outcome, retry } = usePopulation(visit, control, realmId, question.id);
  const heading = useRef<HTMLHeadingElement>(null);
  const number = new Intl.NumberFormat(locale);
  useLayoutEffect(() => {
    focusSelection(heading.current);
  }, []);
  return (
    <div data-slot="work-rating-question" className="min-w-0 space-y-2 border-t pt-2 wrap-anywhere">
      <Button type="button" variant="ghost" className="-ms-3 min-h-11" disabled={locked} onClick={back}>
        <ArrowLeft aria-hidden data-icon="inline-start" className="rtl:rotate-180" />
        {m.work_rating_back_questions()}
      </Button>
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h4 tabIndex={-1} ref={heading} className="min-w-0 scroll-mt-32 text-lg font-semibold outline-none">
          {question.label}
        </h4>
        <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
          {number.format(question.scale.min)}–{number.format(question.scale.max)}
        </span>
      </div>
      {question.meaning && question.meaning !== question.label && <p className="text-sm">{question.meaning}</p>}
      <RatingSourceStatus
        outcome={outcome}
        locale={locale}
        source="question"
        showLabel={false}
        owner={{ subject: subjectId, population: realmId }}
        retry={retry}
      >
        {item && outcome.kind === 'ready' && (
          <div className="space-y-3">
            <RealmQuestionFigure
              source={{ id: realmId, name: item.name, question, figure: outcome.value }}
              population={item.name}
              locale={locale}
              inGroup
            />
            <WorkQuestionAnswer
              source={{ id: realmId, name: item.name, question, figure: outcome.value, answerTarget: subjectId }}
              title={m.home_question_work() + ' · ' + title}
              population={item.name}
              control={control}
              selection={{
                onLock: lock,
                refresh: retry,
                changed: reload,
                openIfCurrent: () =>
                  !!heading.current?.matches(':focus') && !heading.current.closest('[hidden], [inert]'),
              }}
            />
            <details className="min-w-0 text-sm">
              <NativeDisclosureSummary className="w-fit min-h-10 cursor-pointer py-2 font-medium text-muted-foreground">
                {m.rating_source_details()}
              </NativeDisclosureSummary>
              <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
                <IdentifierDetail label={m.rw_realm_community()} value={realmId} locale={locale} />
                <IdentifierDetail label={m.rating_population_source_question()} value={question.id} locale={locale} />
              </dl>
            </details>
          </div>
        )}
      </RatingSourceStatus>
    </div>
  );
}
