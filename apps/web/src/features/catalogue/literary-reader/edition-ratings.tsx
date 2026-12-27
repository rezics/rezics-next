import { useLocation } from '@tanstack/react-router';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useRetryWait } from '../../../kernel/use-retry-wait';
import { m } from '../../../paraglide/messages.js';
import { voteDisplayNumber, type RatingQuestion } from '../../../ratings/question-contract';
import { meaningExcerpt } from '../../../ratings/question-presentation';
import { useSession } from '../../../session/query';
import { ReviewPageControls, useReviewPage } from '../../../threads/review-page';
import { readReviewRatingChoices } from '../../../threads/review-vote-read';
import { readReleaseQuestions } from '../../pages/release-question-options';
import { admitPopulationEnvelope } from '../../pages/population-envelope-admission';
import { placedReviewsHref } from '../../pages/subject-community-navigation';
import { ratingCounts } from '../../pages/rating-counts';
import { readSubjectRatingPopulations } from '../../pages/subject-rating-populations-actions';
import { useRatingPopulations } from '../../pages/subject-rating-populations-view';
import type { Figure } from '../../pages/subject-ratings';
import { WorkRatingDistribution, workRatingBands } from '../../pages/work-rating-distribution';

type Edition = { id: string; title: string; label: string; reviewsHref: string | undefined };
type Pair = { editions: Edition[]; locale: string; realm?: string | undefined };
type Visit = Pair & { viewer: string; credential: string };
type Choice = RatingQuestion & { name: string; cursor: string | null };

export function EditionRatings({ pageReader, ...props }: Pair & { pageReader: string | null }) {
  const session = useSession();
  const entry = useLocation({ select: (location) => location.state.__TSR_key });
  // Global catalogue pages have no reader partition, including when visited while signed in.
  if (
    session.state !== 'signed-in' ||
    !session.subject ||
    !session.csrfToken ||
    ((props.realm || pageReader) && session.subject !== pageReader)
  )
    return null;
  return (
    <RatingDisclosure
      key={JSON.stringify([entry, session.subject])}
      {...props}
      viewer={session.subject}
      credential={session.csrfToken}
    />
  );
}

function RatingDisclosure(props: Visit) {
  const [open, setOpen] = useState(false);
  const [lost, setLost] = useState(false);
  const withdraw = useCallback(() => setLost(true), []);
  useEffect(() => {
    window.addEventListener('pagehide', withdraw);
    return () => window.removeEventListener('pagehide', withdraw);
  }, [withdraw]);
  return (
    <details
      data-slot="edition-ratings"
      className="group/ratings mb-2 min-w-0 scroll-mt-32 border-b pb-1 text-sm wrap-anywhere"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <NativeDisclosureSummary className="flex min-h-11 w-fit cursor-pointer items-center gap-2 font-semibold">
        {m.subject_ratings()}
        <ChevronDown aria-hidden="true" className="size-4 group-open/ratings:rotate-180" />
      </NativeDisclosureSummary>
      {open &&
        (lost ? (
          <p role="status" className="flex flex-wrap items-center gap-2">
            {m.rating_population_unavailable()}
            <Button variant="outline" size="sm" onClick={() => setLost(false)}>
              {m.rating_population_restart()}
            </Button>
          </p>
        ) : (
          <Sources {...props} withdraw={withdraw} />
        ))}
    </details>
  );
}

type SourcesProps = Visit & { withdraw: () => void };

function Sources(props: SourcesProps) {
  const [selection, select] = useState('');
  const realms = useReviewPage(
    !props.realm,
    useCallback(
      (cursor: string | null, signal: AbortSignal) =>
        readReviewRatingChoices({
          data: { source: 'realms', ...(cursor ? { cursor } : {}) },
          signal,
        }),
      [],
    ),
  );
  const rows = realms.failed || realms.pending ? [] : (realms.page?.rows ?? []);
  const realm = props.realm ?? rows.find((row) => row.id === selection)?.id;
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.label],
  );
  return (
    <div className="grid min-w-0 gap-x-4 gap-y-3 px-1 pb-3 sm:grid-cols-[1fr_2fr]">
      {!props.realm && (
        <div className="min-w-0 space-y-2">
          {rows.length ? (
            <ChoiceField
              wrap
              label={m.review_rating_source()}
              value={realm ?? ''}
              onValueChange={select}
              items={[
                { value: '', label: m.checkin_realm_choose() },
                ...rows.map(({ id, label }) => ({
                  value: id,
                  label: peers.has(id) ? label + ' · ' + shortenIdentifier(id, peers.get(id)) : label,
                })),
              ]}
            />
          ) : (
            !realms.pending && !realms.failed && <p role="status">{m.release_rating_no_realms()}</p>
          )}
          <ReviewPageControls {...realms} label={m.review_rating_source()} />
        </div>
      )}
      {realm && <Questions key={realm} {...props} fixed={!!props.realm} realm={realm} />}
    </div>
  );
}

type SelectedRealm = SourcesProps & { realm: string };

