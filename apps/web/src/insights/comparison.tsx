import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ContentItem } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRightIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { workbenchTriageOutcome, workbenchTriageTargetKind } from '../moderation/workbench-triage/labels';
import { comparison, dailyActivity, series, type Activity, type Days, type Event, type Measure } from './activity';
import { count, dates, dayLabel, timestamp } from './format';
import { bookInsightsHref, caseHref } from './links';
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

function EventItem({ event, id, days }: { event: Event; id: string; days: Days }) {
  const time = timestamp(event.at);
  const title =
    event.kind === 'publication'
      ? event.revision.change === 'release'
        ? m.studio_book_history_release()
        : event.revision.change === 'withdrawal'
          ? m.rw_insights_withdrawal()
          : m.rw_insights_change()
      : event.kind === 'filing'
        ? m.rw_insights_filing()
        : m.rw_insights_resolution();
  const href =
    event.kind === 'publication'
      ? bookInsightsHref(days, id, event.revision.id)
      : caseHref(id, event.report.id, event.report.outcome !== null);
  const action = event.kind === 'publication' ? m.studio_book_history_inspect() : m.moderation_case_open();
  return (
    <ContentItem
      density="compact"
      headingLevel={3}
      title={title}
      visual={<EventMark name={series(event)} />}
      href={localizeHref(href)}
      primaryLinkLabel={[action, title, time, event.kind === 'publication' ? event.revision.id : event.report.id].join(
        ' · ',
      )}
      metadata={
        <>
          <time dateTime={event.at}>{time}</time>
          {event.kind !== 'publication' && (
            <>
              {' · '}
              {workbenchTriageTargetKind(event.report.target)}
              {' · '}
              {workbenchTriageOutcome(event.report.outcome).value}
            </>
          )}
        </>
      }
      trailing={
        <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
          {action}
          <ChevronRightIcon aria-hidden className="size-4 shrink-0" />
        </span>
      }
    />
  );
}

type Props = { activity: Activity; days: Days; onDays: (days: Days) => void };
type Window = 'current' | 'previous';
type Summary = ReturnType<typeof comparison>[Window] & { buckets: ReturnType<typeof dailyActivity> };

function windowLabel(window: Window) {
  return window === 'current' ? m.rw_activity_recent() : m.rw_insights_previous();
}

function EventExplorer({
  activity,
  days,
  summary,
  peak,
}: Pick<Props, 'activity' | 'days'> & {
  summary: Summary;
  peak: number;
}) {
  const listId = useId();
  const [from, select] = useState<number | null>(null);
  const selected = summary.buckets.find((day) => day.from === from);
  const events = selected?.events ?? summary.events;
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
        <h2 className="text-lg font-semibold break-keep wrap-anywhere" aria-live="polite" aria-atomic="true">
          {dates(range)} · UTC
        </h2>
        {events.length ? (
          <ul className="px-1">
            {events.map((event) => (
              <EventItem
                key={event.kind + (event.kind === 'publication' ? event.revision.id : event.report.id)}
                event={event}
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

export function Comparison({ activity, days, onDays }: Props) {
  const chartId = useId();
  const [window, setWindow] = useState<Window>('current');
  const other = window === 'current' ? 'previous' : 'current';
  const periods = comparison(activity, days);
  const windows = {
    current: { ...periods.current, buckets: dailyActivity(periods.current) },
    previous: { ...periods.previous, buckets: dailyActivity(periods.previous) },
  };
  const selected = windows[window];
  const buckets = [...windows.current.buckets, ...windows.previous.buckets];
  const peak = Math.max(1, ...buckets.map((day) => day.events.length));
  const unclassified = buckets.some((day) => day.segments.has('unclassified'));
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{m.rw_insights_periods()}</h2>
        <div className="flex gap-1 rounded-full bg-muted p-1" role="group" aria-label={m.rw_insights_periods()}>
          {(['7', '28'] as const).map((value) => (
            <Button
              key={value}
              type="button"
              aria-pressed={days === value}
              aria-controls={chartId}
              className="min-h-10 pointer-coarse:min-h-11"
              variant={days === value ? 'default' : 'ghost'}
              onClick={() => {
                if (days !== value) onDays(value);
              }}
            >
              {dayLabel(Number(value))}
            </Button>
          ))}
        </div>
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
            <span>{windowLabel(key)}</span>
            <span className="max-w-full text-sm font-semibold break-keep wrap-anywhere tabular-nums min-[360px]:text-base sm:text-xl">
              {dates(windows[key].period)}
            </span>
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
          {unclassified && <p>{m.rw_insights_unclassified()}</p>}
          <p>
            {m.rw_insights_checked({ time: timestamp(activity.observedAt) })}
            {!activity.more && ' · ' + m.rw_insights_covered()}
          </p>
          <NativeDisclosure label={m.rw_insights_method()}>
            {activity.kind === 'realm' ? m.rw_insights_report_scope() : m.rw_insights_book_scope()}
          </NativeDisclosure>
        </div>
        <EventExplorer key={selected.period.from} activity={activity} days={days} summary={selected} peak={peak} />
      </div>
    </section>
  );
}
