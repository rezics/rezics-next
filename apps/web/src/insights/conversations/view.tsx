import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { pageActionClass, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { Menu } from '@rezics/ui/menu';
import { FilterButton } from '@rezics/ui/filter-panel';
import { SortMenu } from '@rezics/ui/sort-selector';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link, useRouter } from '@tanstack/react-router';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { productName } from '../../shell/product-navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { WorkspaceSectionButton } from '../../shell/workspace-section';
import { InsightsRail } from '../navigation';
import { useInsightReadFocus } from '../read-focus';
import type { ConversationKind, Observation, Result } from './contract';
import { conversationFrontier, type PageChoice } from './frontier';
import { ConversationRows, type ConversationFilters } from './rows';
import { PullToRefresh } from '../../features/feed/pull-to-refresh';

type Props = {
  owner: string;
  pagingScope?: string;
  kind: ConversationKind;
  order: Observation['selection']['order'];
  result: Result | null;
  busy: boolean;
  current: () => boolean;
  replaced?: boolean;
  onRead?: () => void;
};

const path = '/insights/conversations';
const control = 'ui-control min-w-0 px-3 text-start';
const outline = buttonVariants({ variant: 'outline', className: control });
const quiet = buttonVariants({ variant: 'ghost', className: control });

function KindLinks({
  page,
  current,
  filters,
  refresh,
}: {
  page: Observation;
  current: () => boolean;
  filters?: ConversationFilters | undefined;
  refresh?: (() => void) | undefined;
}) {
  const { kind, order } = page.selection;
  const view = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  return (
    <ListToolbar
      label={m.rwcreatorreply_kind()}
      className="flex-nowrap border-b"
      scopeClassName="min-w-0 flex-1"
      scope={
        <nav
          aria-label={m.rwcreatorreply_kind()}
          className="flex min-w-0 items-center gap-4 overflow-x-auto [scrollbar-width:none]"
        >
          {(['discussion', 'review'] as const).map((value) => {
            const label = value === 'discussion' ? m.rwcreatorreply_discussions() : m.rwcreatorreply_reviews();
            return kind === value ? (
              <button
                key={value}
                type="button"
                aria-current="page"
                aria-disabled={!refresh}
                aria-description={refresh ? m.feeds_reading_refresh() : undefined}
                className="inline-flex h-11 shrink-0 items-center border-b-2 border-foreground text-sm font-semibold focus-visible:ring-2 focus-visible:ring-inset"
                onClick={refresh}
              >
                {label}
              </button>
            ) : (
              <Link
                key={value}
                to={path}
                search={{ kind: value, order }}
                preload={false}
                className="inline-flex h-11 shrink-0 items-center text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset"
              >
                {label}
              </Link>
            );
          })}
        </nav>
      }
      sort={
        <SortMenu
          label={m.creator_review_creation_observation()}
          value={order}
          closeOnNavigation
          onValueChange={(next) => {
            if (current()) void router.navigate({ to: path, search: { kind, order: next } });
          }}
          options={[
            { value: 'newest', label: m.collection_discovery_order_recent() },
            { value: 'oldest', label: m.board_sort_oldest() },
          ]}
        />
      }
      filters={
        filters && (
          <Menu
            title={m.search_filters()}
            popoverAlign="end"
            trigger={
              <FilterButton
                label={m.search_filters()}
                count={filters.count ? filters.count.toLocaleString(getLocale()) : undefined}
              />
            }
            content={(close) => (
              <div className="min-w-0 wrap-anywhere">
                {filters.fields}
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                  {filters.count > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="ui-control me-auto"
                      onClick={() => {
                        view.current?.focus();
                        filters.clear();
                      }}
                    >
                      {m.refinement_clear()}
                    </Button>
                  )}
                  <Button ref={view} type="button" className="ui-control" onClick={close}>
                    {m.feeds_view_results()}
                  </Button>
                </div>
              </div>
            )}
          />
        )
      }
    />
  );
}

