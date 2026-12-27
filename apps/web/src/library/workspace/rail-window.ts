import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { collectionFindHref } from '../../subject/collection-return';
import { useLibraryApplication, useLibraryWorkspaceAdmission } from '../application';
import { memberTitle } from '../collections/collection-resource';
import type { RailMembersModel, RailSelection } from './rail-model';
import { railSize, readRailMembers, type RailAddress, type RailPage } from './rail-read';

const operations = ['collection.get', 'collection_member.list'] as const;
type Position = { cursor?: string; offset: number };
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
  const [window, change] = useState<Window>({ source, offset: 0 });
  if (window.source !== source) change({ source, offset: 0 });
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
    const { page, cursor, offset, previous } = window;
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
    const previousIsFirst = offset === 0 && previous?.offset === 0 && !previous.cursor;
    if (cursor && (page.state !== 'loaded' || !previousIsFirst)) result.first = () => go({ source, offset: 0 });
    if (page.state !== 'loaded') {
      if (page.state === 'unavailable' || page.state === 'preparing' || (page.state === 'stale' && !cursor))
        result.retry = () => go({ source, offset, ...(cursor ? { cursor } : {}), ...(previous ? { previous } : {}) });
      return result;
    }
    // A previous native page may have changed while the reader was on the next page.
    if (offset > 0 && offset >= page.members.length) {
      result.state = 'stale';
      result.first = () => go({ source, offset: 0 });
      return result;
    }
    result.rows = selections(page, offset);
    result.selections = result.rows.filter((row): row is RailSelection => row !== null);
    if (offset > 0) result.previous = () => go({ ...window, offset: offset - railSize });
    else if (previous) result.previous = () => go({ source, ...previous });
    if (offset + railSize < page.members.length) result.next = () => go({ ...window, offset: offset + railSize });
    else if (page.next && page.next !== previous?.cursor) {
      const next = page.next;
      result.next = () => go({ source, cursor: next, offset: 0, previous: { offset, ...(cursor ? { cursor } : {}) } });
    }
    return result;
  }, [window, source, store, value, collectionId, admitted]);
}
