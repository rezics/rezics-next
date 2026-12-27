import { ResourceDetailsDialog } from '../../../resource-details';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { useId, useLayoutEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Cover } from '@rezics/ui/cover';
import { coverSrc } from '../../../media/cover-src';
import { ListRow } from '@rezics/ui/list-row';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { formatJournalAssessment, formatJournalDate } from '@rezics/progress';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { DiaryOccurrence, DiaryPage } from '@rezics/client';
import { displayLibraryTitle } from '../../title';
import { diaryReturnContext, type DiaryAddress } from './address';
import { FilmComparison, filmVersion, viewingDate } from './film-journal';
import { recordedDayLabel } from './timeline';

type ReportedDate = Extract<DiaryOccurrence['reportedDates'], { availability: 'available' }>['startDate'];

function dateReading(occurrence: DiaryOccurrence, value: ReportedDate) {
  if (occurrence.reportedDates.availability === 'unavailable') return m.library_diary_reported_unavailable();
  return value === null ? m.library_diary_reported_not_reported() : formatJournalDate(value);
}

function stateLabel(state: DiaryOccurrence['state']) {
  if (state === 'completed') return m.library_progress_state_completed();
  if (state === 'abandoned') return m.library_progress_state_abandoned();
  return m.library_progress_state_active();
}

function nativeTime(value: string | null): ReactNode {
  if (value === null) return m.library_diary_not_completed();
  return (
    <span className="block min-w-0">
      <time dateTime={value}>
        {new Intl.DateTimeFormat(getLocale(), {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          second: '2-digit',
          timeZone: 'UTC',
          timeZoneName: 'short',
        }).format(new Date(value))}
      </time>
      <code
        className="mt-1 block break-all text-xs text-muted-foreground"
        aria-label={m.library_diary_recorded_timestamp_exact()}
      >
        {value}
      </code>
    </span>
  );
}

function AssessmentReading({ occurrence }: { occurrence: DiaryOccurrence }) {
  const assessment = occurrence.assessment;
  const supported = assessment !== undefined && assessment.meaningRevision === 1;
  return (
    <div className="space-y-1">
      <h4 className="text-sm font-medium">{m.library_occurrence_assessment()}</h4>
      <p className="text-sm">
        {!supported
          ? m.library_occurrence_assessment_unavailable()
          : assessment.units === null
            ? m.library_diary_assessment_cleared()
            : m.library_diary_assessment_value({ value: formatJournalAssessment(assessment.units) })}
      </p>
      <p className="text-sm text-muted-foreground">{m.library_diary_assessment_scope()}</p>
      {supported ? (
        <p className="text-xs text-muted-foreground">
          {m.library_diary_assessment_meaning_revision({ revision: String(assessment.meaningRevision) })}
        </p>
      ) : null}
    </div>
  );
}

function occurrenceTitle({ subject }: DiaryOccurrence) {
  return subject?.label && subject.language
    ? displayLibraryTitle({ value: subject.label, language: subject.language }, getLocale())
    : { text: subject?.label ?? m.library_diary_subject_unavailable(), lang: undefined };
}

type ReadingWindow = {
  page: DiaryPage;
  viewings: Map<string, DiaryOccurrence[]>;
  address: DiaryAddress;
  returnTo: string;
  canOpenSession: boolean;
  onOpen: MouseEventHandler<HTMLAnchorElement>;
};