function PageLinks({
  page,
  current,
  frontier,
  choice,
}: {
  page: Observation;
  current: () => boolean;
  frontier: ReturnType<typeof conversationFrontier> | undefined;
  choice: PageChoice | undefined;
}) {
  const router = useRouter();
  const { kind, cursor, order } = page.selection;
  if (!cursor && !page.next) return null;
  const entry = router.state.location.state.__TSR_key;
  const previous = frontier?.previous;

  function guard(event: MouseEvent<HTMLElement>) {
    if (!current() || entry !== router.history.location.state.__TSR_key) event.preventDefault();
  }

  function move(event: MouseEvent<HTMLAnchorElement>, direction: 'previous' | 'next') {
    guard(event);
    const link = event.currentTarget;
    const href = link.getAttribute('href');
    if (
      !href ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey ||
      (link.target && link.target !== '_self') ||
      link.hasAttribute('download')
    )
      return;
    const stop = frontier?.track(direction, href, choice, event.detail === 0 ? link.ownerDocument : undefined);
    if (!stop) return;
    event.preventDefault();
    void router.navigate({ href }).finally(stop);
  }

  if (frontier && frontier.trail.page !== null) {
    return (
      <div className="border-t" onClickCapture={guard} onAuxClick={guard} onContextMenu={guard}>
        <VisitedPageNavigation
          section={m.rwcreatorreply_pages()}
          trail={frontier.trail}
          current={cursor ?? undefined}
          offered={page.next}
          href={(target) =>
            router.buildLocation({
              to: path,
              search: target === undefined ? { kind, order } : { kind, order, cursor: target },
            }).publicHref
          }
          onMove={({ href, trigger, keyboard }, target, direction) => {
            if (!current() || entry !== router.history.location.state.__TSR_key) return;
            const stop = frontier.track(direction, href, choice, keyboard ? trigger.ownerDocument : undefined, target);
            if (stop) void router.navigate({ href }).finally(stop);
          }}
        />
      </div>
    );
  }

  return (
    <PageNavigation className="border-t" aria-label={m.rwcreatorreply_pages()}>
      {cursor && previous !== null && (
        <Link to={path} search={{ kind, order }} preload={false} className={pageActionClass} onClick={guard}>
          {m.board_directory_restart()}
        </Link>
      )}
      {previous !== undefined && (
        <Link
          to={path}
          search={previous === null ? { kind, order } : { kind, order, cursor: previous }}
          preload={false}
          className={pageActionClass}
          rel="prev"
          onClick={(event) => move(event, 'previous')}
          onAuxClick={guard}
          onContextMenu={guard}
        >
          <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
          {m.rwauthorfrontier_previous()}
        </Link>
      )}
      <PagePosition aria-current={cursor && previous !== null ? undefined : 'page'}>
        {cursor && previous !== null
          ? m.subject_connections_current_page()
          : m.library_window_number({ page: cursor ? 2 : 1 })}
      </PagePosition>
      {page.next && (
        <Link
          to={path}
          search={{ kind, order, cursor: page.next }}
          preload={false}
          className={pageActionClass}
          rel="next"
          onClick={(event) => move(event, 'next')}
          onAuxClick={guard}
          onContextMenu={guard}
        >
          {m.threads_next_page()}
          <ChevronRight aria-hidden className="size-4 rtl:rotate-180" />
        </Link>
      )}
    </PageNavigation>
  );
}

function conversationHref(page: Observation) {
  const { kind, cursor, order } = page.selection;
  const search = new URLSearchParams({ kind, order });
  if (cursor) search.set('cursor', cursor);
  return path + '?' + search;
}

