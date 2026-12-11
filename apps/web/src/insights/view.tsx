import { ContentItem } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeftIcon, ChevronRightIcon, RefreshCwIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { workbenchTriageOutcome, workbenchTriageTargetKind } from '../moderation/workbench-triage/labels';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { shellNavigationLinkClass } from '../shell/navigation-view';
import { PageHeading } from '../shell/page-heading';
import {
  comparison,
  type Activity,
  type Count,
  type Days,
  type Event,
  type Measure,
  type Period,
  type RealmActivity,
} from './activity';
import type { Inventory, Result, Scope, Version } from './contract';
import { bookInsightsHref, caseHref, queueHref } from './links';

const link = buttonVariants({
  variant: 'outline',
  className: 'h-auto min-h-10 max-w-full whitespace-normal text-start pointer-coarse:min-h-11',
});
const back = buttonVariants({
  variant: 'ghost',
  className: 'h-auto min-h-10 max-w-full whitespace-normal text-start pointer-coarse:min-h-11',
});
const subtle = 'text-sm text-muted-foreground';
const heading = 'text-lg font-semibold';
const bookTitle = (item: { id: string; title: string | null }) =>
  item.title?.trim() || m.studio_books_open({ id: item.id });
const dayLabel = (days: number) =>
  new Intl.NumberFormat(getLocale(), { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(days);

function timestamp(instant: string) {
  return (
    new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(
      new Date(instant),
    ) + ' UTC'
  );
}

function dates({ from, until }: Period) {
  return new Intl.DateTimeFormat(getLocale(), {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(from, until - 1);
}

function count({ value, partial }: Count) {
  const number = value.toLocaleString(getLocale());
  if (!partial) return number;
  return value ? m.rw_insights_at_least({ count: number }) : m.rw_insights_unknown();
}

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

function Queue({ activity }: { activity: RealmActivity }) {
  const { id, pending } = activity;
  const oldest = pending.oldest;
  const elapsed = oldest
    ? Math.floor((Date.parse(activity.observedAt) - Date.parse(oldest.createdAt)) / 86_400_000)
    : 0;
  return (
    <section className="space-y-2 border-b pb-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className={heading}>{m.rw_insights_open()}</h2>
        <strong className="text-2xl tabular-nums">{count({ value: pending.count, partial: pending.more })}</strong>
      </div>
      {oldest && (
        <p className="text-sm">
          <a
            className="font-medium text-primary underline underline-offset-4"
            href={localizeHref(caseHref(id, oldest.id, false, true))}
          >
            {m.rw_insights_oldest()}
          </a>
          {' · '}
          <time dateTime={oldest.createdAt}>{timestamp(oldest.createdAt)}</time>
          {elapsed > 0 && <> · {dayLabel(elapsed)}</>}
        </p>
      )}
      {pending.more && <p className={subtle}>{m.rw_insights_sparse()}</p>}
      <div className="flex flex-wrap gap-2">
        <a className={link} href={localizeHref(queueHref(id, false))}>
          {m.rw_insights_queue()}
        </a>
        <a className={link} href={localizeHref(queueHref(id, true))}>
          {m.moderation_workbench_queue_resolved()}
        </a>
      </div>
    </section>
  );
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

type Selection = { days: Days; onDays: (days: Days) => void };

function Comparison({ activity, days, onDays }: Selection & { activity: Activity }) {
  const { current, previous } = comparison(activity, days);
  const unclassified = [current, previous].some((period) =>
    period.events.some((entry) => entry.kind === 'publication' && entry.revision.change === 'unclassified'),
  );
  return (
    <>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={heading}>{m.rw_insights_periods()}</h2>
          <div className="flex flex-wrap gap-1" role="group" aria-label={m.rw_insights_periods()}>
            {(['7', '28'] as const).map((value) => (
              <Button
                key={value}
                type="button"
                aria-pressed={days === value}
                className="min-h-10 pointer-coarse:min-h-11"
                variant={days === value ? 'secondary' : 'ghost'}
                onClick={() => {
                  if (days !== value) onDays(value);
                }}
              >
                {dayLabel(Number(value))}
              </Button>
            ))}
          </div>
        </div>
        <table className="w-full table-fixed text-sm tabular-nums">
          <caption className="sr-only">
            {activity.kind === 'book' ? m.rw_insights_book() : m.rw_insights_realm()}
          </caption>
          <thead>
            <tr className="border-b align-top">
              <th scope="col" className="w-[38%] pb-3 text-start font-medium">
                {m.rw_insights_title()}
              </th>
              {[current, previous].map((summary) => (
                <th key={summary.period.from} scope="col" className="pb-3 ps-2 text-end font-medium">
                  {summary === current ? m.rw_insights_current() : m.rw_insights_previous()}
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">{dates(summary.period)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody aria-live="polite">
            {[...current.measures].map(([name, value]) => (
              <tr key={name} className="border-b">
                <th scope="row" className="py-3 text-start font-medium">
                  {measureLabel(name)}
                </th>
                <td className="py-3 ps-2 text-end text-lg font-semibold">{count(value)}</td>
                <td className="py-3 ps-2 text-end text-muted-foreground">{count(previous.measures.get(name)!)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className={subtle}>
          <p>{activity.kind === 'realm' ? m.rw_insights_report_scope() : m.rw_insights_book_scope()}</p>
          {activity.more ? (
            <p className="font-medium text-foreground">{m.rw_insights_partial()}</p>
          ) : (
            <p>{m.rw_insights_covered()}</p>
          )}
          {unclassified && <p>{m.rw_insights_unclassified()}</p>}
        </div>
      </section>
      <section className="space-y-2">
        <h2 className={heading}>{dates(current.period)} · UTC</h2>
        {current.events.length ? (
          <ul>
            {current.events.map((event) => (
              <EventItem
                key={event.kind + (event.kind === 'publication' ? event.revision.id : event.report.id)}
                event={event}
                id={activity.id}
                days={days}
              />
            ))}
          </ul>
        ) : (
          <p className={subtle}>{activity.more ? m.rw_insights_partial_empty() : m.rw_insights_empty()}</p>
        )}
      </section>
    </>
  );
}

function Books({ page, days, later }: { page: Inventory; days: Days; later: boolean }) {
  const coverage = page.binding.scope.crossHome;
  return (
    <section className="space-y-3">
      <h2 className={heading}>{m.rw_insights_choose()}</h2>
      <p className={subtle}>
        {coverage === 'complete'
          ? m.studio_books_complete()
          : coverage === 'partial'
            ? m.studio_books_partial()
            : m.studio_books_same_home()}
      </p>
      {page.books.length ? (
        <ul>
          {page.books.map((book) => (
            <ContentItem
              key={book.id}
              title={bookTitle(book)}
              href={localizeHref(bookInsightsHref(days, book.id))}
              headingLevel={3}
              trailing={<ChevronRightIcon aria-hidden className="size-4" />}
            />
          ))}
        </ul>
      ) : (
        <p>{later || page.next || coverage !== 'complete' ? m.studio_books_empty_page() : m.studio_books_empty()}</p>
      )}
    </section>
  );
}

function Outline({ page }: { page: Version }) {
  return (
    <section className="space-y-3">
      <h2 className={heading}>{bookTitle(page)}</h2>
      <p className={subtle}>{m.studio_book_history_version_value({ revision: page.revisionId })}</p>
      {page.withdrawn ? (
        <p>{m.studio_book_history_release_empty()}</p>
      ) : (
        <>
          <p className={subtle}>{m.studio_book_history_outline_help()}</p>
          {page.items.length ? (
            <ol className="divide-y">
              {page.items.map((item, index) => (
                <li key={index} className="py-3">
                  {item.kind === 'part' ? (
                    <strong>{item.title ?? m.studio_book_history_part_unavailable()}</strong>
                  ) : (
                    (item.title ?? m.studio_book_history_chapter_unavailable())
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <p>{m.studio_book_history_outline_empty()}</p>
          )}
        </>
      )}
    </section>
  );
}

type Props = Selection & {
  scope: Scope;
  result: Result | null;
  busy: boolean;
  onRead: (scope: Scope) => void;
};

export function InsightsView({ scope, result, busy, days, onDays, onRead }: Props) {
  const realm = scope.kind === 'realm';
  const home = realm ? '/realms/' + scope.id : '/studio';
  const title = realm
    ? m.rw_insights_realm()
    : scope.kind === 'version'
      ? m.studio_book_history_inspect()
      : m.rw_insights_book();
  const activity = result?.kind === 'realm' || result?.kind === 'book' ? result : null;
  const next = result?.kind === 'inventory' || result?.kind === 'version' ? result.next : null;
  const later =
    (scope.kind === 'inventory' && scope.page !== null) || (scope.kind === 'version' && scope.cursor !== null);
  const ready = result && !['denied', 'unavailable', 'stale'].includes(result.kind);
  return (
    <article aria-busy={busy} className="mx-auto w-full min-w-0 max-w-3xl space-y-6 py-4 text-foreground wrap-anywhere">
      {ready && (
        <ShellContextNavigation workspace label={realm ? m.rw_insights_realm() : m.studio_title()}>
          {result.kind === 'realm' ? (
            <>
              <a
                className={shellNavigationLinkClass}
                href={localizeHref('/realms/' + result.id + '/manage?section=moderation')}
              >
                {m.rw_insights_manage()}
              </a>
              <a className={shellNavigationLinkClass} href={localizeHref(queueHref(result.id, false))}>
                {m.rw_insights_queue()}
              </a>
              <a className={shellNavigationLinkClass} href={localizeHref(queueHref(result.id, true))}>
                {m.moderation_workbench_queue_resolved()}
              </a>
            </>
          ) : (
            <>
              <a className={shellNavigationLinkClass} href={localizeHref('/studio')}>
                {m.studio_title()}
              </a>
              <a className={shellNavigationLinkClass} href={localizeHref('/studio?books=1')}>
                {m.studio_books_heading()}
              </a>
              <a
                className={shellNavigationLinkClass}
                href={localizeHref(bookInsightsHref(days))}
                aria-current={scope.kind === 'inventory' ? 'page' : undefined}
              >
                {m.rw_insights_title()}
              </a>
            </>
          )}
        </ShellContextNavigation>
      )}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {result?.kind === 'realm' && (
            <a className={back} href={localizeHref('/realms/' + result.id + '/manage?section=moderation')}>
              <ArrowLeftIcon aria-hidden />
              {m.rw_insights_manage()}
            </a>
          )}
          {scope.kind === 'version' && (
            <a className={back} href={localizeHref(bookInsightsHref(days, scope.id))}>
              <ArrowLeftIcon aria-hidden />
              {m.rw_insights_book()}
            </a>
          )}
          <a className={back} href={localizeHref(home)}>
            {realm ? m.realm_claim_status_back() : m.studio_title()}
          </a>
          {(scope.kind === 'book' || scope.kind === 'version') && (
            <a className={back} href={localizeHref(bookInsightsHref(days))}>
              {m.studio_books_heading()}
            </a>
          )}
        </div>
        <PageHeading>{title}</PageHeading>
        {activity && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 text-lg font-medium">
                {activity.kind === 'realm' ? activity.title : bookTitle(activity)}
              </p>
              {activity.kind === 'book' && (
                <a className={link} href={localizeHref('/studio?catalogueId=' + activity.id)}>
                  {m.rw_insights_organize()}
                </a>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={subtle}>{m.rw_insights_checked({ time: timestamp(activity.observedAt) })}</p>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => onRead(scope)}>
                <RefreshCwIcon aria-hidden />
                {m.managed_refresh()}
              </Button>
            </div>
          </>
        )}
      </header>
      {result === null && (
        <div role="status" className="space-y-4">
          <span className="sr-only">{m.route_loading_page()}</span>
          <div className="h-8 w-2/3 rounded-md bg-muted motion-safe:animate-pulse" />
          <div className="h-32 rounded-md bg-muted motion-safe:animate-pulse" />
        </div>
      )}
      {result?.kind === 'denied' && (
        <p role="alert">{realm ? m.moderation_queue_read_denied() : m.studio_book_history_denied()}</p>
      )}
      {result?.kind === 'unavailable' && (
        <div className="space-y-3" role="alert">
          <p>{m.rw_insights_unavailable()}</p>
          <Button type="button" variant="outline" disabled={busy} onClick={() => onRead(scope)}>
            {m.moderation_queue_retry()}
          </Button>
        </div>
      )}
      {result?.kind === 'stale' && (
        <div className="space-y-3" role="alert">
          <p>{scope.kind === 'inventory' ? m.studio_inventory_stale() : m.studio_book_history_stale()}</p>
          {!later && (
            <Button type="button" disabled={busy} variant="outline" onClick={() => onRead(scope)}>
              {m.moderation_queue_retry()}
            </Button>
          )}
        </div>
      )}
      {activity?.kind === 'realm' && <Queue activity={activity} />}
      {activity && <Comparison activity={activity} days={days} onDays={onDays} />}
      {result?.kind === 'inventory' && <Books page={result} days={days} later={later} />}
      {result?.kind === 'version' && <Outline page={result} />}
      {(next || later) && result?.kind !== 'denied' && (
        <div className="flex flex-wrap gap-2">
          {later && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (scope.kind === 'inventory') onRead({ ...scope, page: null });
                if (scope.kind === 'version') onRead({ ...scope, cursor: null });
              }}
            >
              {m.moderation_signals_first()}
            </Button>
          )}
          {next && result?.kind === 'inventory' && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onRead({ kind: 'inventory', page: { cursor: next, expected: result.binding } })}
            >
              {m.studio_books_more()}
            </Button>
          )}
          {next && scope.kind === 'version' && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => onRead({ ...scope, cursor: next })}>
              {m.studio_book_history_outline_next()}
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
