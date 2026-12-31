import { createContext, useContext, useLayoutEffect, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import type { CollectionWindowReading } from '../../../features/pages/account-profile-port';
import { useOperation } from '../../../kernel/exposure';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { m } from '../../../paraglide/messages.js';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  collectionVisitFor,
  collectionWindowHref,
  currentCollectionVisit,
  type CollectionVisit,
  type Coordinate,
  type Movement,
} from './visit';

type Navigation = {
  visit: CollectionVisit;
  search: string;
  hash: string;
  cursor: Coordinate;
  move: (trigger: HTMLElement, movement: Movement, cursor: Coordinate) => void;
};
export const CollectionWindowsContext = createContext<Navigation | null>(null);

/** Owned by the named route and its exact pending navigation. */
export function useCollectionWindows(input: {
  reading?: CollectionWindowReading | null | undefined;
  owner: string;
  revision: number;
  failure?: string | undefined;
  view: string;
  locale: string;
  cursor: Coordinate;
  search: string;
  hash: string;
  navigate: (href: string) => void;
  retry: () => void;
}) {
  const router = useRouter();
  const exposed = useOperation('account.collections');
  const reading = input.reading;
  const owner = JSON.stringify([input.owner, input.view, input.locale]);
  const current = currentCollectionVisit(router);
  const scope =
    current?.owner === owner &&
    reading === undefined &&
    input.failure !== 'denied' &&
    input.view === 'collections' &&
    exposed
      ? current.scope
      : reading && input.view === 'collections' && exposed && reading.published && !reading.denied
        ? JSON.stringify([reading.accountId, input.view, input.locale, reading.publication])
        : null;
  const [, render] = useState(0);
  const transfer = collectionVisitFor(router, owner, scope);
  useLayoutEffect(() => {
    if (!transfer) return;
    transfer.mounts++;
    return () => {
      transfer.mounts--;
      transfer.releaseAfterUnmount();
    };
  }, [transfer]);
  useLayoutEffect(() => {
    if (!transfer) return;
    transfer.visit.receive(input.cursor, reading?.admitted ?? false);
    render((revision) => revision + 1);
  }, [transfer, reading, input.cursor, input.revision]);
  if (!transfer) return null;
  const { visit } = transfer;
  const retry = () => {
    if (!visit.live || currentCollectionVisit(router) !== transfer) return;
    // Invalidation keeps the existing URL, including the original query order and escaping.
    const address = router.history.location.href;
    transfer.arm(address, address);
    input.retry();
  };
  return {
    visit,
    retry,
    search: input.search,
    hash: input.hash,
    cursor: input.cursor,
    move(trigger: HTMLElement, movement: Movement, cursor: Coordinate) {
      if (!visit.begin(movement, cursor, trigger)) return;
      render((revision) => revision + 1);
      if (cursor === input.cursor) return retry();
      const href = collectionWindowHref(input.search, input.hash, cursor);
      transfer.arm(href, router.history.location.href);
      input.navigate(href);
    },
  };
}

export function CollectionWindowControls({
  next,
  locale,
  failed = false,
  invalid = false,
}: {
  next?: string | null;
  locale: string;
  failed?: boolean;
  invalid?: boolean;
}) {
  const navigation = useContext(CollectionWindowsContext);
  if (!navigation || !navigation.visit.live) return null;
  const { visit, search, hash, move } = navigation;
  const options = { locale: locale as never };
  const action = (label: string, movement: Movement, cursor: Coordinate, slot: string) => (
    <a
      data-slot={slot}
      href={collectionWindowHref(search, hash, cursor)}
      aria-disabled={visit.pending || undefined}
      onClick={(event) => {
        if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        move(event.currentTarget, movement, cursor);
      }}
      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ui-control-sm')}
    >
      {label}
    </a>
  );
  if (!failed)
    return (
      <VisitedPageNavigation
        current={visit.current ?? undefined}
        trail={visit.trail}
        offered={next && next.length <= 4096 ? next : null}
        section={m.subject_collections({}, options)}
        locale={locale}
        busy={visit.pending}
        href={(target) => collectionWindowHref(search, hash, target ?? null)}
        onMove={({ trigger }, target, movement) => move(trigger, movement, target ?? null)}
      />
    );
  return (
    <nav aria-label={m.subject_collections({}, options)} className="flex flex-wrap gap-x-4 gap-y-2">
      {invalid ? (
        action(m.public_account_start_again({}, options), 'first', null, 'restart')
      ) : (
        <>
          {action(
            m.public_account_retry({}, options),
            visit.target?.movement ?? 'next',
            visit.target ? visit.target.cursor : navigation.cursor,
            'retry',
          )}
          {navigation.cursor !== null && action(m.library_collections_first_page({}, options), 'first', null, 'first')}
        </>
      )}
    </nav>
  );
}