function Questions(props: SelectedRealm & { fixed: boolean }) {
  const { viewer, credential, realm } = props;
  const [selected, select] = useState('');
  const read = useCallback(
    async (cursor: string | null, signal: AbortSignal) => {
      const page = await readReleaseQuestions({
        data: { expectedReader: viewer, expectedCredential: credential, realmId: realm, cursor },
        headers: { 'X-CSRF-Token': credential },
        signal,
      });
      return { rows: page.rows.map((question) => ({ ...question, cursor, name: page.name })), next: page.next };
    },
    [viewer, credential, realm],
  );
  const directory = useReviewPage(true, read);
  const rows = directory.failed || directory.pending ? [] : (directory.page?.rows ?? []);
  const choice = rows.find(({ id }) => id === selected);
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.label, meaningExcerpt(row.meaning!)],
  );
  return (
    <>
      <div className={props.fixed ? 'col-span-full min-w-0 space-y-2' : 'min-w-0 space-y-2'}>
        {props.fixed && !choice && rows[0] && <p>{m.work_rating_members({ name: rows[0].name })}</p>}
        {rows.length ? (
          <ChoiceField
            wrap
            label={m.home_question_label()}
            value={choice?.id ?? ''}
            onValueChange={select}
            className="[&_.option-meaning]:hidden"
            items={[
              { value: '', label: m.release_rating_choose() },
              ...rows.map(({ id, label, meaning }) => ({
                value: id,
                label: (
                  <span>
                    {label}
                    {peers.has(id) && ' · ' + shortenIdentifier(id, peers.get(id))}
                    <span className="option-meaning block text-sm text-muted-foreground">
                      {meaningExcerpt(meaning!)}
                    </span>
                  </span>
                ),
              })),
            ]}
          />
        ) : (
          !directory.pending && !directory.failed && <p role="status">{m.release_rating_no_questions()}</p>
        )}
        <ReviewPageControls {...directory} label={m.home_question_label()} />
      </div>
      {choice && <Comparison key={choice.id} {...props} question={choice} read={read} />}
    </>
  );
}

type ComparisonProps = SelectedRealm & {
  question: Choice;
  read: (cursor: string | null, signal: AbortSignal) => Promise<{ rows: Choice[] }>;
};

function Comparison(props: ComparisonProps) {
  const { viewer, locale, question, editions, realm } = props;
  const session = useSession();
  const { lease, reader } = useRatingPopulations({
    subjectId: editions[0]!.id,
    question: question.id,
    locale,
    session,
    questionIdentity: JSON.stringify([editions[1]!.id, realm, question.lifecycle?.revision]),
  });
  if (!lease?.isCurrent() || reader !== viewer) return null;
  return <Figures key={lease.key} {...props} current={lease.isCurrent} />;
}

type Result = { figure?: Figure; retryAt?: number | undefined };
type Results = Record<string, Result | undefined>;

function matches(row: Choice, choice: Choice) {
  return (
    row.id === choice.id &&
    row.revision === choice.revision &&
    row.lifecycle?.revision === choice.lifecycle?.revision &&
    row.labelRevision === choice.labelRevision &&
    row.canonicalLabel === choice.canonicalLabel &&
    row.label === choice.label &&
    row.meaning === choice.meaning &&
    row.name === choice.name &&
    row.scale.min === choice.scale.min &&
    row.scale.max === choice.scale.max &&
    row.scale.displayStep === choice.scale.displayStep
  );
}