export function ConversationView({ result, kind, order, owner, pagingScope, current, busy, replaced, onRead }: Props) {
  const page = result?.kind === 'ready' ? result : undefined;
  const router = useRouter();
  const entry = router.state.location.state.__TSR_key;
  const frontier =
    page && pagingScope && entry && entry === router.history.location.state.__TSR_key
      ? conversationFrontier(router.history, pagingScope, page.selection.cursor, page.next)
      : undefined;
  const root = useRef<HTMLElement>(null);
  const refresh =
    !busy && onRead
      ? () => {
          if (current()) onRead();
        }
      : undefined;
  const { titleRef, remember } = useInsightReadFocus(busy, result);
  useLayoutEffect(() => {
    const article = titleRef.current?.closest('article');
    if (!article || !current() || !frontier?.takeFocus()) return;
    const document = article.ownerDocument;
    if (document.activeElement !== document.body && document.activeElement !== document.getElementById('main-content'))
      return;
    const target = article.querySelector<HTMLElement>('a[data-content-item-link],[data-writing-empty]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  });
  function read(event: MouseEvent<HTMLButtonElement>) {
    if (busy || !onRead || !current()) return;
    remember(event.currentTarget);
    onRead();
  }
  const checked =
    page &&
    new Intl.DateTimeFormat(getLocale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(new Date(page.observedAt));
  return (
    <article
      ref={root}
      aria-busy={busy}
      className="mx-auto grid w-full min-w-0 max-w-3xl gap-2 text-foreground wrap-anywhere"
    >
      {page && <InsightsRail activity="/insights/studio" conversations={conversationHref(page)} />}
      <header className="grid min-w-0 gap-2">
        <div className="flex items-center justify-between gap-2">
          <Link to="/studio" preload={false} className={quiet + ' -ms-3 justify-self-start'}>
            <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
            {productName('studio', getLocale())}
          </Link>

          {page && (
            <WorkspaceSectionButton
              compact
              label={productName('studio', getLocale())}
              current={m.rwcreatorreply_title()}
            />
          )}
        </div>
        <PageHeading ref={titleRef} tabIndex={-1}>
          {m.rwcreatorreply_title()}
        </PageHeading>
        {page && onRead && <PullToRefresh root={root} busy={busy} repeatableTab onRefresh={() => refresh?.()} />}
      </header>
      {!result && (
        <div role="status" className="space-y-3">
          <span className="sr-only">{m.route_loading_page()}</span>
          <div className="h-6 w-2/3 rounded-md bg-muted motion-safe:animate-pulse" />
          <div className="h-32 rounded-md bg-muted motion-safe:animate-pulse" />
        </div>
      )}
      {page && (
        <ConversationRows
          owner={owner}
          page={page}
          current={current}
          toolbar={(filters) => <KindLinks page={page} current={current} filters={filters} refresh={refresh} />}
          retained={frontier?.choice}
          pages={(choice) => <PageLinks page={page} current={current} frontier={frontier} choice={choice} />}
        />
      )}
      {page && (
        <p role="status" className="text-sm text-muted-foreground">
          <time dateTime={page.observedAt}>{m.rw_insights_checked({ time: checked + ' UTC' })}</time>
        </p>
      )}
      {result && result.kind !== 'ready' && (
        <div className="grid justify-items-start gap-3" role="alert">
          <p>
            {result.kind === 'closed'
              ? m.platform_closed_message()
              : result.kind === 'denied'
                ? replaced
                  ? m.rwcreatorreply_changed()
                  : m.rwcreatorreply_denied()
                : result.kind === 'expired'
                  ? m.realm_shelf_stale()
                  : m.rw_insights_unavailable()}
          </p>
          {(replaced || result.kind === 'expired') && (
            <Link to={path} search={{ kind, order }} reloadDocument={!!replaced} preload={false} className={outline}>
              {m.board_directory_restart()}
            </Link>
          )}
          {result.kind === 'unavailable' && (
            <Button type="button" variant="outline" className={control} disabled={busy} onClick={read}>
              {m.status_retry()}
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
