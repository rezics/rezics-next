import { ContentItem } from '@rezics/ui/content-item';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeftIcon, ChevronRightIcon, RefreshCwIcon } from 'lucide-react';
import { useId, type MouseEvent } from 'react';
import { useDiscoveryNavigation } from '../../community/realm-community/discovery-navigation';
import { realmDiscussionsHref } from '../../community/realm-community/discussion-address';
import { managementOrigin } from '../../community/realm-management/address';
import { FeedRows } from '../../features/feed/feed-results';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { ShellContextNavigation } from '../../shell/contextual-navigation';
import { shellNavigationLinkClass } from '../../shell/navigation-view';
import { PageHeading } from '../../shell/page-heading';
import { WorkspaceSectionButton } from '../../shell/workspace-section';
import { threadLocation } from '../../threads/thread-href';
import type { Count, Period } from '../activity';
import { participationHref, type Filters } from './address';
import { compareDiscussions, type Observation, type Result } from './contract';

const subtle = 'text-sm text-muted-foreground';
const control = 'h-auto min-h-10 max-w-full whitespace-normal text-start pointer-coarse:min-h-11';
const outline = buttonVariants({ variant: 'outline', className: control });
const back = buttonVariants({ variant: 'ghost', className: control });

function time(at: string) {
  const label = new Intl.DateTimeFormat(getLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(at));
  return label + ' UTC';
}

function range({ from, until }: Period) {
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).formatRange(from, until - 1);
}

function count({ value, partial }: Count) {
  const number = value.toLocaleString(getLocale());
  return partial ? (value ? m.rw_insights_at_least({ count: number }) : m.rw_insights_unknown()) : number;
}

type Controls = { filters: Filters; onFilter: (filters: Filters) => void };