/** The chooser indexes this adjacent group only. A continuation may contain more entries for the same day. */
export function ReadingDay({
  group,
  ...reading
}: ReadingWindow & { group: { date: string; offset: number; rows: DiaryOccurrence[] } }) {
  const prefix = useId();
  const chooser = useRef<HTMLDetailsElement>(null);
  // A new page can reuse an occurrence ID with different private facts.
  const [review, setReview] = useState<{ page: DiaryPage; index: number }>();
  if (review && review.page !== reading.page) setReview(undefined);
  const locale = getLocale();
  const date = recordedDayLabel(group.date, locale);
  const clock =
    group.rows.length > 1 ? new Intl.DateTimeFormat(locale, { timeZone: 'UTC', timeStyle: 'medium' }) : null;
  const dayLabel = `${m.library_diary_recorded_start()} · ${date} (UTC)`;
  const day = <time dateTime={group.date}>{dayLabel}</time>;
  useLayoutEffect(() => {
    const node = chooser.current;
    return () => {
      if (node) node.open = false;
    };
  }, [reading.page]);
  return (
    <section aria-label={dayLabel} className="min-w-0 space-y-3">
      {clock ? (
        <details ref={chooser} className="min-w-0 border-b text-sm">
          <LibraryDisclosureSummary className="font-medium">
            <span className="flex flex-wrap items-center justify-between gap-x-3 py-2">
              {day}
              <span className="text-primary">{m.rwdiaryspot_choose()}</span>
            </span>
          </LibraryDisclosureSummary>
          <div className="divide-y pb-2">
            {group.rows.map((row, index) => {
              const title = occurrenceTitle(row);
              return (
                <Button
                  size="sm"
                  key={`${index}:${row.id}`}
                  id={`${prefix}-choice-${index}`}
                  aria-haspopup="dialog"
                  type="button"
                  variant="ghost"
                  className="ui-control-sm w-full scroll-mt-28 justify-start gap-3 px-1 py-2 text-start"
                  onClick={() => {
                    if (!chooser.current) return;
                    chooser.current.open = false;
                    setReview({ page: reading.page, index });
                  }}
                >
                  <time
                    dateTime={row.recordedStartedAt}
                    className="shrink-0 tabular-nums"
                    title={row.recordedStartedAt}
                  >
                    {clock.format(new Date(row.recordedStartedAt))}
                  </time>
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <bdi lang={title.lang}>{title.text}</bdi>
                    {row.subject?.film ? (
                      <span>
                        {' '}
                        · <bdi lang={row.versionSubject?.language ?? undefined}>{filmVersion(row)}</bdi>
                        {row.state === 'completed' ? ' · ' + viewingDate(row) : null}
                      </span>
                    ) : row.versionSubjectId !== null && row.versionSubject?.label ? (
                      <bdi lang={row.versionSubject.language ?? undefined}> · {row.versionSubject.label}</bdi>
                    ) : null}
                    <span className="text-muted-foreground"> · {stateLabel(row.state)}</span>
                  </span>
                </Button>
              );
            })}
          </div>
        </details>
      ) : (
        <p className="flex items-center gap-3 text-sm font-medium text-muted-foreground">
          {day}
          <span aria-hidden="true" className="h-px min-w-3 flex-1 bg-border" />
        </p>
      )}
      <ol role="list" className="min-w-0 space-y-3">
        {group.rows.map((occurrence, index) => (
          <ReadingOccurrence
            {...reading}
            key={`${index}:${occurrence.id}`}
            occurrence={occurrence}
            position={group.offset + index + 1}
            dayLabel={dayLabel}
            open={review?.page === reading.page && review?.index === index}
            onOpenChange={(open) => setReview(open ? { page: reading.page, index } : undefined)}
            day={clock ? { date, prefix, index } : undefined}
          />
        ))}
      </ol>
    </section>
  );
}

