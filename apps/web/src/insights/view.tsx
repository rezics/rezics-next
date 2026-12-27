import { ContentItem } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ChevronRightIcon, RefreshCwIcon } from 'lucide-react';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { productName } from '../shell/product-navigation';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import type { BookSummary, Days, RealmActivity } from './activity';
import { Comparison } from './comparison';
import type { Inventory, Result, Scope, Version } from './contract';
import { count, dayLabel, timestamp } from './format';
import { bookInsightsHref, caseHref, queueHref } from './links';
import { WorkspaceNavigation, type RecordVisit } from './navigation';
import { useInsightReadFocus } from './read-focus';

const control = 'ui-control text-start';
const link = buttonVariants({ variant: 'outline', className: control });
const subtle = 'text-sm text-muted-foreground';
const heading = 'text-lg font-semibold';
function bookTitle(book: BookSummary, dated = false) {
  const title = book.title?.trim();
  if (title && !dated) return title;
  return [title || m.rw_insights_untitled(), timestamp(book.createdAt)].join(' · ');
}

function Queue({ activity }: { activity: RealmActivity }) {
  const { id, pending } = activity;
  const oldest = pending.oldest;
  const elapsed = oldest
    ? Math.floor((Date.parse(activity.observedAt) - Date.parse(oldest.createdAt)) / 86_400_000)
    : 0;
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y py-2">
      <div className="min-w-0 space-y-1">
        <h2 className={heading}>
          <a
            className="inline-flex min-h-11 items-center gap-2 hover:underline"
            href={localizeHref(queueHref(id, false))}
          >
            {m.rw_insights_open()}
            <strong className="text-2xl tabular-nums">{count({ value: pending.count, partial: pending.more })}</strong>
            <ChevronRightIcon aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          </a>
        </h2>
        {oldest && (
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            <a
              className="inline-flex min-h-10 items-center font-medium text-primary underline underline-offset-4"
              href={localizeHref(caseHref(id, oldest.id, false, true))}
            >
              {m.rw_insights_oldest()}
            </a>
            {elapsed > 0 && <span className="font-medium">{dayLabel(elapsed)}</span>}
            <time className="text-muted-foreground" dateTime={oldest.createdAt}>
              {timestamp(oldest.createdAt)}
            </time>
          </p>
        )}
        {pending.more && <p className={subtle}>{m.rw_insights_sparse()}</p>}
      </div>
      <a className={link} href={localizeHref(queueHref(id, true))}>
        {m.moderation_workbench_queue_resolved()}
      </a>
    </section>
  );
}

