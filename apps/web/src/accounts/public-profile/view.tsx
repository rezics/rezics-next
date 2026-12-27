import { useId, type MouseEvent, type Ref } from 'react';
import { ChevronRight } from 'lucide-react';
import { formatCount, type Count } from '../../features/count';
import type { ViewTab } from '../../features/pages/views';
import type { ViewTabLabels } from '../../features/pages/view-tabs';
import { realmsWindowHref } from './realm-windows/address';
import type { Movement } from './realm-windows/visit';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@rezics/ui/shadcn/empty';
import { ContentItem } from '@rezics/ui/content-item';
import { m } from '../../paraglide/messages.js';
import { accountHref } from '../../subject/subject-href';
import { isCanonicalPublicHandle } from './handle';
import type { PublicReadState, PublicRealms } from './read';

export function PublicAccountState({
  state,
  retry,
  requestedHandle,
  page = false,
}: {
  state: PublicReadState | 'invalid-cursor';
  page?: boolean;
  requestedHandle?: string;
  retry?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
}) {
  const headingId = useId();
  const showHandle = page && state === 'unavailable' && isCanonicalPublicHandle(requestedHandle);
  const text =
    state === 'denied'
      ? m.public_account_denied()
      : state === 'preparing'
        ? m.public_account_preparing()
        : state === 'invalid-cursor'
          ? m.public_account_cursor_expired()
          : m.public_account_unavailable();
  return (
    <Empty role={state === 'unavailable' ? 'alert' : 'status'} className="p-6 sm:p-10">
      <EmptyHeader>
        {page ? (
          <EmptyTitle>
            <h1 id={headingId} className="wrap-anywhere">
              {m.public_account_heading()}
              {showHandle && (
                <>
                  {' '}
                  · <bdi dir="ltr">@{requestedHandle}</bdi>
                </>
              )}
            </h1>
          </EmptyTitle>
        ) : null}
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
      {state === 'unavailable' && retry && (
        <Button
          variant="outline"
          className="ui-control"
          aria-describedby={showHandle ? headingId : undefined}
          onClick={retry}
        >
          {m.public_account_retry()}
        </Button>
      )}
    </Empty>
  );
}

/** These are public destinations. Realms has its own native publication flag and no public total. */
export function PublicAccountLinks({
  handle,
  locale,
  realms,
  links,
  labels,
  active,
}: {
  handle: string;
  locale: string;
  realms: boolean;
  links: readonly ViewTab[];
  labels: ViewTabLabels['names'] | undefined;
  active: string;
}) {
  const destinations: { view: string; label: string; count?: Count }[] = labels
    ? links.map((link) => ({ ...link, label: labels[link.view] }))
    : [];
  if (realms) destinations.push({ view: 'realms', label: m.public_account_realms() });
  if (!destinations.some(({ view }) => view !== active)) return null;
  return (
    <nav
      aria-label={m.public_account_more()}
      data-slot="profile-links"
      className="space-y-2 border-t border-border pt-4"
    >
      <h2 className="text-base font-semibold">{m.public_account_more()}</h2>
      <ul className="grid min-w-0 gap-x-6 sm:grid-cols-2">
        {destinations.map(({ view, label, count }) => (
          <li key={view} className="min-w-0">
            <a
              href={accountHref(locale, handle, view)}
              aria-current={view === active ? 'page' : undefined}
              className="flex ui-control items-center gap-2 rounded-md px-2 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:font-semibold"
            >
              <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
              {count && (
                <span data-slot="count" className="text-muted-foreground tabular-nums">
                  {formatCount(count, locale)}
                </span>
              )}
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function PublicRealmsPage({
  handle,
  title,
  locale,
  result,
  retry,
  search = '',
  hash = '',
  navigation,
  regionRef,
}: {
  handle: string;
  title: string;
  locale: string;
  result: PublicRealms;
  retry?: (() => void) | undefined;
  search?: string;
  hash?: string;
  regionRef?: Ref<HTMLElement>;
  navigation?: {
    previous: string | undefined;
    hasPrevious: boolean;
    later: boolean;
    move: (movement: Movement, target: string | undefined, action: HTMLElement) => void;
  };
}) {
  const continuationHref = (cursor?: string) => realmsWindowHref(handle, locale, search, hash, cursor);
  const navigate = (movement: Movement, cursor?: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!navigation || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigation.move(movement, cursor, event.currentTarget);
  };
  const actionClass = cn(
    buttonVariants({ variant: 'outline', size: 'sm' }),
    'ui-control-sm',
  );
  return (
    <article
      ref={regionRef}
      tabIndex={-1}
      aria-label={m.public_account_realms()}
      className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-8 sm:py-10"
    >
      <header className="min-w-0 space-y-2 wrap-anywhere">
        <a
          href={accountHref(locale, handle)}
          className="inline-flex items-center text-sm text-primary underline underline-offset-4"
        >
          {title}
        </a>
        <h1 className="font-sans text-3xl font-semibold tracking-tight sm:text-4xl">{m.public_account_realms()}</h1>
      </header>
      {result.state !== 'ready' ? (
        <>
          <PublicAccountState state={result.state} retry={retry} />
          {result.state === 'invalid-cursor' && (
            <a className={actionClass} href={continuationHref()} onClick={navigate('first')}>
              {m.public_account_start_again()}
            </a>
          )}
        </>
      ) : (
        <>
          {result.realms.length ? (
            <ul aria-label={m.public_account_realms()}>
              {result.realms.map((realm) => (
                <ContentItem
                  key={realm.id}
                  title={realm.title}
                  href={`/${encodeURIComponent(locale)}/realms/${encodeURIComponent(realm.id)}`}
                  metadata={realm.role === 'owner' ? m.public_account_realm_owner() : m.public_account_realm_member()}
                  preview={realm.summary ? <p className="line-clamp-3 text-muted-foreground">{realm.summary}</p> : null}
                />
              ))}
            </ul>
          ) : (
            <p role="status" className="text-muted-foreground">
              {result.next ? m.public_account_realms_more() : m.public_account_realms_empty()}
            </p>
          )}
          {navigation?.hasPrevious || navigation?.later || result.next ? (
            <nav aria-label={m.public_account_realms()} className="flex flex-wrap gap-x-6 gap-y-2">
              {navigation?.hasPrevious && (
                <a
                  className={actionClass}
                  href={continuationHref(navigation.previous)}
                  onClick={navigate('previous', navigation.previous)}
                >
                  {m.music_context_previous_page()}
                </a>
              )}
              {navigation?.later && (
                <a className={actionClass} href={continuationHref()} onClick={navigate('first')}>
                  {m.public_account_start_again()}
                </a>
              )}
              {result.next && (
                <a className={actionClass} href={continuationHref(result.next)} onClick={navigate('next', result.next)}>
                  {m.public_account_next()}
                </a>
              )}
            </nav>
          ) : null}
        </>
      )}
    </article>
  );
}