/** This compact native projection contains no reflection or amount. Open the occurrence for those owner reads. */
function ReadingOccurrence({
  occurrence,
  page,
  viewings,
  address,
  returnTo,
  position,
  open,
  onOpenChange,
  canOpenSession,
  onOpen,
  dayLabel,
  day,
}: ReadingWindow & {
  occurrence: DiaryOccurrence;
  position: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dayLabel: string;
  day: { date: string; prefix: string; index: number } | undefined;
}) {
  const choiceId = day ? `${day.prefix}-choice-${day.index}` : undefined;
  const occurrenceId = 'diary-occurrence-' + occurrence.id;
  const returned = canOpenSession && address.focus === occurrence.id;
  const trigger = useRef<HTMLButtonElement>(null);
  const returnChoice = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) returnChoice.current = null;
  }, [open]);
  const subjectLanguage = occurrence.subject?.language ?? m.library_diary_language_unavailable();
  const title = occurrenceTitle(occurrence);
  const versionAttached = occurrence.versionSubjectId !== null;
  const film = occurrence.subject?.film;
  const viewing = film && occurrence.state === 'completed';
  const group = viewing ? viewings.get(occurrence.subjectId) : undefined;
  const versionLabel = film
    ? filmVersion(occurrence)
    : !versionAttached
      ? m.library_diary_version_not_attached()
      : (occurrence.versionSubject?.label ?? m.library_diary_version_unavailable());
  const dates = occurrence.reportedDates;
  const started = new Intl.DateTimeFormat(getLocale(), { timeZone: 'UTC', timeStyle: 'medium' }).format(
    new Date(occurrence.recordedStartedAt),
  );
  const startDate = dateReading(occurrence, dates.availability === 'available' ? dates.startDate : null);
  const finish = dates.availability === 'available' ? dates.finishDate : null;
  const finishDate = dateReading(occurrence, finish);
  const finishLabel =
    finish?.month !== undefined && finish.day === undefined
      ? viewing
        ? m.library_diary_film_month()
        : m.library_diary_reported_finish_month()
      : viewing
        ? m.library_diary_film_date()
        : m.library_diary_reported_finish();
  const facts = [
    [m.library_diary_recorded_start(), nativeTime(occurrence.recordedStartedAt)],
    [m.library_diary_recorded_completion(), nativeTime(occurrence.recordedCompletedAt)],
    [m.library_diary_reported_start(), startDate],
    [finishLabel, finishDate],
  ] as const;
  const technical = [
    [m.library_diary_subject_language(), subjectLanguage],
    versionAttached
      ? [
          m.library_diary_version_language(),
          occurrence.versionSubject?.language ?? m.library_diary_language_unavailable(),
        ]
      : [m.library_diary_version_subject(), versionLabel],
    [m.library_diary_occurrence_id(), occurrence.id],
    [m.library_diary_occurrence_revision(), String(occurrence.revision)],
    [m.library_diary_page_revision(), page.currentness?.revision ?? m.library_diary_page_revision_unavailable()],
  ];
  const returnContext = diaryReturnContext({
    ...address,
    snapshot: page.currentness?.revision,
    focus: occurrence.id,
    returnTo,
  });
  const backToDay =
    day && choiceId ? (
      <Button
        type="button"
        variant="link"
        className="ui-control px-0"
        onClick={(event) => {
          const choice = event.currentTarget.ownerDocument.getElementById(choiceId);
          const menu = choice?.closest('details');
          if (!choice || !menu) return;
          menu.open = true;
          if (open) {
            returnChoice.current = choice;
            onOpenChange(false);
          } else choice.focus();
        }}
      >
        {m.rwdiaryspot_back({ date: day.date })}
      </Button>
    ) : null;
  return (
    <ListRow className="min-w-0 space-y-2 py-3 [overflow-wrap:anywhere]">
      <div className="flex items-start gap-3">
        {occurrence.subject?.label ? (
          <Cover
            decorative
            size="sm"
            maxBlockSize={88}
            src={coverSrc}
            cover={null}
            subject={{ id: occurrence.subject.id, title: title.text, types: [] }}
          />
        ) : null}
        <div className="min-w-0 space-y-1">
          <ContentItemHeading lang={title.lang} level={3} className="text-lg font-semibold">
            {canOpenSession ? (
              <Link
                className="scroll-mt-28 rounded-sm underline decoration-border underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={[
                  title.text,
                  ...(film ? [versionLabel] : []),
                  ...(viewing ? [finishLabel, finishDate] : []),
                  stateLabel(occurrence.state),
                  dayLabel,
                  started,
                  m.library_diary_open_occurrence(),
                ].join(' · ')}
                id={occurrenceId}
                data-history-return-key={occurrence.id}
                onClick={onOpen}
                aria-describedby={choiceId}
                to="/library/progress/$id"
                params={{ id: occurrence.id }}
                search={{ history: returnContext }}
              >
                <bdi lang={title.lang}>{title.text}</bdi>
              </Link>
            ) : (
              <bdi lang={title.lang}>{title.text}</bdi>
            )}
          </ContentItemHeading>
          {versionAttached || film ? (
            <p className="text-sm text-muted-foreground">
              {film
                ? versionAttached && occurrence.versionSubject?.label
                  ? m.library_diary_film_edition() + ' · '
                  : null
                : m.library_diary_version_subject() + ' '}
              <bdi lang={occurrence.versionSubject?.language ?? undefined}>{versionLabel}</bdi>
            </p>
          ) : null}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{stateLabel(occurrence.state)}</span>
            <time dateTime={occurrence.recordedStartedAt} className="tabular-nums">
              {m.library_diary_start_time({ time: started })}
            </time>
          </div>
        </div>
      </div>
      {viewing ? (
        <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
          <span className="text-muted-foreground">{finishLabel}</span>
          <span className="font-semibold tabular-nums">{finishDate}</span>
          {dates.availability === 'available' && dates.startDate ? (
            <span className="text-muted-foreground">
              {m.library_diary_reported_start()} · {startDate}
            </span>
          ) : null}
        </div>
      ) : (
        <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-0.5 text-sm [overflow-wrap:anywhere]">
          <div className="row-span-2 grid min-w-0 grid-rows-subgrid">
            <dt className="self-end text-muted-foreground">{m.library_diary_reported_start()}</dt>
            <dd>{startDate}</dd>
          </div>
          <div className="row-span-2 grid min-w-0 grid-rows-subgrid">
            <dt className="self-end text-muted-foreground">{finishLabel}</dt>
            <dd>{finishDate}</dd>
          </div>
        </dl>
      )}
      {group && group.length > 1 && group[0] === occurrence ? (
        <FilmComparison
          rows={group}
          address={{ ...address, snapshot: page.currentness?.revision }}
          returnTo={returnTo}
          canOpenSession={canOpenSession}
          onOpen={onOpen}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-x-5">
        <Button
          ref={trigger}
          type="button"
          variant="link"
          className="ui-control px-0 text-start whitespace-normal"
          id={canOpenSession ? undefined : occurrenceId}
          aria-haspopup="dialog"
          aria-describedby={choiceId}
          onClick={() => onOpenChange(true)}
        >
          {m.library_diary_review_details()}
        </Button>
        <ResourceDetailsDialog
          label={m.library_diary_review_details()}
          open={open}
          onOpenChange={onOpenChange}
          triggerRef={trigger}
          finalFocus={() => {
            const target = returnChoice.current;
            return target?.isConnected ? target : (trigger.current ?? false);
          }}
        >
          <div className="h-auto min-w-0 space-y-4 pb-4 pt-2 [&_h4]:[overflow-wrap:anywhere] [&_p]:[overflow-wrap:anywhere]">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">{stateLabel(occurrence.state)}</p>
              <h3 className="text-lg font-semibold [overflow-wrap:anywhere]">
                <bdi lang={title.lang}>{title.text}</bdi>
              </h3>
              {versionAttached || film ? (
                <p className="text-sm">
                  <bdi lang={occurrence.versionSubject?.language ?? undefined}>{versionLabel}</bdi>
                </p>
              ) : null}
            </div>
            <dl className="grid min-w-0 gap-x-5 gap-y-3 sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <div className="min-w-0" key={label}>
                  <dt className="text-sm font-medium [overflow-wrap:anywhere]">{label}</dt>
                  <dd className="mt-1 [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
            <AssessmentReading occurrence={occurrence} />
            {backToDay}
            <details className="border-t pt-2 text-sm">
              <LibraryDisclosureSummary>{m.catalogue_technical_details()}</LibraryDisclosureSummary>
              <p className="my-2">
                {m.library_diary_page_order()}: {new Intl.NumberFormat(getLocale()).format(position)} /{' '}
                {new Intl.NumberFormat(getLocale()).format(page.occurrences.length)}
              </p>
              <dl className="grid min-w-0 gap-x-5 gap-y-3 sm:grid-cols-2">
                {technical.map(([label, value]) => (
                  <div className="min-w-0" key={label}>
                    <dt className="font-medium [overflow-wrap:anywhere]">{label}</dt>
                    <dd className="mt-1 font-mono [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </div>
        </ResourceDetailsDialog>
        {returned ? backToDay : null}
      </div>
    </ListRow>
  );
}
