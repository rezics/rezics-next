import { queryOptions, useQueryClient } from '@tanstack/react-query';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { personalRead, publicRead, readQueryKey } from '../kernel/query';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { locateRealmPage, readRealmPage } from './realm-actions';
import { useEffect, useRef, useState } from 'react';
import type { ReaderOrigin, ShelfPage } from './realm-page-model';
import {
  allowRealmPageQueryRetry,
  bindLocatedRealmResult,
  bindRealmPageResult,
  captureStandaloneShelfRead,
  captureRealmPageAdmission,
  beginRealmPageQueryRead,
  ObsoleteRealmPageReadError,
  recordRealmPageQueryResult,
  realmPageAdmissionIsCurrent,
  standaloneShelfReadIsCurrent,
  standaloneShelfReaderMatches,
  type RealmPageAdmission,
  type RealmPageTarget,
} from './realm-page-lifetime';
import type { RealmPageLifetime } from './realm-page-lifetime';
import type { Located, RealmPageData } from './realm-page-model';
import type { RealmCategoryIdentity } from './contract/visit';

export type RealmPageQueryResult = { page: RealmPageData; admission: RealmPageAdmission };
export type LocatedRealmResult = {
  located: Located & { readerOrigin?: ReaderOrigin };
  admission: RealmPageAdmission;
};

type ShelfRead = { restart: boolean; cursor: string | null };
type FailedShelfRead = ShelfRead & { kind: 'denied' | 'unavailable' | 'stale' };

export type ShelfContinuationResult = {
  intent: object | undefined;
  cursor?: string | null;
  firstId: string | null;
  count: number;
  current: () => boolean;
};

/** A failed read retains its admitted window and request; a successful restart replaces the window. */
export function useShelfList<T extends { id: string }>(
  initial: { items: T[]; next: string | null; unavailable: number; credentialMode: ReadCredentialMode },
  read: (input: {
    cursor?: string;
    credentialMode: ReadCredentialMode;
  }) => Promise<ShelfPage<T> & { readerOrigin?: ReaderOrigin }>,
  lifetime?: RealmPageLifetime | null,
  requireReaderOrigin = false,
  resetKey = 0,
) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState({
    ...initial,
    category: null as RealmCategoryIdentity | null,
    cursors: new Map(initial.items.map((item) => [item.id, null as string | null])),
    continuation: null as ShelfContinuationResult | null,
  });
  const [failedRead, setFailedRead] = useState<FailedShelfRead | null>(null);
  const [busy, setBusy] = useState(false);
  useLoadingFeedback(busy && (!lifetime || lifetime.current()));
  const generation = useRef(0);
  const mounted = useRef(true);
  const active = useRef<{ token: object; generation: number } | null>(null);
  const latestRead = useRef<object | null>(null);
  const visit = useRef(lifetime);
  const reset = useRef(resetKey);
  const initialRef = useRef(initial);
  initialRef.current = initial;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
      active.current = null;
    };
  }, []);
  useEffect(() => {
    if (visit.current === lifetime && reset.current === resetKey) return;
    visit.current = lifetime;
    reset.current = resetKey;
    const start = initialRef.current;
    generation.current++;
    active.current = null;
    setPage({
      ...start,
      category: null,
      cursors: new Map(start.items.map((item) => [item.id, null as string | null])),
      continuation: null,
    });
    setFailedRead(null);
    setBusy(false);
  }, [lifetime, resetKey]);
  const canPublish = () => mounted.current && (!lifetime || lifetime.current());
  async function requestPage({ restart, cursor }: ShelfRead, intent?: object) {
    const previous = active.current;
    if (!canPublish() || (previous && previous.generation === generation.current)) return;
    const shelfTicket = lifetime
      ? lifetime.captureShelfRead()
      : requireReaderOrigin
        ? captureStandaloneShelfRead(queryClient, page.credentialMode)
        : null;
    if ((lifetime || requireReaderOrigin) && !shelfTicket) return;
    const request = { token: {}, generation: generation.current };
    active.current = request;
    latestRead.current = request;
    const started = generation.current;
    const ticket = lifetime?.ticket();
    let settled = false;
    const owns = () =>
      mounted.current &&
      started === generation.current &&
      (active.current === request || (settled && active.current === null)) &&
      (!lifetime ||
        (ticket !== undefined &&
          shelfTicket !== null &&
          lifetime.owns(ticket) &&
          lifetime.shelfReadOwns(shelfTicket))) &&
      (!requireReaderOrigin || !!lifetime || (!!shelfTicket && standaloneShelfReadIsCurrent(shelfTicket)));
    const current = () => owns() && latestRead.current === request;
    const fail = (kind: FailedShelfRead['kind']) => {
      setFailedRead((previous) => (owns() ? { kind, restart, cursor } : previous));
      setPage((previous) =>
        owns() ? { ...previous, continuation: { intent, cursor, firstId: null, count: 0, current } } : previous,
      );
    };
    if (!owns()) {
      if (active.current === request) active.current = null;
      return;
    }
    setBusy((previous) => (owns() ? true : previous));
    try {
      if (!owns()) return;
      const result = await read({
        credentialMode: page.credentialMode,
        ...(cursor ? { cursor } : {}),
      });
      if (!owns()) return;
      const readerOrigin = result.readerOrigin;
      if (
        (requireReaderOrigin && !readerOrigin) ||
        (readerOrigin && lifetime && (!shelfTicket || !lifetime.shelfReaderMatches(shelfTicket, readerOrigin))) ||
        (readerOrigin &&
          requireReaderOrigin &&
          !lifetime &&
          (!shelfTicket || !standaloneShelfReaderMatches(shelfTicket, readerOrigin)))
      ) {
        fail('unavailable');
        return;
      }
      if (result.kind !== 'page') {
        fail(result.kind);
        if (result.kind === 'denied' && owns())
          setPage((previous) => (owns() ? { ...previous, items: [], unavailable: 0, category: null } : previous));
        return;
      }
      setFailedRead((previous) => (owns() ? null : previous));
      setPage((previous) => {
        if (!owns()) return previous;
        const items = new Map((restart ? [] : previous.items).map((item) => [item.id, item]));
        const cursors = new Map(restart ? [] : previous.cursors);
        let firstId: string | null = null;
        let count = 0;
        // Inspect only this accepted native page; existing entries do not count as additions.
        for (const item of result.items) {
          if (!items.has(item.id)) {
            firstId ??= item.id;
            count++;
          }
          items.set(item.id, item);
          cursors.set(item.id, cursor);
        }
        return {
          ...previous,
          items: [...items.values()],
          cursors,
          next: result.next,
          category: result.category ?? null,
          unavailable: (restart ? 0 : previous.unavailable) + result.unavailable,
          continuation: { intent, cursor, firstId, count, current },
        };
      });
    } catch {
      fail('unavailable');
    } finally {
      const stillOwns = owns();
      settled = stillOwns;
      if (active.current === request) active.current = null;
      if (stillOwns) setBusy(false);
    }
  }
  function load(restart = false, intent?: object) {
    if (!restart && !page.next) return Promise.resolve();
    return requestPage({ restart, cursor: restart ? null : page.next }, intent);
  }
  // Return reads replace one selected window, without refilling or walking preceding pages.
  function restore(cursor: string, intent?: object) {
    return requestPage({ restart: true, cursor }, intent);
  }
  function retry(intent?: object) {
    if (!failedRead) return Promise.resolve();
    return requestPage(failedRead, intent);
  }
  function update(change: (previous: typeof initial) => typeof initial) {
    if (!canPublish()) return;
    generation.current += 1;
    setBusy(false);
    const ticket = lifetime?.ticket();
    setPage((previous) => {
      if (!mounted.current) return previous;
      if (lifetime && (ticket === undefined || !lifetime.owns(ticket))) return previous;
      return { ...change(previous), category: previous.category, cursors: previous.cursors, continuation: null };
    });
  }
  return { ...page, failure: failedRead?.kind ?? null, busy, load, restore, retry, update };
}

