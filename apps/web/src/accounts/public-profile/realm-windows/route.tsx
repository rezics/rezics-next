import { useLayoutEffect, useRef } from 'react';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useSparseNavigation } from '../../../search/use-sparse-navigation';
import { PublicAccountState } from '../state';
import { PublicRealmsPage } from '../view';
import type { PublicRealms, PublicReadState } from '../read';
import { realmsWindowHref } from './address';
import { realmsVisit, type Movement } from './visit';

export type RealmsRouteSource =
  | {
      kind: 'page';
      page: { account?: { id: string; handle: string } | null };
      title: string;
      realms?: PublicRealms;
      publicRealms: boolean;
    }
  | { kind: 'state'; state: PublicReadState; retryAt?: number };

/** Loader data is the replacing native page. No query observer retains earlier Realm projections. */
export function PublicRealmsRoute({
  source,
  revision: receipt = source,
  locale,
  cursor,
}: {
  source: RealmsRouteSource;
  revision?: unknown;
  locale: string;
  cursor?: string | undefined;
}) {
  const router = useRouter();
  useLocation();
  const { search: searchStr, hash } = router.history.location;
  const visit = realmsVisit(router);
  const region = useRef<HTMLElement>(null);
  const account = source.kind === 'page' ? source.page.account : undefined;
  const published = source.kind === 'page' && source.publicRealms;
  const result = source.kind === 'page' ? source.realms : undefined;
  const binding = account && published ? JSON.stringify([account.id, locale, 'realms']) : undefined;
  // Failed composition reads have no new identity to admit. They can only retry the pending target.
  const transfer = visit.accept(
    source,
    source.kind === 'state' ? visit.binding : binding,
    cursor,
    published && result?.state === 'ready',
  );
  useLayoutEffect(() => {
    visit.mounts++;
    return () => {
      visit.mounts--;
      // A cursor remount hands the same visit to its successor in this commit.
      queueMicrotask(() => {
        if (!visit.mounts && !visit.pending?.loading) visit.retire();
      });
    };
  }, [visit]);
  useLayoutEffect(() => {
    if (transfer && visit.active) region.current?.focus();
  }, [source, transfer, visit]);
  const revision = visit.revision;
  const current = () =>
    visit.revision === revision && visit.active && visit.source?.deref() === source && !visit.pending?.loading;
  const move = (movement: Movement, target: string | undefined, href: string, action?: HTMLElement) => {
    if (!current()) return;
    visit.start(target, movement, href, action);
    router.history.push(href);
  };
  const retry = () => {
    if (!current()) return;
    const pending = visit.pending;
    if (pending) {
      visit.start(pending.target, pending.movement, pending.href, undefined, pending.replace);
      void router.invalidate();
    } else void router.invalidate();
  };
  const sparse = useSparseNavigation({
    turn: visit.sparse,
    cursor: cursor ?? null,
    next: account && published && result?.state === 'ready' && !result.realms.length ? result.next : null,
    prior: visit.trail.prior,
    replace: (target) => {
      if (!current() || !account) return;
      const href = realmsWindowHref(account.handle, locale, searchStr, hash, target);
      visit.start(target, 'next', href, undefined, true);
      router.history.replace(href);
    },
  });
  const check = { owner: router.history.location.href, receipt, read: retry };
  if (source.kind === 'state')
    return <PublicAccountState page state={source.state} retryAt={source.retryAt} check={check} retry={retry} />;
  return (
    <PublicRealmsPage
      handle={account!.handle}
      title={source.title}
      locale={locale}
      result={
        !published
          ? { state: 'denied' }
          : sparse.pending
            ? { state: 'preparing' }
            : sparse.cycle
              ? { state: 'invalid-cursor' }
              : (result ?? { state: 'unavailable' })
      }
      check={sparse.pending ? undefined : check}
      search={searchStr}
      hash={hash}
      retry={retry}
      regionRef={region}
      navigation={{
        cursor,
        trail: visit.trail,
        move: (movement, target, action) =>
          move(movement, target, realmsWindowHref(account!.handle, locale, searchStr, hash, target), action),
      }}
    />
  );
}
