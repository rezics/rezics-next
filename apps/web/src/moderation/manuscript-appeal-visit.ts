import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readSparseWindows, resolvedCursorPages } from '../search/read-sparse-windows';
import { firstCursorPage, type CursorPage } from '../search/visited-pages';
import type { QueryClient } from '@tanstack/react-query';
import type { ManuscriptAppealsProps } from './manuscript-appeals';
import { readWithin } from '../kernel/read-deadline';
import type { RejectedResolution } from './appeal-resolution';
import {
  manuscriptAppealReadKey,
  type ManuscriptAppealInput,
  type ManuscriptAppealRead,
} from './manuscript-appeal-read';
import { preparePrivateReaderRead, privateReaderSessionSource } from './private-reader-lifetime';
import { privateReaderHeaders, samePrivateReader } from './private-reader-origin';

type View = {
  generation: number;
  address: ManuscriptAppealInput;
  pages: CursorPage[];
  locked: boolean;
  restarted?: true;
  conflict?: { attempt: RejectedResolution; createdAt: string; revisionId?: string };
  page: ManuscriptAppealRead | { state: 'loading' | 'closed' | 'unavailable' };
};

type Reader = (
  input: ManuscriptAppealInput,
  signal: AbortSignal,
  headers?: HeadersInit,
) => Promise<ManuscriptAppealRead>;

/** The report owns the address. A replacement browser session ends this visit,
 * even if the same account comes back before an outstanding request finishes. */