export const addressedRealmQuery = (
  address: string,
  locale: string,
  credentialMode: ReadCredentialMode,
  originalAdmission?: RealmPageAdmission,
) =>
  queryOptions({
    ...(credentialMode === 'session' ? personalRead : publicRead),
    queryKey: readQueryKey(['realm-address', address, locale], credentialMode),
    queryFn: async ({ client, signal }) => {
      const target: RealmPageTarget = { kind: 'address', address };
      const admission = originalAdmission ?? captureRealmPageAdmission(client, { target, locale, credentialMode });
      if (
        !beginRealmPageQueryRead(
          admission,
          client,
          readQueryKey(['realm-address', address, locale], credentialMode),
          signal,
        ) ||
        !realmPageAdmissionIsCurrent(admission, client)
      )
        throw new ObsoleteRealmPageReadError();
      let page: Awaited<ReturnType<typeof readRealmPage>>;
      try {
        page = await readRealmPage({ data: { address, credentialMode } });
      } catch (error) {
        if (!(error instanceof ObsoleteRealmPageReadError)) allowRealmPageQueryRetry(admission);
        throw error;
      }
      if (!realmPageAdmissionIsCurrent(admission, client)) throw new ObsoleteRealmPageReadError();
      const bound = bindRealmPageResult(page, admission, page.readerOrigin, client);
      if (!bound) throw new ObsoleteRealmPageReadError();
      const result = { page, admission: bound } satisfies RealmPageQueryResult;
      if (!recordRealmPageQueryResult(admission, result)) throw new ObsoleteRealmPageReadError();
      return result;
    },
  });

export const realmPageQuery = (
  id: string,
  locale: string,
  credentialMode: ReadCredentialMode,
  originalAdmission?: RealmPageAdmission,
) =>
  queryOptions({
    ...(credentialMode === 'session' ? personalRead : publicRead),
    queryKey: readQueryKey(['realm-page', id, locale], credentialMode),
    queryFn: async ({ client, signal }) => {
      const target: RealmPageTarget = { kind: 'realm', id };
      const admission = originalAdmission ?? captureRealmPageAdmission(client, { target, locale, credentialMode });
      if (
        !beginRealmPageQueryRead(admission, client, readQueryKey(['realm-page', id, locale], credentialMode), signal) ||
        !realmPageAdmissionIsCurrent(admission, client)
      )
        throw new ObsoleteRealmPageReadError();
      let located: Awaited<ReturnType<typeof locateRealmPage>>;
      try {
        located = await locateRealmPage({ data: { realmId: id, credentialMode } });
      } catch (error) {
        if (!(error instanceof ObsoleteRealmPageReadError)) allowRealmPageQueryRetry(admission);
        throw error;
      }
      if (!realmPageAdmissionIsCurrent(admission, client)) throw new ObsoleteRealmPageReadError();
      const bound = bindLocatedRealmResult(located, admission, client);
      if (!bound) throw new ObsoleteRealmPageReadError();
      const result = { located, admission: bound } satisfies LocatedRealmResult;
      if (!recordRealmPageQueryResult(admission, result)) throw new ObsoleteRealmPageReadError();
      return result;
    },
  });
