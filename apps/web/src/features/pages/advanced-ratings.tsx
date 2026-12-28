import { useQuery } from '@tanstack/react-query';
import { useEffectEvent, useId, useLayoutEffect, useRef, useState, type ContextType, type ReactNode } from 'react';
import { ArrowLeft, SlidersHorizontal } from 'lucide-react';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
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
  type RatingOutcome,
  type Figure,
} from './subject-ratings';
import { RatingSourceStatus } from './subject-ratings-view';
import { type RatingControlContext } from './rating-control-context';
import type { WorkQuestionChoice } from './work-rating-directory';
import { WorkQuestionAnswer, type PanelOperation } from './work-question-answer';
import { WorkRatingDistribution, workRatingBands } from './work-rating-distribution';
import { CommunityPicker, WorkQuestionPicker, type RatingVisit } from './work-rating-picker';
import { aggregateMean, RealmQuestionFigure } from './work-ratings';
import { WorkReviewLink } from './work-review-link';

type Control = NonNullable<ContextType<typeof RatingControlContext>>;
type Props = {
  header: (trigger?: ReactNode) => ReactNode;
  linked: boolean;
  children: ReactNode;
  control: Control;
  visit: RatingVisit;
  title: string;
  href: string;
};
type DirectoryProps = Pick<Props, 'visit' | 'control'> & {
  active: boolean;
  choose: (row: WorkQuestionChoice) => void;
};

function focusSelection(element: HTMLElement | null) {
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: 'nearest' });
}