function Books({ page, days, later }: { page: Inventory; days: Days; later: boolean }) {
  const coverage = page.binding.scope.crossHome;
  const titles = identityPeers(
    page.books,
    (book) => book.id,
    (book) => [book.title],
  );
  const books = page.books.map((book) => ({ id: book.id, title: bookTitle(book, titles.has(book.id)) }));
  const peers = identityPeers(
    books,
    (book) => book.id,
    (book) => [book.title],
  );
  return (
    <section className="space-y-3">
      <h2 className={heading}>{m.rw_insights_choose()}</h2>
      {coverage !== 'complete' && (
        <p className={subtle}>{coverage === 'partial' ? m.studio_books_partial() : m.studio_books_same_home()}</p>
      )}
      {books.length ? (
        <ul className="px-1">
          {books.map((book) => (
            <ContentItem
              key={book.id}
              title={
                peers.has(book.id) ? book.title + ' · ' + shortenIdentifier(book.id, peers.get(book.id)) : book.title
              }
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

function Outline({ page, later }: { page: Version; later: boolean }) {
  return (
    <section className="space-y-3">
      <h2 className={heading}>{bookTitle(page)}</h2>
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {m.rw_insights_version()}
        <ResourceIdentifier label={m.rw_insights_version()} value={page.revisionId} />
      </p>
      {page.withdrawn ? (
        <p>{m.studio_book_history_release_empty()}</p>
      ) : (
        <>
          {(later || page.next) && <p className={subtle}>{m.studio_book_history_outline_help()}</p>}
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

type Props = {
  visit?: RecordVisit;
  days: Days;
  onDays: (days: Days) => void;
  scope: Scope;
  result: Result | null;
  busy: boolean;
  onRead: (scope: Scope) => void;
};

export function InsightsView({ scope, result, busy, days, onDays, onRead, visit }: Props) {
  const { titleRef, remember } = useInsightReadFocus(busy, result);
  function read(control: HTMLElement, selection: Scope = scope) {
    if (busy) return;
    remember(control);
    onRead(selection);
  }

  const realm = scope.kind === 'realm';
  const title = realm
    ? m.rw_insights_realm()
    : scope.kind === 'version'
      ? m.studio_book_history_inspect()
      : m.rw_insights_book();
  const activity = result?.kind === 'realm' || result?.kind === 'book' ? result : null;
  const next = result?.kind === 'inventory' || result?.kind === 'version' ? result.next : null;
  const later =
    (scope.kind === 'inventory' && scope.page !== null) || (scope.kind === 'version' && scope.cursor !== null);
  const ready = result !== null && !['denied', 'unavailable', 'stale'].includes(result.kind);
  return (
    <article
      ref={visit?.root}
      aria-busy={busy}
      className="mx-auto w-full min-w-0 max-w-3xl space-y-6 py-4 text-foreground wrap-anywhere"
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <WorkspaceNavigation scope={scope} days={days} ready={ready} visit={visit} />
          {activity && (
            <Button
              type="button"
              variant="ghost"
              className={control}
              disabled={busy}
              focusableWhenDisabled
              onClick={(event) => read(event.currentTarget)}
            >
              <RefreshCwIcon aria-hidden />
              {m.managed_refresh()}
            </Button>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <PageHeading ref={titleRef} tabIndex={-1} className="text-2xl sm:text-4xl">
            {title}
          </PageHeading>
          {ready && (
            <WorkspaceSectionButton
              compact
              label={realm ? m.rw_realm_manage() : productName('studio', getLocale())}
              current={title}
            />
          )}
        </div>
        {activity && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <p className="min-w-0 text-lg font-medium">
              {activity.kind === 'realm' ? activity.title : bookTitle(activity)}
            </p>
            {activity.kind === 'book' && (
              <a className={link} href={localizeHref('/studio?catalogueId=' + activity.id)}>
                {m.rw_insights_organize()}
              </a>
            )}
          </div>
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
      {(result?.kind === 'unavailable' || result?.kind === 'stale') && (
        <div className="space-y-3" role="alert">
          <p>
            {result.kind === 'unavailable'
              ? m.rw_insights_unavailable()
              : scope.kind === 'inventory'
                ? m.studio_inventory_stale()
                : m.studio_book_history_stale()}
          </p>
          {(result.kind === 'unavailable' || !later) && (
            <Button
              className="ui-control"
              type="button"
              disabled={busy}
              focusableWhenDisabled
              variant="outline"
              onClick={(event) => read(event.currentTarget)}
            >
              {m.moderation_queue_retry()}
            </Button>
          )}
        </div>
      )}
      {activity && <Comparison activity={activity} days={days} onDays={onDays} visit={visit} />}
      {activity?.kind === 'realm' && <Queue activity={activity} />}
      {result?.kind === 'inventory' && <Books page={result} days={days} later={later} />}
      {result?.kind === 'version' && <Outline page={result} later={later} />}
      {(next || later) && result?.kind !== 'denied' && (
        <div className="flex flex-wrap gap-2">
          {later && (
            <Button
              className="ui-control"
              type="button"
              variant="ghost"
              disabled={busy}
              focusableWhenDisabled
              onClick={(event) => {
                if (scope.kind === 'inventory') read(event.currentTarget, { ...scope, page: null });
                if (scope.kind === 'version') read(event.currentTarget, { ...scope, cursor: null });
              }}
            >
              {m.moderation_signals_first()}
            </Button>
          )}
          {next && result?.kind === 'inventory' && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={busy}
              focusableWhenDisabled
              onClick={(event) =>
                read(event.currentTarget, { kind: 'inventory', page: { cursor: next, expected: result.binding } })
              }
            >
              {m.studio_books_more()}
            </Button>
          )}
          {next && scope.kind === 'version' && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={busy}
              focusableWhenDisabled
              onClick={(event) => read(event.currentTarget, { ...scope, cursor: next })}
            >
              {m.studio_book_history_outline_next()}
            </Button>
          )}
        </div>
      )}
    </article>
  );
}
