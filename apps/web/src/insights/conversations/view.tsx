import { pageActionClass, PageNavigation, PagePosition } from '@rezics/ui/page-navigation';
import { SortMenu } from '@rezics/ui/sort-selector';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link, useRouter } from '@tanstack/react-router';
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useLayoutEffect, type MouseEvent } from 'react';
import { productName } from '../../shell/product-navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { PageHeading } from '../../shell/page-heading';
import { WorkspaceSectionButton } from '../../shell/workspace-section';
import { InsightsRail } from '../navigation';
import { useInsightReadFocus } from '../read-focus';
import type { ConversationKind, Observation, Result } from './contract';
import { conversationFrontier, type PageChoice } from './frontier';
import { ConversationRows } from './rows';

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

function KindLinks({ page, current }: { page: Observation; current: () => boolean }) {
  const { kind, order } = page.selection;
  const router = useRouter();
  return (
    <ListToolbar
      label={m.rwcreatorreply_kind()}
      className="border-b"
      scope={
        <nav aria-label={m.rwcreatorreply_kind()} className="flex flex-wrap items-center gap-x-1 gap-y-2">
          {(['discussion', 'review'] as const).map((value) => {
            const label = value === 'discussion' ? m.rwcreatorreply_discussions() : m.rwcreatorreply_reviews();
            return kind === value ? (
              <span
                key={value}
                aria-current="page"
                className="ui-control inline-flex items-center border-b-2 border-foreground px-2 text-sm font-semibold"
              >
                {label}
              </span>
            ) : (
              <Link
                key={value}
                to={path}
                search={{ kind: value, order }}
                preload={false}
                className={quiet + ' text-muted-foreground'}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      }
      sort={
        <SortMenu
          label={m.collection_discovery_order_label()}
          value={order}
          closeOnNavigation
          onValueChange={(next) => {
            if (current()) void router.navigate({ to: path, search: { kind, order: next } });
          }}
          options={[
            { value: 'newest', label: m.rwcreatorreply_created_new() },
            { value: 'oldest', label: m.rwcreatorreply_created_old() },
          ]}
        />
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

  function guard(event: MouseEvent<HTMLAnchorElement>) {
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
      aria-busy={busy}
      className="mx-auto grid w-full min-w-0 max-w-3xl gap-5 py-3 text-foreground wrap-anywhere"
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
        {page && <KindLinks page={page} current={current} />}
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
          retained={frontier?.choice}
          pages={(choice) => <PageLinks page={page} current={current} frontier={frontier} choice={choice} />}
        />
      )}
      {page && (
        <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span role="status">
            <time dateTime={page.observedAt}>{m.rw_insights_checked({ time: checked + ' UTC' })}</time>
          </span>
          <Button
            type="button"
            variant="ghost"
            className={control}
            disabled={busy}
            focusableWhenDisabled
            onClick={read}
          >
            <RefreshCw aria-hidden className="size-4" />
            {m.managed_refresh()}
          </Button>
        </div>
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
