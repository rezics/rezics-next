import { LibraryDisclosureSummary } from '../disclosure-summary';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ContentItem } from '@rezics/ui/content-item';
import { formatJournalAssessment, formatJournalDate } from '@rezics/progress';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { DiaryOccurrence, DiaryPage } from '@rezics/client';
import { displayLibraryTitle } from '../title';
import { diaryReturnContext, type DiaryAddress } from './address';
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
  address: DiaryAddress;
  returnTo: string;
  canOpenSession: boolean;
};

/** The chooser indexes this adjacent group only. A continuation may contain more entries for the same day. */
export function ReadingDay({
  group,
  ...reading
}: ReadingWindow & { group: { date: string; offset: number; rows: DiaryOccurrence[] } }) {
  const prefix = useId();
  const chooser = useRef<HTMLDetailsElement>(null);
  const locale = getLocale();
  const date = recordedDayLabel(group.date, locale);
  const clock =
    group.rows.length > 1 ? new Intl.DateTimeFormat(locale, { timeZone: 'UTC', timeStyle: 'medium' }) : null;
  const day = (
    <time dateTime={group.date}>
      {date} · UTC
    </time>
  );
  useLayoutEffect(() => {
    const node = chooser.current;
    return () => {
      if (node) node.open = false;
    };
  }, [reading.page]);
  return (
    <section aria-label={date} className="min-w-0 space-y-3">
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
              const target = `${prefix}-review-${index}`;
              return (
                <Button
                  key={`${index}:${row.id}`}
                  id={`${prefix}-choice-${index}`}
                  aria-controls={target}
                  type="button"
                  variant="ghost"
                  className="h-auto min-h-11 w-full scroll-mt-28 justify-start gap-3 px-1 py-2 text-start whitespace-normal"
                  onClick={(event) => {
                    const review = event.currentTarget.ownerDocument.getElementById(target);
                    const summary = review?.querySelector('summary');
                    if (!review || !summary || !chooser.current) return;
                    chooser.current.open = false;
                    review.setAttribute('open', '');
                    summary.focus();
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
                    {row.versionSubjectId !== null && row.versionSubject?.label ? (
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
      <ol role="list" className="min-w-0 divide-y divide-border">
        {group.rows.map((occurrence, index) => (
          <ReadingOccurrence
            {...reading}
            key={`${index}:${occurrence.id}`}
            occurrence={occurrence}
            position={group.offset + index + 1}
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
  address,
  returnTo,
  position,
  canOpenSession,
  day,
}: ReadingWindow & {
  occurrence: DiaryOccurrence;
  position: number;
  day: { date: string; prefix: string; index: number } | undefined;
}) {
  const choiceId = day ? `${day.prefix}-choice-${day.index}` : undefined;
  const occurrenceId = 'diary-occurrence-' + occurrence.id;
  const returned = canOpenSession && address.focus === occurrence.id;
  const disclosure = useRef<HTMLDetailsElement>(null);
  // A replacement window can repeat this occurrence with different private facts.
  useLayoutEffect(() => {
    const node = disclosure.current;
    return () => {
      if (node) node.open = false;
    };
  }, [page]);
  const subjectLabel = occurrence.subject?.label ?? m.library_diary_subject_unavailable();
  const subjectLanguage = occurrence.subject?.language ?? m.library_diary_language_unavailable();
  const title = occurrenceTitle(occurrence);
  const versionAttached = occurrence.versionSubjectId !== null;
  const versionLabel = !versionAttached
    ? m.library_diary_version_not_attached()
    : (occurrence.versionSubject?.label ?? m.library_diary_version_unavailable());
  const versionLanguage = !versionAttached
    ? m.library_diary_version_not_attached()
    : (occurrence.versionSubject?.language ?? m.library_diary_language_unavailable());
  const dates = occurrence.reportedDates;
  const startDate = dateReading(occurrence, dates.availability === 'available' ? dates.startDate : null);
  const finishDate = dateReading(occurrence, dates.availability === 'available' ? dates.finishDate : null);
  const facts = [
    { id: 'subject-label', label: m.library_diary_subject_label(), value: subjectLabel },
    { id: 'subject-language', label: m.library_diary_subject_language(), value: subjectLanguage },
    { id: 'version-subject', label: m.library_diary_version_subject(), value: versionLabel },
    { id: 'version-language', label: m.library_diary_version_language(), value: versionLanguage },
    { id: 'reported-start', label: m.library_diary_reported_start(), value: startDate },
    { id: 'reported-finish', label: m.library_diary_reported_finish(), value: finishDate },
    { id: 'recorded-start', label: m.library_diary_recorded_start(), value: nativeTime(occurrence.recordedStartedAt) },
    {
      id: 'recorded-completion',
      label: m.library_diary_recorded_completion(),
      value: nativeTime(occurrence.recordedCompletedAt),
    },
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
        className="h-auto min-h-11 max-w-full px-0 whitespace-normal"
        onClick={(event) => {
          const choice = event.currentTarget.ownerDocument.getElementById(choiceId);
          const menu = choice?.closest('details');
          if (!choice || !menu || !disclosure.current) return;
          disclosure.current.open = false;
          menu.open = true;
          choice.focus();
        }}
      >
        {m.rwdiaryspot_back({ date: day.date })}
      </Button>
    ) : null;
  return (
    <ContentItem
      title={title.text}
      {...(title.lang ? { titleLang: title.lang } : {})}
      headingLevel={3}
      className="h-auto min-w-0 [&_h3]:text-lg [&_h3]:[overflow-wrap:anywhere]"
      state={
        <span className="h-auto max-w-full text-start text-sm font-medium [overflow-wrap:anywhere]">
          {m.library_diary_state({ state: stateLabel(occurrence.state) })}
        </span>
      }
      metadata={
        versionAttached ? (
          <p lang={occurrence.versionSubject?.language ?? undefined}>
            <span className="font-medium">{m.library_diary_version_subject()}:</span> {versionLabel}
          </p>
        ) : null
      }
      preview={
        <div className="min-w-0 space-y-3">
          <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div className="min-w-0">
              <dt className="h-auto min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
                {m.library_diary_reported_start()}
              </dt>
              <dd className="h-auto mt-0.5 min-w-0 [overflow-wrap:anywhere]">{startDate}</dd>
            </div>
            <div className="min-w-0">
              <dt className="h-auto min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
                {m.library_diary_reported_finish()}
              </dt>
              <dd className="h-auto mt-0.5 min-w-0 [overflow-wrap:anywhere]">{finishDate}</dd>
            </div>
          </dl>
          <details
            ref={disclosure}
            id={day ? `${day.prefix}-review-${day.index}` : undefined}
            className="min-w-0 border-t"
          >
            <LibraryDisclosureSummary
              id={canOpenSession ? undefined : occurrenceId}
              aria-describedby={choiceId}
              className="scroll-mt-28 rounded px-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              {m.library_diary_review_details()}
            </LibraryDisclosureSummary>
            <div className="h-auto min-w-0 space-y-4 pb-4 pt-2 [&_h4]:[overflow-wrap:anywhere] [&_p]:[overflow-wrap:anywhere]">
              <p>{m.library_history_recorded_event()}</p>
              <p>
                <span className="font-medium">{m.library_diary_page_order()}:</span>{' '}
                {new Intl.NumberFormat(getLocale()).format(position)} /{' '}
                {new Intl.NumberFormat(getLocale()).format(page.occurrences.length)}
              </p>
              <p className="text-sm">{m.library_diary_review_read_only()}</p>
              <dl className="grid min-w-0 gap-x-5 gap-y-3 sm:grid-cols-2">
                {facts.map(({ id, label, value }) => (
                  <div className="min-w-0" key={id}>
                    <dt className="h-auto min-w-0 text-sm font-medium [overflow-wrap:anywhere]">{label}</dt>
                    <dd className="h-auto mt-1 min-w-0 [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                ))}
                <div className="min-w-0">
                  <dt className="h-auto text-sm font-medium [overflow-wrap:anywhere]">
                    {m.library_diary_occurrence_id()}
                  </dt>
                  <dd className="mt-1 break-all font-mono text-sm">{occurrence.id}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="h-auto text-sm font-medium [overflow-wrap:anywhere]">
                    {m.library_diary_occurrence_revision()}
                  </dt>
                  <dd className="mt-1 font-mono text-sm">{String(occurrence.revision)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="h-auto text-sm font-medium [overflow-wrap:anywhere]">
                    {m.library_diary_page_revision()}
                  </dt>
                  <dd className="mt-1 break-all font-mono text-sm">
                    {page.currentness?.revision ?? m.library_diary_page_revision_unavailable()}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="h-auto text-sm font-medium [overflow-wrap:anywhere]">
                    {m.library_diary_page_order()}
                  </dt>
                  <dd className="mt-1 break-all font-mono text-sm">{page.order}</dd>
                </div>
              </dl>
              <AssessmentReading occurrence={occurrence} />
              {!returned ? backToDay : null}
            </div>
          </details>
        </div>
      }
      actions={
        canOpenSession ? (
          <>
            <Link
              className={buttonVariants({
                variant: 'outline',
                className: 'h-auto min-h-11 max-w-full scroll-mt-28 whitespace-normal',
              })}
              id={occurrenceId}
              aria-describedby={choiceId}
              to="/library/progress/$id"
              params={{ id: occurrence.id }}
              search={{ history: returnContext }}
            >
              {m.library_diary_open_occurrence()}
            </Link>
            {returned ? backToDay : null}
          </>
        ) : null
      }
    />
  );
}