/** Reviews and its filters stay put. Selecting a question replaces the directory in the same panel. */
export function AdvancedRatings({ header, linked, children, control, visit, title, href }: Props) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'questions' | 'communities'>('questions');
  const [realmId, select] = useState(visit.realm);
  const [visitedCommunities, visitCommunities] = useState(false);
  const [question, choose] = useState<WorkQuestionChoice>();
  const [revision, refresh] = useState(0);
  const [operation, setOperation] = useState<PanelOperation>('idle');
  const region = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const directory = useRef<HTMLDivElement>(null);
  const choosing = open && !question;
  function show() {
    control.reviews?.readOverall();
    setOpen(true);
  }
  function dismiss() {
    if (operation === 'writing') return;
    if (operation === 'idle') choose(undefined);
    setOpen(false);
  }
  const reveal = useEffectEvent(show);
  useLayoutEffect(() => {
    if (linked) reveal();
  }, [linked]);
  useLayoutEffect(() => {
    if (revision)
      directory.current?.querySelector<HTMLInputElement>('[data-slot="rating-questions"]:not([hidden]) input')?.focus();
  }, [revision]);
  return (
    <>
      {header(
        <Button
          variant="outline"
          type="button"
          id={ADVANCED_RATINGS}
          ref={trigger}
          aria-expanded={open}
          aria-controls={open ? region : undefined}
          aria-haspopup="dialog"
          className="ui-control h-auto min-h-11 max-w-full scroll-mt-52 whitespace-normal"
          onClick={show}
        >
          <SlidersHorizontal aria-hidden data-icon="inline-start" />
          {m.work_rating_advanced()}
        </Button>,
      )}
      <ResponsiveDialog
        id={region}
        title={m.work_rating_advanced()}
        description={<bdi>{title}</bdi>}
        closeLabel={m.post_sections_close()}
        finalFocus={() => trigger.current ?? false}
        open={open}
        onOpenChange={(next) => (next ? show() : dismiss())}
        className="top-0 right-0 left-auto flex h-dvh max-h-dvh translate-x-0 translate-y-0 flex-col gap-4 rounded-none p-5 sm:max-w-[29rem]"
      >
        <div
          data-slot="advanced-ratings"
          className="min-w-0 text-sm [--rating-directory-height:max(17rem,85dvh-13rem-env(safe-area-inset-bottom,0px))] max-md:min-h-[calc(85dvh-9rem)] md:[--rating-directory-height:max(20rem,100dvh-9rem)]"
          ref={directory}
        >
          <div hidden={!!question}>
            <Tabs
              value={mode}
              onValueChange={(value) => {
                if (value === 'communities') visitCommunities(true);
                setMode(value === 'communities' ? 'communities' : 'questions');
              }}
              className="gap-4"
            >
              <TabsList
                variant="line"
                aria-label={m.work_rating_advanced()}
                className="h-11 w-full justify-start gap-4 border-b p-0"
              >
                <TabsTrigger value="questions" className="flex-none px-1 after:bottom-0">
                  {m.work_rating_by_question()}
                </TabsTrigger>
                <TabsTrigger value="communities" className="flex-none px-1 after:bottom-0">
                  {m.work_rating_by_community()}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="questions" keepMounted>
                <WorkQuestionPicker
                  key={revision}
                  visible={choosing && mode === 'questions'}
                  visit={visit}
                  choose={choose}
                />
              </TabsContent>
              <TabsContent value="communities" keepMounted={visitedCommunities}>
                <CommunityPicker
                  visit={visit}
                  visible={choosing && mode === 'communities' && !realmId}
                  choose={(row) => select(row.id)}
                />
                {realmId && (
                  <CommunityRatings
                    key={realmId}
                    visit={visit}
                    control={control}
                    active={choosing && mode === 'communities'}
                    choose={choose}
                    realmId={realmId}
                    href={href}
                    revision={revision}
                    change={() => select(undefined)}
                  />
                )}
              </TabsContent>
            </Tabs>
          </div>
          {question && (
            <ChosenQuestion
              key={question.question.id}
              question={question.question}
              realmId={question.community.id}
              visit={visit}
              control={control}
              operation={operation}
              setOperation={setOperation}
              back={() => choose(undefined)}
              reload={() => {
                choose(undefined);
                refresh((value) => value + 1);
              }}
            />
          )}
        </div>
      </ResponsiveDialog>
      {children}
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

function PersonalOverall({ control, visit }: Pick<Props, 'control' | 'visit'>) {
  const standard = useQuery(subjectRatingQuery(visit.subjectId, visit.locale, 'question')).data?.question;
  const own = control.own;
  if (
    standard?.kind !== 'ready' ||
    standard.value.id !== QUESTION ||
    own?.kind !== 'ready' ||
    own.reader !== visit.expectedReader ||
    own.units === null ||
    !validRatingUnits(own.units, standard.value.scale)
  )
    return null;
  return (
    <p className="mt-1 text-sm font-medium tabular-nums">
      {bookRatingText(displayRating(own.units, standard.value.scale), visit.locale, true)}
    </p>
  );
}

function CommunityRatings({
  change,
  visit,
  control,
  realmId,
  href,
  active,
  choose,
  revision,
}: DirectoryProps & {
  realmId: string;
  href: string;
  revision: number;
  change: () => void;
}) {
  const { subjectId, locale } = visit;
  const changeSource = useRef<HTMLButtonElement>(null);
  const group = usePopulation(visit, control, realmId, QUESTION);
  const standard = useQuery(subjectRatingQuery(subjectId, locale, 'question')).data?.question;
  const publicResult = useQuery(subjectRatingQuery(subjectId, locale, 'figure')).data?.figure;
  const global = publicResult?.kind === 'ready' ? publicResult.value : undefined;
  const overall = standard?.kind === 'ready' && standard.value.id === QUESTION ? standard.value : undefined;
  const figure = group.outcome.kind === 'ready' ? group.outcome.value : undefined;
  const mean = overall && figure ? aggregateMean(overall, figure) : undefined;
  const community = group.item;
  const name = community?.name;
  const counts = ratingCounts(locale);
  useLayoutEffect(() => {
    if (active) focusSelection(changeSource.current);
  }, []);
  return (
    <div className="flex max-h-[var(--rating-directory-height)] min-w-0 flex-col gap-4" data-slot="rating-community">
      <div className="min-w-0 shrink-0 wrap-anywhere">
        <Button type="button" variant="ghost" ref={changeSource} className="-ms-2 mb-1 min-h-10 px-2" onClick={change}>
          <ArrowLeft data-icon="inline-start" aria-hidden className="rtl:rotate-180" />
          {m.work_rating_back_groups()}
        </Button>
        {name && (
          <h3 dir="auto" className="mb-1 text-lg font-semibold text-pretty">
            {name}
          </h3>
        )}
        <RatingSourceStatus
          outcome={group.outcome}
          locale={locale}
          source="comparison"
          showLabel={false}
          retry={group.retry}
          owner={{ subject: subjectId, population: realmId }}
        >
          {name && figure && (
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums">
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
        <PersonalOverall control={control} visit={visit} />
        {name && visit.realm !== realmId && (
          <WorkReviewLink href={href} id={realmId} name={name} locale={locale} compact />
        )}
        {name && overall && figure && workRatingBands(overall, figure, realmId) && (
          <details className="min-w-0 border-y">
            <NativeDisclosureSummary className="min-h-11 w-full cursor-pointer py-2 text-sm font-medium">
              {m.subject_ratings_distribution()}
            </NativeDisclosureSummary>
            <WorkRatingDistribution question={overall} figure={figure} population={realmId} locale={locale} />
          </details>
        )}
      </div>
      {community && (
        <WorkQuestionPicker key={revision} visit={visit} community={community} visible={active} choose={choose} />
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
  realmId,
  operation,
  setOperation,
}: Pick<Props, 'visit' | 'control'> & {
  realmId: string;
  question: WorkQuestionChoice['question'];
  operation: PanelOperation;
  setOperation: (value: PanelOperation) => void;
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
    <div data-slot="work-rating-question" className="min-w-0 space-y-3 wrap-anywhere">
      <Button type="button" variant="ghost" className="-ms-3 min-h-11" disabled={operation !== 'idle'} onClick={back}>
        <ArrowLeft aria-hidden data-icon="inline-start" className="rtl:rotate-180" />
        {m.work_rating_back_questions()}
      </Button>
      {item && (
        <p className="text-sm text-muted-foreground">
          <bdi>{item.name}</bdi>
        </p>
      )}
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <h3 tabIndex={-1} ref={heading} className="min-w-0 scroll-mt-32 text-lg font-semibold outline-none">
          {question.label}
        </h3>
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
            <WorkQuestionAnswer
              source={{ id: realmId, name: item.name, question, figure: outcome.value, answerTarget: subjectId }}
              title={question.label}
              population={item.name}
              control={control}
              selection={{
                panel: setOperation,
                refresh: retry,
                changed: reload,
              }}
            />
            <div className="space-y-1 border-t pt-2">
              <PersonalOverall visit={visit} control={control} />
              <RealmQuestionFigure
                source={{ id: realmId, name: item.name, question, figure: outcome.value }}
                population={item.name}
                locale={locale}
                inGroup
              />
            </div>
            <details className="min-w-0 text-sm">
              <NativeDisclosureSummary className="w-fit min-h-10 cursor-pointer py-2 font-medium text-muted-foreground">
                {m.rating_source_details()}
              </NativeDisclosureSummary>
              <dl className="grid min-w-0 gap-3 @sm:grid-cols-2">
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
