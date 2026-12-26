import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ContentItem } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRightIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { workbenchTriageOutcome, workbenchTriageTargetKind } from '../moderation/workbench-triage/labels';
import { comparison, dailyActivity, series, type Activity, type Days, type Event, type Measure } from './activity';
import { count, dates, timestamp } from './format';
import { bookInsightsHref, caseHref } from './links';
import type { RecordVisit } from './navigation';
import { DurationSelector, PeriodLabel, windowLabel } from './period';
import { EventMark, Timeline } from './timeline';

function measureLabel(name: Measure) {
  const labels = {
    filed: m.rw_insights_filed,
    pending: m.rw_insights_pending,
    resolved: m.rw_insights_resolved,
    changes: m.rw_insights_changes,
    releases: m.rw_insights_releases,
    withdrawals: m.rw_insights_withdrawals,
  };
  return labels[name]();
}

function eventId(event: Event) {
  return event.kind === 'publication' ? event.revision.id : event.report.id;
}

function eventKey(event: Event) {
  return event.kind + ':' + eventId(event);
}

function eventTitle(event: Event) {
  const eventName =
    event.kind === 'publication'
      ? event.revision.change === 'release'
        ? m.studio_book_history_release()
        : event.revision.change === 'withdrawal'
          ? m.rw_insights_withdrawal()
          : m.rw_insights_change()
      : event.kind === 'filing'
        ? m.rw_insights_filing()
        : m.rw_insights_resolution();
  return event.kind === 'publication' ? eventName : eventName + ' · ' + workbenchTriageTargetKind(event.report.target);
}

function EventItem({
  event,
  id,
  days,
  peers,
}: {
  event: Event;
  id: string;
  days: Days;
  peers: readonly string[] | undefined;
}) {
  const time = timestamp(event.at);
  const short = peers ? shortenIdentifier(eventId(event), peers) : null;
  const title = eventTitle(event);
  const href =
    event.kind === 'publication'
      ? bookInsightsHref(days, id, event.revision.id)
      : caseHref(id, event.report.id, event.report.outcome !== null);
  const action = event.kind === 'publication' ? m.studio_book_history_inspect() : m.moderation_case_open();
  return (
    <ContentItem
      density="compact"
      className="[&_a]:scroll-mt-32 [&_a]:scroll-mb-28"
      headingLevel={3}
      title={title}
      visual={<EventMark name={series(event)} />}
      href={localizeHref(href)}
      primaryLinkDataSlot={eventKey(event)}
      primaryLinkLabel={[action, title, time, short].filter(Boolean).join(' · ')}
      metadata={
        <>
          <time dateTime={event.at}>{time}</time>
          {short && (
            <>
              {' '}
              · <bdi>{short}</bdi>
            </>
          )}
          {event.kind !== 'publication' && (
            <>
              {' · '}
              {workbenchTriageOutcome(event.report.outcome).value}
            </>
          )}
        </>
      }
      railPlacement={event.kind === 'publication' ? 'responsive' : 'beside'}
      trailing={<ChevronRightIcon aria-hidden className="size-4 text-muted-foreground rtl:rotate-180" />}
    />
  );
}

type Props = { activity: Activity; days: Days; onDays: (days: Days) => void; visit: RecordVisit | undefined };
type Window = 'current' | 'previous';
type Summary = ReturnType<typeof comparison>[Window] & { buckets: ReturnType<typeof dailyActivity> };

function EventExplorer({
  activity,
  days,
  summary,
  peak,
  visit,
  window,
}: Pick<Props, 'activity' | 'days' | 'visit'> & {
  window: Window;
  summary: Summary;
  peak: number;
}) {
  const listId = useId();
  const [from, select] = useState<number | null>(visit?.selection?.day ?? null);
  const selected = summary.buckets.find((day) => day.from === from);
  const events = selected?.events ?? summary.events;
  const peers = identityPeers(events, eventId, (event) => [eventTitle(event), timestamp(event.at)]);
  const range = selected ?? summary.period;
  return (
    <>
      <Timeline
        days={summary.buckets}
        peak={peak}
        book={activity.kind === 'book'}
        partial={activity.more}
        selected={selected}
        onSelect={select}
        listId={listId}
      />
      <section id={listId} className="space-y-2 border-t pt-4">
        <h2
          data-event-heading
          tabIndex={-1}
          className="scroll-mt-32 text-lg font-semibold break-keep wrap-anywhere"
          aria-live="polite"
          aria-atomic="true"
        >
          {dates(range)} · UTC
        </h2>
        {events.length ? (
          <ul className="px-1" onClick={(event) => visit?.open(event, window, selected?.from ?? null)}>
            {events.map((event) => (
              <EventItem
                key={eventKey(event)}
                event={event}
                peers={peers.get(eventId(event))}
                id={activity.id}
                days={days}
              />
            ))}
          </ul>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {activity.more ? m.rw_insights_partial_empty() : m.rw_insights_empty()}
          </p>
        )}
      </section>
    </>
  );
}

