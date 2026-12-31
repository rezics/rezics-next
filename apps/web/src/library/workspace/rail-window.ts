import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { collectionFindHref } from '../../subject/collection-return';
import { useLibraryApplication, useLibraryWorkspaceAdmission } from '../application';
import { memberTitle } from '../collections/collection-resource';
import type { RailMembersModel, RailSelection } from './rail-model';
import { railSize, readRailMembers, type RailAddress, type RailPage } from './rail-read';

const operations = ['collection.get', 'collection_member.list'] as const;
// First visible group number in a native window. It says nothing about the member total.
type Position = { cursor?: string; offset: number; start: number };
type Window = Position & { source: object; previous?: Position; page?: RailPage };

function selections(page: Extract<RailPage, { state: 'loaded' }>, offset: number) {
  const { kind, address } = page;
  const { collectionId, locale, cursor } = address;
  return page.members.slice(offset, offset + railSize).map((member, index): RailSelection | null => {
    if (!member) return null;
    const url = new URL(
      collectionFindHref(locale, collectionId, member.subjectId ?? '', member.id),
      'https://rezics.invalid',
    );
    if (cursor) url.searchParams.set('cursor', cursor);
    return {
      collectionId,
      kind,
      key: JSON.stringify([collectionId, kind, member.id ?? member.subjectId]),
      member,
      ...(cursor ? { cursor } : {}),
      position: offset + index + 1,
      title: memberTitle(member),
      href: url.pathname + url.search + url.hash,
    };
  });
}

/** Mount once in the Library owner, outside the replaceable desktop and phone navigation hosts. */
export function useRailMembers(
  collectionId: string | null | undefined,
  viewerId: string | null | undefined,
): RailMembersModel {
  const locale = getLocale();
  const location = useLibraryApplication().useReaderAddress(null, undefined, locale);
  const { store, value } = useLibraryWorkspaceAdmission(operations);
  const source = useMemo(
    () => ({ collectionId, viewerId, locale, location, store, value }),
    [collectionId, viewerId, locale, location.key, store, value],
  );
  const [window, change] = useState<Window>({ source, offset: 0, start: 1 });
  if (window.source !== source) change({ source, offset: 0, start: 1 });
  const admitted = !!viewerId && viewerId === value.subject && value.allowed.every(Boolean);
  const active = useRef<Window | null>(null);
  useLayoutEffect(() => {
    active.current = window;
    return () => {
      active.current = null;
    };
  }, [window]);
  useEffect(() => {
    if (window.page || !admitted || !collectionId || !viewerId || window.source !== source) return;
    const { cursor } = window;
    const address: RailAddress = { collectionId, viewerId, locale, ...(cursor ? { cursor } : {}) };
    const request = new AbortController();
    const current = () =>
      !request.signal.aborted &&
      active.current === window &&
      source.location.isCurrent() &&
      source.store.read() === source.value;
    async function load() {
      if (!current()) return;
      const page = await readRailMembers({ data: address, signal: request.signal }).catch((): RailPage => ({
        state: 'unavailable',
      }));
      if (!current()) return;
      if (
        page.state === 'loaded' &&
        (page.address.collectionId !== collectionId ||
          page.address.viewerId !== viewerId ||
          page.address.locale !== locale ||
          page.address.cursor !== cursor)
      ) {
        change({ ...window, page: { state: 'unavailable' } });
        return;
      }
      change({ ...window, page });
    }
    void load();
    return () => request.abort();
  }, [window, source, admitted, collectionId, viewerId, locale]);

  return useMemo(() => {
    const current = () =>
      admitted && !!collectionId && active.current === window && source.location.isCurrent() && store.read() === value;
    const { page, cursor, offset, start, previous } = window;
    const result: RailMembersModel = {
      current,
      state: !collectionId ? 'idle' : !admitted ? 'denied' : (page?.state ?? 'loading'),
      rows: [],
      selections: [],
    };
    if (!admitted || !page || window.source !== source) return result;
    if (page.state === 'denied' || page.state === 'closed' || page.state === 'missing') return result;
    function go(next: Window) {
      if (!current()) return;
      active.current = null;
      change(next);
    }
    const first = () => go({ source, offset: 0, start: 1 });
    if (page.state !== 'loaded') {
      if (cursor) result.first = first;
      if (page.state === 'unavailable' || page.state === 'preparing' || (page.state === 'stale' && !cursor))
        result.retry = () =>
          go({ source, offset, start, ...(cursor ? { cursor } : {}), ...(previous ? { previous } : {}) });
      return result;
    }
    // A previous native page may have changed while the reader was on the next page.
    if (offset > 0 && offset >= page.members.length) {
      result.state = 'stale';
      result.first = first;
      return result;
    }
    result.rows = selections(page, offset);
    result.selections = result.rows.filter((row): row is RailSelection => row !== null);
    // Dynamic responses contain several local groups. Only the two adjacent native
    // endpoints can cross the loaded window without inventing a cursor.
    const earliest = previous ? start - 1 : start;
    const from = earliest <= 2 ? 1 : earliest;
    const last = start + Math.max(1, Math.ceil(page.members.length / railSize)) - 1;
    const next = page.next !== previous?.cursor ? page.next : null;
    const to = next ? last + 1 : last;
    if (from > 1) result.first = first;
    if (to > 1)
      result.pages = {
        from,
        page: start + offset / railSize,
        to,
        choose(target) {
          if (target === 1 && start > 1) first();
          else if (target === start - 1 && previous) go({ source, ...previous });
          else if (target >= start && target <= last) go({ ...window, offset: (target - start) * railSize });
          else if (target === last + 1 && next)
            go({
              source,
              cursor: next,
              offset: 0,
              start: target,
              previous: { start, offset: (last - start) * railSize, ...(cursor ? { cursor } : {}) },
            });
        },
      };
    return result;
  }, [window, source, store, value, collectionId, admitted]);
}
