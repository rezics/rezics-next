import { ContentItem } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ChevronRightIcon, RefreshCwIcon } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import type { Days, RealmActivity } from './activity';
import { Comparison } from './comparison';
import type { Inventory, Result, Scope, Version } from './contract';
import { count, dayLabel, timestamp } from './format';
import { bookInsightsHref, caseHref, queueHref } from './links';
import { WorkspaceNavigation, type RecordVisit } from './navigation';

const control = 'h-auto min-h-10 max-w-full whitespace-normal text-start pointer-coarse:min-h-11';
const link = buttonVariants({ variant: 'outline', className: control });
const subtle = 'text-sm text-muted-foreground';
const heading = 'text-lg font-semibold';
const bookTitle = (item: { id: string; title: string | null }) =>
  item.title?.trim() || m.studio_books_open({ id: item.id });

function Queue({ activity }: { activity: RealmActivity }) {
  const { id, pending } = activity;
  const oldest = pending.oldest;
  const elapsed = oldest
    ? Math.floor((Date.parse(activity.observedAt) - Date.parse(oldest.createdAt)) / 86_400_000)
    : 0;
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y py-4">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className={heading}>{m.rw_insights_open()}</h2>
          <strong className="text-2xl tabular-nums">{count({ value: pending.count, partial: pending.more })}</strong>
        </div>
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
      <div className="flex flex-wrap gap-2">
        <a className={buttonVariants({ className: control })} href={localizeHref(queueHref(id, false))}>
          {m.rw_insights_queue()}
        </a>
        <a className={link} href={localizeHref(queueHref(id, true))}>
          {m.moderation_workbench_queue_resolved()}
        </a>
      </div>
    </section>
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
        <ul className="px-1">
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
  const titleRef = useRef<HTMLHeadingElement>(null);
  const readControl = useRef<HTMLElement | null>(null);
  function read(control: HTMLElement, selection: Scope = scope) {
    if (busy) return;
    readControl.current = control === control.ownerDocument.activeElement ? control : null;
    onRead(selection);
  }

  // A denial or a successful retry can remove its own trigger. Keep any newer focus choice.
  useLayoutEffect(() => {
    if (busy) return;
    const control = readControl.current;
    readControl.current = null;
    if (control && !control.isConnected && control.ownerDocument.activeElement === control.ownerDocument.body)
      titleRef.current?.focus();
  }, [busy, result]);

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
            <WorkspaceSectionButton compact label={realm ? m.rw_realm_manage() : m.studio_title()} current={title} />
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
      {result?.kind === 'unavailable' && (
        <div className="space-y-3" role="alert">
          <p>{m.rw_insights_unavailable()}</p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            focusableWhenDisabled
            onClick={(event) => read(event.currentTarget)}
          >
            {m.moderation_queue_retry()}
          </Button>
        </div>
      )}
      {result?.kind === 'stale' && (
        <div className="space-y-3" role="alert">
          <p>{scope.kind === 'inventory' ? m.studio_inventory_stale() : m.studio_book_history_stale()}</p>
          {!later && (
            <Button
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
      {activity?.kind === 'realm' && <Queue activity={activity} />}
      {activity && <Comparison activity={activity} days={days} onDays={onDays} visit={visit} />}
      {result?.kind === 'inventory' && <Books page={result} days={days} later={later} />}
      {result?.kind === 'version' && <Outline page={result} />}
      {(next || later) && result?.kind !== 'denied' && (
        <div className="flex flex-wrap gap-2">
          {later && (
            <Button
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