export function Comparison({ activity, days, onDays, visit }: Props) {
  const chartId = useId();
  const periods = comparison(activity, days);
  const windows = {
    current: { ...periods.current, buckets: dailyActivity(periods.current) },
    previous: { ...periods.previous, buckets: dailyActivity(periods.previous) },
  };
  const [window, setWindow] = useState<Window>(() => {
    const selection = visit?.selection;
    if (!selection || selection.day === null) return selection?.range ?? 'current';
    // A new UTC day can move the selected date into the preceding window.
    return windows.previous.buckets.some((day) => day.from === selection.day) ? 'previous' : 'current';
  });
  const other = window === 'current' ? 'previous' : 'current';
  const selected = windows[window];
  const buckets = [...windows.current.buckets, ...windows.previous.buckets];
  const peak = Math.max(1, ...buckets.map((day) => day.events.length));
  const unclassified = (key: Window) => windows[key].buckets.some((day) => day.segments.has('unclassified'));
  const hasUnclassified = unclassified('current') || unclassified('previous');
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{m.rw_insights_periods()}</h2>
        <DurationSelector days={days} controls={chartId} onDays={onDays} />
      </div>
      <div className="grid grid-cols-2 gap-2 border-b" role="group" aria-label={m.rw_insights_range()}>
        {(['current', 'previous'] as const).map((key) => (
          <Button
            key={key}
            type="button"
            variant="ghost"
            className="h-auto min-w-0 flex-col items-start justify-start gap-1 rounded-none border-0 border-b-2 border-transparent px-1 py-2 text-start whitespace-normal text-muted-foreground aria-pressed:border-primary aria-pressed:text-foreground sm:px-3"
            aria-pressed={window === key}
            aria-controls={chartId}
            onClick={() => setWindow(key)}
          >
            <PeriodLabel period={key} selected={window === key} />
            <span className="max-w-full text-sm font-semibold break-keep wrap-anywhere tabular-nums min-[360px]:text-base sm:text-xl">
              {dates(windows[key].period)}
            </span>
            {unclassified(key) && <span className="max-w-full wrap-anywhere">{m.rw_insights_unchecked()}</span>}
          </Button>
        ))}
      </div>
      <div id={chartId} className="space-y-5">
        <dl
          className="grid grid-cols-3 gap-x-3 gap-y-1 py-1 tabular-nums sm:px-3"
          aria-live="polite"
          aria-atomic="true"
        >
          {[...selected.measures].map(([name, value]) => (
            <div key={name} className="row-span-3 grid min-w-0 grid-rows-subgrid">
              <dt className="text-sm font-medium">{measureLabel(name)}</dt>
              <dd
                className={
                  'font-semibold tracking-tight ' + (value.partial ? 'text-lg sm:text-2xl' : 'text-3xl sm:text-4xl')
                }
              >
                <span className="sr-only">{windowLabel(window)} </span>
                <span>{count(value)}</span>
              </dd>
              <dd className="text-sm text-muted-foreground">
                {windowLabel(other)}
                {' · '}
                {count(windows[other].measures.get(name)!)}
              </dd>
            </div>
          ))}
        </dl>
        <div className="space-y-1 text-sm text-muted-foreground">
          {activity.more && <p className="font-medium text-foreground">{m.rw_insights_partial()}</p>}
          {hasUnclassified && <p className="text-foreground">{m.rw_insights_unclassified()}</p>}
          <p className="flex flex-wrap gap-x-3">
            {!activity.more && !hasUnclassified && <span>{m.rw_insights_covered()}</span>}
            <span>{m.rw_insights_checked({ time: timestamp(activity.observedAt) })}</span>
          </p>
          <NativeDisclosure label={m.rw_insights_method()}>
            {activity.kind === 'realm' ? m.rw_insights_report_scope() : m.rw_insights_book_scope()}
          </NativeDisclosure>
        </div>
        <EventExplorer
          key={selected.period.from}
          activity={activity}
          days={days}
          summary={selected}
          peak={peak}
          visit={visit}
          window={window}
        />
      </div>
    </section>
  );
}
