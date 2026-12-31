import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { FeedCard } from '@rezics/ui/feed-card';
import { PageLink, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeftIcon, ChevronRightIcon, RefreshCwIcon } from 'lucide-react';
import { useId, type MouseEvent } from 'react';
import { useDiscoveryNavigation } from '../../community/realm-community/discovery-navigation';
import { realmAuthorHref } from '../../search/realm-author';
import { realmDiscussionsHref } from '../../community/realm-community/discussion-address';
import { managementOrigin } from '../../community/realm-management/address';
import { FeedRows } from '../../features/feed/feed-results';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { ShellContextNavigation } from '../../shell/contextual-navigation';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { PageHeading } from '../../shell/page-heading';
import { WorkspaceSectionButton } from '../../shell/workspace-section';
import { QuestionStatus } from '../../threads/question-status';
import { threadLocation } from '../../threads/thread-href';
import { count, dates } from '../format';
import { DurationSelector, PeriodLabel } from '../period';
import { participationHref, type Filters } from './address';
import { compareDiscussions, type Observation, type Result } from './contract';
import type { PeriodPages } from './period-pages';
import { usePeriodQuestions } from './period-questions';

const subtle = 'text-sm text-muted-foreground';
const control = 'ui-control text-start';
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

function FollowUp({ page }: { page: Observation }) {
  const { locale, realmId } = page.selection;
  const heading = useId();
  return (
    <nav aria-labelledby={heading} className="mt-5 space-y-1 border-t pt-2">
      <h2 id={heading} className="text-lg font-semibold">
        <a
          className="inline-flex min-h-11 items-center gap-1 hover:underline"
          href={realmDiscussionsHref(locale, realmId, 'active')}
          data-history-return-key="active"
        >
          {m.rw_activity_active()} <ChevronRightIcon aria-hidden className="size-4 rtl:rotate-180" />
        </a>
      </h2>
      <p className={subtle}>
        {m.rw_activity_active_scope()} {page.questions !== undefined && m.rw_activity_active_status()}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{m.board_question_heading()}</span>
        {(['no-replies', 'unaccepted'] as const).map((replyStatus) => (
          <a
            key={replyStatus}
            data-history-return-key={replyStatus}
            className={outline}
            href={realmDiscussionsHref(locale, realmId, 'active', undefined, { replyStatus, questionsOnly: 'yes' })}
          >
            {replyStatus === 'no-replies'
              ? m.board_question_no_public_replies()
              : page.questions === undefined
                ? m.board_visible_replies()
                : m.board_question_unaccepted()}
          </a>
        ))}
      </div>
    </nav>
  );
}

type Controls = {
  filters: Filters;
  onFilter: (filters: Filters) => void;
  replacing?: boolean;
  paging?: PeriodPages | undefined;
  current: () => boolean;
};

function plainClick(event: MouseEvent) {
  return (
    !event.defaultPrevented && !event.button && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
  );
}