function DiscussionList({ page, filters, onFilter, busy }: Controls & { page: Observation; busy: boolean }) {
  const listId = useId();
  const { days, window } = filters;
  const { realmId, locale, cursor } = page.selection;
  const comparison = compareDiscussions(page, days);
  const selected = comparison[window];
  const scale = selected.count.partial ? 0 : Math.max(comparison.current.count.value, comparison.previous.count.value);
  const paged = !!cursor || !!page.next;
  const dayLabel = new Intl.NumberFormat(locale, { style: 'unit', unit: 'day', unitDisplay: 'long' });

  function change(event: MouseEvent, next: Filters) {
    if (
      busy ||
      event.defaultPrevented ||
      event.button ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    if (next.days !== days || next.window !== window) onFilter(next);
  }

  return (
    <section aria-label={m.rw_activity_new()} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold">{m.rw_activity_new()}</h2>
        <div className="flex flex-wrap gap-1" role="group" aria-label={m.rw_insights_periods()}>
          {(['7', '28'] as const).map((value) => (
            <Button
              key={value}
              type="button"
              className={control}
              aria-pressed={days === value}
              aria-controls={listId}
              disabled={busy}
              focusableWhenDisabled
              variant={days === value ? 'secondary' : 'ghost'}
              onClick={(event) => change(event, { ...filters, days: value })}
            >
              {dayLabel.format(Number(value))}
            </Button>
          ))}
        </div>
      </div>
      <p className={subtle}>{m.rw_activity_scope()}</p>
      <div
        className="mt-3 grid grid-cols-2 gap-2 border-b"
        role="group"
        aria-label={m.rw_activity_new()}
        aria-live="polite"
      >
        {(['current', 'previous'] as const).map((value) => {
          const summary = comparison[value];
          return (
            <Button
              key={value}
              type="button"
              variant="ghost"
              className="h-auto min-w-0 flex-col items-stretch justify-start gap-1 rounded-none border-0 border-b-2 border-transparent px-2 py-3 text-start whitespace-normal text-muted-foreground aria-pressed:border-primary aria-pressed:text-foreground sm:px-4"
              aria-pressed={window === value}
              aria-controls={listId}
              disabled={busy}
              focusableWhenDisabled
              onClick={(event) => change(event, { ...filters, window: value })}
            >
              <span>{value === 'current' ? m.rw_activity_recent() : m.rw_insights_previous()}</span>
              <strong className="text-2xl font-semibold tracking-tight wrap-anywhere text-foreground tabular-nums sm:text-3xl">
                {count(summary.count)}
              </strong>
              {scale > 0 && (
                <span aria-hidden="true" className="my-1 block h-1.5 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-foreground"
                    style={{ width: (100 * summary.count.value) / scale + '%' }}
                  />
                </span>
              )}
              <span className="text-xs leading-5 font-normal tabular-nums sm:text-sm">{range(summary.period)}</span>
            </Button>
          );
        })}
      </div>
      <div className="space-y-1 py-3 text-sm text-muted-foreground" role="status">
        {paged && <p>{m.rw_activity_partial()}</p>}
        {page.missingDates && <p>{m.rw_activity_undated()}</p>}
        {!selected.count.partial && <p>{m.rw_insights_covered()}</p>}
      </div>
      <div id={listId} className="min-w-0">
        {selected.rows.length ? (
          <FeedRows aria-label={range(selected.period)}>
            {selected.rows.map((row) => (
              <ContentItem
                key={row.id}
                primaryLinkDataSlot={row.id}
                headingLevel={3}
                title={row.title?.trim() || m.threads_untitled()}
                href={threadLocation(locale, row)}
                metadata={
                  <>
                    <time dateTime={row.publishedAt}>{time(row.publishedAt)}</time>
                    {row.pinned && <Badge variant="secondary">{m.board_pin_badge()}</Badge>}
                  </>
                }
                railPlacement="beside"
                trailing={<ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />}
              />
            ))}
          </FeedRows>
        ) : (
          <p role="status" className="py-5">
            {selected.count.partial ? m.rw_activity_empty_page() : m.rw_insights_empty()}
          </p>
        )}
      </div>
      {paged && (
        <nav
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-4"
          aria-label={m.rw_activity_title()}
        >
          {cursor && (
            <a
              className={back}
              href={localizeHref(participationHref(realmId, filters, null))}
              data-history-return-key="first"
              data-discovery-focus="activity"
            >
              {m.realms_first_page()}
            </a>
          )}
          {page.next && (
            <a
              className={outline}
              href={localizeHref(participationHref(realmId, filters, page.next))}
              data-history-return-key="next"
              data-discovery-focus="activity"
            >
              {m.threads_next_page()}
              <ChevronRightIcon aria-hidden />
            </a>
          )}
        </nav>
      )}
    </section>
  );
}

type Props = Controls & {
  owner: string;
  realmId: string;
  result: Result | null;
  busy: boolean;
  current: () => boolean;
  onRead?: () => void;
};

export function ParticipationView({ owner, realmId, result, busy, current, filters, onRead, onFilter }: Props) {
  const locale = getLocale();
  const page = result?.kind === 'ready' ? result : null;
  const origin = page && managementOrigin(filters.from, { id: realmId, address: page.address }, locale);
  const applied = { days: filters.days, window: filters.window, ...(origin ? { from: origin } : {}) };
  const manage = localizeHref(
    '/realms/' + realmId + '/manage' + (origin ? '?' + new URLSearchParams({ from: origin }) : ''),
  );
  const home = localizeHref('/realms/' + realmId);
  const navigation = useDiscoveryNavigation(owner, current, !busy);

  return (
    <div ref={navigation.root} className="mx-auto w-full min-w-0 max-w-3xl py-3 text-foreground wrap-anywhere">
      {page && (
        <ShellContextNavigation workspace label={m.rw_realm_manage()}>
          <a className={shellNavigationLinkClass} href={manage} onClick={navigation.guard}>
            {m.rw_realm_overview()}
          </a>
          <a
            aria-current="page"
            className={shellNavigationLinkClass}
            href={localizeHref(participationHref(realmId, applied, page.selection.cursor))}
            onClick={navigation.guard}
          >
            {m.rw_activity_title()}
          </a>
          <a
            className={shellNavigationLinkClass}
            href={realmDiscussionsHref(locale, realmId)}
            onClick={navigation.guard}
          >
            {m.rw_discover_all()}
          </a>
        </ShellContextNavigation>
      )}
      <article aria-busy={busy} className="space-y-5">
        <header className="space-y-2">
          {page && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b pb-2">
              <a href={manage} onClick={navigation.visit} data-history-return-key="manage" className={back}>
                <ArrowLeftIcon aria-hidden />
                {m.rw_realm_manage()}
              </a>
              <span className="min-w-0 font-medium">{page.title}</span>
            </div>
          )}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <PageHeading tabIndex={-1} data-history-return-heading data-discovery-heading="activity">
              {m.rw_activity_title()}
            </PageHeading>
            {page && <WorkspaceSectionButton compact label={m.rw_realm_manage()} current={m.rw_activity_title()} />}
          </div>
          {page && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className={subtle}>{m.rw_insights_checked({ time: time(page.observedAt) })}</p>
              <Button
                type="button"
                variant="ghost"
                className={control}
                disabled={busy}
                focusableWhenDisabled
                onClick={onRead}
              >
                <RefreshCwIcon aria-hidden />
                {m.managed_refresh()}
              </Button>
            </div>
          )}
        </header>
        {!result && (
          <div role="status" className="space-y-3">
            <span className="sr-only">{m.route_loading_page()}</span>
            <div className="h-6 w-2/3 rounded-md bg-muted motion-safe:animate-pulse" />
            <div className="h-28 rounded-md bg-muted motion-safe:animate-pulse" />
          </div>
        )}
        {page && (
          <div onClick={navigation.visit} onAuxClick={navigation.guard} onContextMenu={navigation.guard}>
            <DiscussionList
              page={page}
              busy={busy}
              filters={applied}
              onFilter={(next) => {
                if (current()) onFilter(next);
              }}
            />
          </div>
        )}
        {result && result.kind !== 'ready' && (
          <div className="space-y-3" role="alert">
            <p>
              {result.kind === 'closed'
                ? m.platform_closed_message()
                : result.kind === 'denied'
                  ? m.rw_activity_denied()
                  : result.kind === 'expired'
                    ? m.realm_shelf_stale()
                    : m.rw_insights_unavailable()}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {result.kind === 'expired' && (
                <a className={outline} href={localizeHref(participationHref(realmId, applied, null))}>
                  {m.board_directory_restart()}
                </a>
              )}
              {result.kind === 'unavailable' && (
                <Button type="button" variant="outline" disabled={busy} focusableWhenDisabled onClick={onRead}>
                  {m.status_retry()}
                </Button>
              )}
              {result.kind !== 'closed' && (
                <a className={back} href={home}>
                  {m.realm_claim_status_back()}
                </a>
              )}
            </div>
          </div>
        )}
      </article>
    </div>
  );
}
