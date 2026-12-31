import { firstCursorPage, type CursorPage } from '../search/visited-pages';
import type { QueryClient } from '@tanstack/react-query';
import type { ManuscriptAppealsProps } from './manuscript-appeals';
import type { ManuscriptAppealInput, ManuscriptAppealRead } from './manuscript-appeal-read';
import { preparePrivateReaderRead, privateReaderSessionSource } from './private-reader-lifetime';
import { samePrivateReader } from './private-reader-origin';

type View = {
  generation: number;
  address: ManuscriptAppealInput;
  pages: CursorPage[];
  locked: boolean;
  page: ManuscriptAppealRead | { state: 'loading' | 'closed' | 'unavailable' };
};

type Reader = (input: ManuscriptAppealInput, signal: AbortSignal) => Promise<ManuscriptAppealRead>;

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
  async function load(address: ManuscriptAppealInput, pages = view.pages) {
    if (!current() || view.locked) return;
    const generation = view.generation + 1;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    const sameRequest = () => current() && !controller.signal.aborted && generation === view.generation;
    publish({ generation, address, pages, locked: false, page: { state: 'loading' } });
    const key = JSON.stringify(['manuscript.appeals', reportId, documentId, address.cursor, address.selection]);
    try {
      const page = await preparePrivateReaderRead(
        cache,
        key,
        () => read(address, controller.signal),
        controller.signal,
      );
      if (!sameRequest()) return;
      if (
        page.readerBinding.retired ||
        page.documentId !== documentId ||
        page.cursor !== (address.cursor ?? null) ||
        (page.readerOrigin && !samePrivateReader(readerOrigin, page.readerOrigin)) ||
        ((page.state === 'selected' || page.state === 'ready') && !page.readerOrigin) ||
        (page.state === 'ready' && address.selection) ||
        (page.state === 'selected' &&
          (page.appeal.id !== address.selection?.id ||
            page.appeal.decisionId !== address.selection.decisionId ||
            !page.nativeSession))
      )
        return close();
      publish({ generation, address, pages, locked: false, page });
    } catch {
      if (sameRequest()) publish({ generation, address, pages, locked: false, page: { state: 'unavailable' } });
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
    refresh: () => load(view.address),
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