function DiscussionList({
  owner,
  page,
  filters,
  onFilter,
  busy,
  replacing,
  paging,
  current,
  turn,
}: Controls & {
  owner: string;
  page: Observation;
  busy: boolean;
  turn: ReturnType<typeof useDiscoveryNavigation>['turn'];
}) {
  const listId = useId();
  const { days, window } = filters;
  const { realmId, locale, cursor } = page.selection;
  const comparison = compareDiscussions(page, days);
  const selected = comparison[window];
  const {
    control: discussionFilter,
    rowsId,
    rows,
    statusFor,
    replyFor,
    remember,
  } = usePeriodQuestions(owner, page, selected, busy, current);
  const scale = selected.count.partial ? 0 : Math.max(comparison.current.count.value, comparison.previous.count.value);
  const paged = !!cursor || !!page.next;

  function change(event: MouseEvent, next: Filters) {
    if (busy || !plainClick(event) || !current()) return;
    if (next.days !== days || next.window !== window) {
      paging?.track('period', next);
      onFilter(next);
    }
  }

  function move(event: MouseEvent, direction: 'first' | 'next' | 'previous') {
    if (!plainClick(event)) return;
    if (replacing || !current()) return event.preventDefault();
    if (direction !== 'first') paging?.track(direction, filters);
  }

  return (
    <section aria-label={m.rw_activity_new()} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg font-semibold">{m.rw_activity_new()}</h2>
        <DurationSelector
          days={days}
          controls={listId}
          busy={busy}
          onDays={(value, event) => change(event, { ...filters, days: value })}
        />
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
              <PeriodLabel period={value} selected={window === value} />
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
              <span className="text-sm font-normal break-keep wrap-anywhere tabular-nums">
                {dates(summary.period, locale)}
              </span>
            </Button>
          );
        })}
      </div>
      <div className="space-y-1 py-3 text-sm text-muted-foreground" role="status">
        {paged && <p className="font-medium text-foreground">{m.rw_activity_partial()}</p>}
        {page.missingDates && <p className="font-medium text-foreground">{m.rw_activity_undated()}</p>}
        {!selected.count.partial && <p>{m.rw_insights_covered()}</p>}
      </div>
      <div id={listId} className="min-w-0">
        {discussionFilter}
        {rows.length ? (
          <FeedRows
            id={rowsId}
            aria-label={dates(selected.period, locale)}
            aria-disabled={replacing || undefined}
            className="aria-disabled:opacity-60 aria-disabled:[&_a]:cursor-wait"
            onClick={(event) => {
              if (!plainClick(event)) return;
              if (replacing) return event.preventDefault();
              const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
              if (link?.dataset.contentItemLink) remember(link.dataset.contentItemLink);
            }}
          >
            {rows.map((row) => {
              const status = statusFor(row.id);
              const reply = replyFor(row.id);
              return (
                <FeedCard
                  key={row.id}
                  primaryLinkDataSlot={row.id}
                  headingLevel={3}
                  title={row.title?.trim() || m.threads_untitled()}
                  href={threadLocation(locale, row)}
                  metadata={
                    <>
                      <time dateTime={row.publishedAt}>{time(row.publishedAt)}</time>
                      {row.pinned && <Badge variant="secondary">{m.board_pin_badge()}</Badge>}
                      {status && <QuestionStatus status={status} />}
                      {reply && (
                        <span className="text-xs font-medium">
                          {reply === 'none'
                            ? m.rwreplies_zero()
                            : reply === 'present'
                              ? m.rwreplies_with()
                              : m.rwreplies_unconfirmed()}
                        </span>
                      )}
                    </>
                  }
                />
              );
            })}
          </FeedRows>
        ) : (
          <p id={rowsId} role="status" className="py-5">
            {selected.rows.length
              ? m.rwreplies_empty()
              : selected.count.partial
                ? m.rw_activity_empty_page()
                : m.rw_insights_empty()}
          </p>
        )}
      </div>
      {paged && paging && paging.trail.page !== null ? (
        <div className="border-t">
          <VisitedPageNavigation
            section={m.rw_activity_title()}
            trail={paging.trail}
            current={cursor ?? undefined}
            offered={page.next}
            busy={!!replacing}
            href={(target) => localizeHref(participationHref(realmId, filters, target ?? null))}
            onMove={({ href, trigger }, target, direction) => {
              if (replacing || !current()) return;
              if (direction !== 'first') paging.track(direction, filters, target);
              if (!turn(href, 'activity', trigger)) return false;
            }}
          />
        </div>
      ) : paged ? (
        <PageNavigation className="border-t" aria-label={m.rw_activity_title()} aria-disabled={replacing || undefined}>
          {cursor && (
            <PageLink
              href={localizeHref(participationHref(realmId, filters, null))}
              data-history-return-key="first"
              data-discovery-focus="activity"
              onClick={(event) => move(event, 'first')}
            >
              {m.realms_first_page()}
            </PageLink>
          )}
          {paging?.previous && (
            <PageLink
              direction="previous"
              href={localizeHref(participationHref(realmId, filters, paging.previous))}
              data-history-return-key="previous"
              data-discovery-focus="activity"
              onClick={(event) => move(event, 'previous')}
            >
              {m.rwrealmperiod_previous()}
            </PageLink>
          )}
          <PagePosition aria-current={cursor ? undefined : 'page'}>
            {cursor ? m.subject_connections_current_page() : m.library_window_number({ page: 1 })}
          </PagePosition>
          {page.next && (
            <PageLink
              direction="next"
              href={localizeHref(participationHref(realmId, filters, page.next))}
              data-history-return-key="next"
              data-discovery-focus="activity"
              onClick={(event) => move(event, 'next')}
            >
              {m.threads_next_page()}
            </PageLink>
          )}
        </PageNavigation>
      ) : null}
    </section>
  );
}

type Props = Controls & {
  owner: string;
  realmId: string;
  result: Result | null;
  busy: boolean;
  onRead?: () => void;
};

export function ParticipationView({
  owner,
  realmId,
  result,
  busy,
  replacing = false,
  paging,
  current,
  filters,
  onRead,
  onFilter,
}: Props) {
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
      <article aria-busy={busy} className="space-y-3">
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
            <PageHeading
              className="text-2xl sm:text-4xl"
              tabIndex={-1}
              data-history-return-heading
              data-discovery-heading="activity"
            >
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
              owner={owner}
              page={page}
              busy={busy}
              replacing={replacing}
              paging={paging}
              turn={navigation.turn}
              current={current}
              filters={applied}
              onFilter={onFilter}
            />
            <FollowUp page={page} />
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
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={busy}
                  focusableWhenDisabled
                  onClick={onRead}
                >
                  {m.status_retry()}
                </Button>
              )}
              {result.kind === 'denied' && current() && (
                <a
                  className={outline}
                  href={realmAuthorHref(locale, { realm: realmId, scope: 'self' })}
                  onClick={navigation.guard}
                >
                  {m.my_realms_contributions()}
                </a>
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