function Figures({
  question,
  read,
  editions,
  realm,
  viewer,
  locale,
  withdraw,
  current,
}: ComparisonProps & { current: () => boolean }) {
  const [results, update] = useState<Results>({});
  const [chart, expand] = useState<string>();
  const chartId = useId();
  const owner = useRef<AbortController | null>(null);
  const { min, max, step } = voteDisplayNumber(locale, question);
  const left = editions[0]!.id;
  const right = editions[1]!.id;

  const load = useCallback(
    (only?: string) => {
      const signal = owner.current?.signal;
      if (!signal || signal.aborted || !current()) return;
      const live = () => !signal.aborted && current();
      if (!only) expand(undefined);
      update((state) => (only ? { ...state, [only]: undefined } : {}));
      // Retirement can leave historical figures readable. Reconfirm this active definition before showing a response.
      const admitted = read(question.cursor, signal)
        .then(({ rows }) => rows.some((row) => matches(row, question)))
        .catch(() => false);
      void admitted.then((active) => {
        if (live() && !active) withdraw();
      });
      for (const id of only ? [only] : [left, right]) {
        const data = { id, question: question.id, locale, expectedReader: viewer, selected: [realm] };
        const response = readSubjectRatingPopulations({ data, signal })
          .then((value) => admitPopulationEnvelope(value, data))
          .catch(() => undefined);
        void Promise.all([admitted, response]).then(([active, envelope]) => {
          if (!active || !live()) return;
          const result = envelope?.result;
          const item = result?.kind === 'ready' && !result.value.incomplete ? result.value.items[0] : undefined;
          if (
            envelope === null ||
            (result &&
              result.kind !== 'failed' &&
              (!item || item.name !== question.name || (item.figure.kind !== 'ready' && item.figure.kind !== 'failed')))
          ) {
            withdraw();
            return;
          }
          const value: Result =
            item?.figure.kind === 'ready'
              ? { figure: item.figure.value }
              : {
                  retryAt:
                    result?.kind === 'ready'
                      ? result.value.retryAt
                      : result?.kind === 'failed'
                        ? result.retryAt
                        : undefined,
                };
          update((state) => ({ ...state, [id]: value }));
        });
      }
    },
    [left, right, question, realm, viewer, locale, read, withdraw, current],
  );
  useEffect(() => {
    const abort = new AbortController();
    owner.current = abort;
    load();
    return () => abort.abort();
  }, [load]);

  const busy = !results[left] || !results[right];
  const waiting = useRetryWait(Math.max(results[left]?.retryAt ?? 0, results[right]?.retryAt ?? 0) || undefined);
  const expanded = chart && results[chart]?.figure;
  return (
    <div className="col-span-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <div className="min-w-0 space-y-1">
          <p>{question.meaning}</p>
          <p className="text-muted-foreground">
            {m.work_rating_members({ name: question.name })} · {m.rating_native_scale({ min, max, step })}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-disabled={busy || waiting}
          onClick={() => {
            if (!busy && !waiting) load();
          }}
        >
          {m.home_question_refresh()}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-x-4 border-t pt-3" aria-live="polite">
        {editions.map(({ id, title, label, reviewsHref }) => (
          <div
            key={id}
            data-edition={id}
            role="group"
            tabIndex={-1}
            aria-label={title}
            className="row-span-3 grid min-w-0 grid-rows-subgrid gap-y-1 tabular-nums focus-visible:outline-2 focus-visible:outline-ring"
          >
            <p className="font-medium">{label}</p>
            <MemberFigure
              result={results[id]}
              question={question}
              locale={locale}
              retry={() => load(id)}
              controls={chartId}
              expanded={chart === id}
              toggle={() => expand(chart === id ? undefined : id)}
            />
            {reviewsHref && results[id]?.figure && (
              <a
                className="inline-flex min-h-11 items-center gap-1 justify-self-start underline underline-offset-4"
                href={placedReviewsHref(reviewsHref, realm, question.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>
                  {m.literary_edition_cited_reviews({ place: question.name })}
                  <span className="sr-only">
                    {' '}
                    · {label} · {question.meaning} · {m.catalogue_context_new_tab()}
                  </span>
                </span>
                <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
              </a>
            )}
          </div>
        ))}
      </div>
      {expanded && (
        <div id={chartId}>
          <p className="mb-1 text-sm text-muted-foreground">
            {m.subject_ratings_distribution()} · {editions.find((row) => row.id === chart)?.label}
          </p>
          <WorkRatingDistribution question={question} figure={expanded} population={realm} locale={locale} />
        </div>
      )}
    </div>
  );
}

function MemberFigure({
  result,
  question,
  locale,
  retry,
  controls,
  expanded,
  toggle,
}: {
  result: Result | undefined;
  question: Choice;
  locale: string;
  retry: () => void;
  controls: string;
  expanded: boolean;
  toggle: () => void;
}) {
  const waiting = useRetryWait(result?.retryAt);
  if (!result) return <p>{m.rating_population_loading()}</p>;
  const figure = result.figure;
  if (!figure)
    return (
      <div>
        <p>{m.subject_ratings_figure_unavailable()}</p>
        <Button
          variant="outline"
          size="sm"
          disabled={waiting}
          onClick={(event) => {
            event.currentTarget.closest<HTMLElement>('[data-edition]')?.focus({ preventScroll: true });
            retry();
          }}
        >
          {waiting ? m.route_retry_later() : m.subject_section_retry()}
        </Button>
      </div>
    );
  if (figure.freshness?.updating) return <p>{m.rating_public_updating()}</p>;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const counts = ratingCounts(locale, number);
  const count = counts.total(figure.count);
  if (!figure.count) return <p>{count}</p>;
  if (figure.remaining)
    return (
      <div>
        <p>{count}</p>
        <p className="text-xs text-muted-foreground">{counts.remaining(figure.remaining)}</p>
      </div>
    );
  if (figure.mean === undefined || !workRatingBands(question, figure, figure.population))
    return <p>{m.subject_ratings_figure_unavailable()}</p>;
  return (
    <button
      type="button"
      className="ui-touch-target flex w-fit cursor-pointer flex-wrap items-center gap-x-2 text-start hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      onClick={toggle}
    >
      <strong className="text-xl">{number.format(figure.mean)}</strong>
      <span className="text-muted-foreground">{count}</span>
      <span className="sr-only">{m.subject_ratings_distribution()}</span>
      <ChevronDown aria-hidden="true" className={expanded ? 'size-4 rotate-180' : 'size-4'} />
    </button>
  );
}