export function manuscriptAppealVisit(
  cache: QueryClient,
  { documentId, reportId, readerOrigin, onUnresolvedChange }: ManuscriptAppealsProps,
  read: Reader,
) {
  const session = privateReaderSessionSource(cache);
  const revision = session.snapshot();
  const listeners = new Set<() => void>();
  let active = false;
  let retired = false;
  let request: AbortController | undefined;
  let view: View = {
    generation: 0,
    address: { documentId },
    pages: firstCursorPage(),
    locked: false,
    page: { state: 'loading' },
  };
  const publish = (next: View) => {
    const prior = view;
    view = next;
    if (prior.locked !== next.locked) onUnresolvedChange?.(next.locked);
    for (const listener of listeners) listener();
  };
  const current = () =>
    active &&
    !retired &&
    session.snapshot() === revision &&
    session.query()?.state.status === 'success' &&
    session.read()?.state === 'signed-in' &&
    !!readerOrigin &&
    session.read()?.subject === readerOrigin.subject;
  const close = () => {
    if (retired) return;
    retired = true;
    request?.abort();
    publish({
      generation: view.generation + 1,
      address: { documentId },
      pages: firstCursorPage(),
      locked: false,
      page: { state: 'closed' },
    });
  };
  async function load(address: ManuscriptAppealInput, pages = view.pages, conflict?: View['conflict']) {
    if (!current() || view.locked) return;
    const generation = view.generation + 1;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const sameRequest = () => current() && !controller.signal.aborted && generation === view.generation;
    publish({ generation, address, pages, locked: false, page: { state: 'loading' } });
    let restarted = false;
    async function checked(input: ManuscriptAppealInput, signal: AbortSignal) {
      if (!readerOrigin) throw new Error('Missing reader');
      const key = JSON.stringify(['manuscript.appeals', reportId, documentId, input.cursor, input.selection]);
      const page = await preparePrivateReaderRead(
        cache,
        key,
        async () => {
          const headers = await privateReaderHeaders(readerOrigin, manuscriptAppealReadKey(input));
          signal.throwIfAborted();
          if (!sameRequest()) throw new Error('Retired inspection');
          return read(input, signal, headers);
        },
        signal,
      );
      if (!sameRequest()) throw new Error('Retired inspection');
      if (
        page.readerBinding.retired ||
        page.documentId !== documentId ||
        page.cursor !== (input.cursor ?? null) ||
        (page.readerOrigin && !samePrivateReader(readerOrigin, page.readerOrigin)) ||
        ((page.state === 'selected' || page.state === 'ready' || page.state === 'stale') && !page.readerOrigin) ||
        (page.state === 'ready' && input.selection) ||
        (page.state === 'selected' &&
          (page.appeal.id !== input.selection?.id ||
            page.appeal.decisionId !== input.selection.decisionId ||
            (conflict &&
              (conflict.createdAt !== page.appeal.createdAt ||
                conflict.revisionId !== page.appeal.decision.revisionId)) ||
            !page.nativeSession))
      ) {
        close();
        throw new Error('Changed appeal scope');
      }
      return page;
    }

    async function windowPage(signal: AbortSignal): Promise<ManuscriptAppealRead> {
      // A selected appeal always uses the original ID, decision and list address.
      if (address.selection) return checked(address, signal);
      const readWindow = (limit: number, rejected?: string) =>
        readSparseWindows<ManuscriptAppealRead>({
          cursor: address.cursor ?? null,
          prior: [...pages.map((page) => page.cursor), rejected],
          signal,
          limit,
          current: sameRequest,
          read: (cursor) => {
            address = cursor ? { documentId, cursor } : { documentId };
            pages = resolvedCursorPages(pages, cursor);
            return checked(address, signal);
          },
          next: (page) => (page.state === 'ready' && !page.wait && page.appeals.length === 0 ? page.next : null),
        });
      const limit = 4;
      let result = await readWindow(limit);
      if (result.cursor && result.value.state === 'stale' && !result.value.wait && result.reads < limit) {
        await nextVisibleRead(signal);
        restarted = true;
        address = { documentId };
        pages = firstCursorPage();
        result = await readWindow(limit - result.reads, result.cursor);
      }
      if (result.reason === 'cycle')
        return { documentId, cursor: result.cursor, state: 'stale', readerOrigin: result.value.readerOrigin };
      return result.value;
    }

    try {
      const page = await readWithin(windowPage, controller.signal, 10_000);
      if (!sameRequest()) return;
      const restore =
        !!conflict && page.state === 'selected' && page.appeal.canResolve === true && page.appeal.resolution === null;
      publish({
        generation,
        address,
        pages,
        locked: restore,
        ...(restarted && page.state === 'ready' ? { restarted: true as const } : {}),
        page,
        ...(conflict && (page.state === 'selected' || page.state === 'unavailable') ? { conflict } : {}),
      });
    } catch {
      if (sameRequest())
        publish({
          generation,
          address,
          pages,
          locked: false,
          page: { state: 'unavailable' },
          ...(conflict ? { conflict } : {}),
        });
    }
  }
  function queue() {
    const cursor = view.address.cursor;
    return load({ documentId, ...(cursor ? { cursor } : {}) });
  }
  return {
    snapshot: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      active = true;
      const stop = session.subscribe(close);
      if (current()) void load({ documentId }, firstCursorPage());
      else close();
      return () => {
        active = false;
        stop();
        request?.abort();
        if (view.locked) onUnresolvedChange?.(false);
      };
    },
    restart: () => load({ documentId }, firstCursorPage()),
    refresh: () => load(view.address, view.pages, view.page.state === 'unavailable' ? view.conflict : undefined),
    afterConflict(generation: number, attempt: RejectedResolution) {
      if (!current() || view.generation !== generation || view.page.state !== 'selected') return;
      const {
        createdAt,
        decision: { revisionId },
      } = view.page.appeal;
      return load(view.address, view.pages, { attempt, createdAt, ...(revisionId ? { revisionId } : {}) });
    },
    queue,
    turn(generation: number, pages: CursorPage[]) {
      const { page } = view;
      if (view.generation !== generation || page.state !== 'ready') return;
      const cursor = pages.at(-1)?.cursor;
      if (cursor && cursor !== page.next && !view.pages.some((prior) => prior.cursor === cursor)) return;
      return load({ documentId, ...(cursor ? { cursor } : {}) }, pages);
    },
    inspect(id: string) {
      const { page, address } = view;
      if (page.state !== 'ready') return;
      const chosen = page.appeals.find((row) => row.id === id);
      if (chosen) return load({ ...address, selection: { id: chosen.id, decisionId: chosen.decisionId } });
    },
    canCommand(generation: number) {
      return (
        current() &&
        view.generation === generation &&
        view.page.state === 'selected' &&
        view.page.appeal.canResolve === true &&
        view.page.appeal.resolution === null &&
        !!session.read()?.csrfToken
      );
    },
    lock(generation: number, locked: boolean) {
      if (current() && view.generation === generation && view.page.state === 'selected' && view.locked !== locked)
        publish({ ...view, locked });
    },
  };
}
