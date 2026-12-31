import { deLocalizeUrl } from '../../paraglide/runtime.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useWorkspaceAdmission, useReaderAddress } from '../../session/reader';
import {
  SEARCH_WINDOW_STATE,
  SEARCH_ADDRESS_LIMIT,
  emptySearchWindows,
  restoreSearchWindows,
  admitSearchWindow,
  searchWindowPosition,
  searchWindowNextAllowed,
  type SearchWindowHistory,
} from './history';
import { rememberCursor, seenCursor, type CursorHistory } from '../visited-pages';
import { searchWindowFocus } from './focus';
import {
  captureSearchResultReturn,
  forgetSearchPosition,
  settleSearchResultReturn,
  searchResultNeighbors,
  searchResultResume,
} from './result-return';
import type { SearchPageData } from '../search-query-contract';
import {
  rememberSearchDestination,
  restoreSearchDestination,
  retireSearchDestination,
} from '../search-destination-return';

export type SearchWindowReader<Page> = {
  root: object;
  read(cursor: string | undefined, signal: AbortSignal): Promise<Page>;
  accept?(page: Page): void;
  restart?: (() => void) | undefined;
};

const operations = [] as const;
/** Read the selected batch directly on a paired browser return, including a cursor-free first batch. */
export function useSearchResultResume(locale: string) {
  const router = useRouter({ warn: false });
  const { value } = useWorkspaceAdmission(operations);
  return useMemo(
    () => router && searchResultResume(router, locale, value.subject, value.observation?.id),
    [router, router?.state.location.state.__TSR_key, locale, value.subject, value.observation?.id],
  );
}

type Transition = { request: string; from: string | null | undefined; to: string | null; action: string };
type Visit = {
  request: string;
  entry: string | undefined;
  history: SearchWindowHistory;
  cursor: string | null;
  preparing?: CursorHistory | undefined;
  checkpoint?: string | undefined;
  root?: object | undefined;
  attemptedFrom?: string | null | undefined;
};

/** A single Search visit owns its address history; browser entries carry only its bounded admitted addresses. */
export function useSearchWindow<Page = SearchPageData>({
  cursor: requestedCursor,
  href,
  isCurrent = () => true,
  locale,
  session,
  readerOwner,
  readWindow,
  ready,
  settled,
  checkpoint,
  recoverable = false,
  preparing = false,
  enabled = true,
  resultReturn = false,
}: {
  cursor: string | undefined;
  href: (cursor?: string) => string;
  isCurrent?: () => boolean;
  locale: string;
  session: string | null;
  readerOwner?: string | undefined;
  readWindow?: SearchWindowReader<Page> | undefined;
  ready: boolean;
  settled: boolean;
  checkpoint?: string | undefined;
  recoverable?: boolean;
  preparing?: boolean;
  enabled?: boolean;
  resultReturn?: boolean;
}) {
  const router = useRouter({ warn: false });
  const { value: reader, store: admission } = useWorkspaceAdmission(operations);
  const address = useReaderAddress(null, undefined, locale);
  const firstHref = href();
  const entry = router?.state.location.state.__TSR_key;
  const request = JSON.stringify([
    firstHref,
    locale,
    session,
    reader.subject,
    reader.viewer,
    reader.observation?.id,
    readerOwner,
  ]);
  // The window's viewer counter is local to a mount. A Back return uses the enduring observation identity.
  const resultOwner = resultReturn
    ? JSON.stringify([firstHref, locale, session, reader.subject, reader.observation?.id])
    : '';
  const cursor = requestedCursor ?? null;
  const historyEnabled = request.length <= SEARCH_ADDRESS_LIMIT && href(requestedCursor).length <= SEARCH_ADDRESS_LIMIT;
  const visit = useRef<Visit | undefined>(undefined);
  const pending = useRef<Transition | undefined>(undefined);
  const focus = useRef<ReturnType<typeof searchWindowFocus> | undefined>(undefined);
  focus.current ??= searchWindowFocus();
  const navigationRef = useRef<HTMLElement>(null);
  const regionRef = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  const stored = () => {
    const envelope = historyEnabled && typeof window !== 'undefined' && window.history.state?.[SEARCH_WINDOW_STATE];
    return envelope?.request === request && envelope.entry === entry ? envelope : undefined;
  };
  const persisted = (saved = stored()) => {
    const history = restoreSearchWindows(saved?.history, firstHref);
    // A clipped trail can no longer describe a return to an earlier address. Let the fresh read seed it.
    return searchWindowPosition(history, requestedCursor).current ? history : emptySearchWindows(firstHref);
  };
  const activated = pending.current?.request === request && pending.current.to === cursor;
  const changedOwner = visit.current?.request !== request || (visit.current.entry !== entry && !activated);
  if (!visit.current || changedOwner) {
    if (visit.current) {
      focus.current.retire();
      if (enabled) retireSearchDestination();
    }
    pending.current = undefined;
    const destination = enabled
      ? restoreSearchDestination({
          href: href(requestedCursor),
          locale,
          reader: session,
          ...(requestedCursor === undefined ? {} : { cursor: requestedCursor }),
        })
      : null;
    visit.current = {
      request,
      entry,
      cursor,
      // Facets keep this component mounted. Back must recover the exact entry just as a remount would.
      history: persisted(),
      checkpoint: typeof stored()?.checkpoint === 'string' ? stored().checkpoint : undefined,
      ...(destination?.cursor !== undefined && destination.cursor === cursor ? { attemptedFrom: null } : {}),
    };
  } else if (visit.current.cursor !== cursor || visit.current.entry !== entry) {
    const transition = pending.current;
    // Browser traversal uses the entry being entered. An activated transition carries the same admitted list.
    visit.current = {
      ...visit.current,
      entry,
      cursor,
      attemptedFrom: transition?.request === request && transition.to === cursor ? transition.from : undefined,
      history: readWindow || activated ? visit.current.history : persisted(),
    };
    if (transition && transition.to !== cursor) {
      pending.current = undefined;
      focus.current.retire();
    }
  }
  const current = visit.current;
  const readerCurrent = () => {
    const now = admission.read();
    return now.subject === reader.subject && now.viewer === reader.viewer && now.observation === reader.observation;
  };
  const authoritative = address.isCurrent() && readerCurrent() && isCurrent();
  const fresh = !readWindow || readWindow.root !== current.root;
  // A router can mount the pending destination before the browser has traversed to
  // its entry. Recheck that exact entry before the first successful read overwrites it.
  if (ready && authoritative && enabled && historyEnabled && !pending.current && !current.history.windows.length) {
    const saved = stored();
    if (saved && (!checkpoint || !saved.checkpoint || checkpoint === saved.checkpoint)) {
      current.history = persisted(saved);
      if (typeof saved.checkpoint === 'string') current.checkpoint = saved.checkpoint;
    }
  }
  if (fresh && checkpoint && current.checkpoint && checkpoint !== current.checkpoint) {
    current.history = emptySearchWindows(firstHref);
    current.preparing = undefined;
    current.attemptedFrom = undefined;
    pending.current = undefined;
    focus.current.retire();
  }
  if (fresh && checkpoint) current.checkpoint = checkpoint;
  current.root = readWindow?.root;
  if (preparing && cursor && !seenCursor(current.preparing, cursor)) {
    current.preparing = rememberCursor(current.preparing, cursor);
  }
  if (ready && authoritative && enabled && historyEnabled) {
    if (!readWindow || !current.history.windows.length || pending.current)
      current.history = admitSearchWindow(
        current.history,
        requestedCursor,
        pending.current?.from ?? current.attemptedFrom,
      );
    current.attemptedFrom = undefined;
    current.preparing = undefined;
  }
  const admittedPosition = searchWindowPosition(current.history, requestedCursor);
  const position = {
    ...admittedPosition,
    previous:
      admittedPosition.previous ??
      (recoverable && admittedPosition.index < 0 && current.attemptedFrom !== undefined
        ? current.history.windows.find((entry) => entry.cursor === current.attemptedFrom)
        : undefined),
  };

  useLayoutEffect(() => {
    if (!enabled || !settled || !authoritative) return;
    const transition = pending.current;
    if (transition?.request === request && transition.to === cursor) {
      pending.current = undefined;
      setBusy(false);
      focus.current?.settle(request, cursor, navigationRef.current, regionRef.current);
    } else if (!transition) setBusy(false);
    if (ready) persist();
  }, [request, entry, cursor, ready, settled, enabled, authoritative, checkpoint, current.history]);

  function persist() {
    if (!historyEnabled || typeof window === 'undefined') return;
    // The router subscribes to its instance-level wrapper. This state-only write keeps the current entry
    // and its scroll/navigation keys without loading the same Search address again.
    window.History.prototype.replaceState.call(
      window.history,
      {
        ...window.history.state,
        [SEARCH_WINDOW_STATE]: { request, entry, checkpoint: current.checkpoint, history: current.history },
      },
      '',
    );
  }
  useEffect(() => {
    if (changedOwner) setBusy(false);
  }, [request]);
  useEffect(
    () => () => {
      focus.current?.retire();
      pending.current = undefined;
    },
    [],
  );
  useEffect(() => {
    if (!router || !enabled) return;
    return router.subscribe('onBeforeNavigate', ({ toLocation }) => {
      const locationHref = toLocation.publicHref;
      const target = pending.current;
      const expected = target ? href(target.to ?? undefined) : undefined;
      // Every unactivated navigation, including opening a result, retires focus immediately.
      const sameVisit = expected && locationHref.split('#')[0] === expected.split('#')[0];
      if (!sameVisit) {
        rememberSearchDestination({
          href: href(cursor ?? undefined),
          locale,
          reader: session,
          ...(cursor === null ? {} : { cursor }),
        });
        pending.current = undefined;
        focus.current?.retire();
        setBusy(false);
      }
    });
  }, [router, enabled, request, cursor, locale, session]);

  function activate(event: React.MouseEvent<HTMLAnchorElement>, target: string | undefined, action: string) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (!router) return; // The exact address remains a native link before hydration.
    event.preventDefault();
    if (!enabled || pending.current || !address.isCurrent() || !readerCurrent() || !isCurrent()) return;
    if ((target ?? null) === cursor && action !== 'retry' && action !== 'first') return;
    if (action === 'first') {
      forgetSearchPosition(router);
      current.history = emptySearchWindows(firstHref);
      current.preparing = undefined;
      current.attemptedFrom = undefined;
      persist();
    }
    if (action === 'first' && readWindow?.restart) {
      regionRef.current?.focus({ preventScroll: true });
      readWindow.restart();
      return;
    }
    const to = target ?? null;
    focus.current?.capture(request, to, action, event.currentTarget);
    const from = searchWindowPosition(current.history, requestedCursor).current ? cursor : current.attemptedFrom;
    const transition = { request, from, to, action };
    pending.current = transition;
    current.attemptedFrom = from;
    setBusy(true);
    void router.navigate({ href: href(target) }).then(
      () => {
        // Successful results settle in the layout effect. Route errors may resolve without that render.
        if (pending.current !== transition) return;
        if (readerCurrent() && !router.state.matches.some((match) => match.status === 'error')) return;
        pending.current = undefined;
        setBusy(false);
        focus.current?.retire();
      },
      () => {
        if (pending.current !== transition) return;
        pending.current = undefined;
        setBusy(false);
        focus.current?.retire();
      },
    );
  }
  function followResult(
    event: React.MouseEvent<HTMLElement>,
    navigate: (href: string) => void = (href) => {
      if (router) void router.navigate({ href });
    },
  ) {
    if (
      !router ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !(event.target instanceof Element)
    )
      return;
    const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
    const href = anchor?.getAttribute('href');
    if (
      !anchor ||
      !href ||
      href.startsWith('#') ||
      (anchor.target && anchor.target.toLowerCase() !== '_self') ||
      anchor.hasAttribute('download') ||
      anchor.relList.contains('external')
    )
      return;
    const url = new URL(anchor.href);
    if (url.origin !== anchor.ownerDocument.location.origin || !['http:', 'https:'].includes(url.protocol)) return;
    const [, params, route] = router.getMatchedRoutes(deLocalizeUrl(url).pathname);
    if ((!route?.options.component && !route?.options.loader && !route?.options.beforeLoad) || params['**']) return;
    const destination = `${url.pathname}${url.search}${url.hash}`;
    // Touch activation can leave focus on the previous control. Keyboard activation must own the link.
    if (event.detail > 0 || anchor.ownerDocument.activeElement === anchor) captureResult(anchor);
    event.preventDefault();
    navigate(destination);
  }
  function captureResult(anchor: HTMLAnchorElement) {
    if (!router || !resultReturn || !enabled || !ready || !historyEnabled || !session) return;
    if (!address.isCurrent() || !readerCurrent() || !isCurrent()) return;
    captureSearchResultReturn(
      router,
      resultOwner,
      cursor,
      locale,
      anchor,
      JSON.stringify([locale, reader.subject, reader.observation?.id]),
      regionRef.current,
    );
  }
  return {
    firstHref,
    href,
    readWindow,
    router,
    cursor: requestedCursor,
    request,
    entry,
    ready,
    authoritative: enabled && authoritative,
    current: () => enabled && address.isCurrent() && readerCurrent() && isCurrent(),
    restore:
      router && resultReturn && enabled && authoritative
        ? searchResultNeighbors(router, resultOwner, cursor)
        : undefined,
    settleResult() {
      if (router && resultReturn && enabled && authoritative)
        settleSearchResultReturn(router, resultOwner, cursor, locale, settled, regionRef.current, ready);
    },
    replace(target: string | undefined, checkpoint: string) {
      current.history = admitSearchWindow(emptySearchWindows(firstHref), target);
      current.checkpoint = checkpoint;
      persist();
    },
    admit(target: string | undefined, from: string | undefined) {
      if (!enabled || !authoritative || !historyEnabled) return;
      current.history = admitSearchWindow(current.history, target, from ?? null);
      persist();
    },
    previous: (target: string | undefined) => searchWindowPosition(current.history, target).previous,
    history: current.history,
    position,
    busy,
    navigationRef,
    regionRef,
    activate,
    followResult,
    captureResult,
    nextAllowed: (next: string | null | undefined, from: string | undefined = requestedCursor) =>
      historyEnabled &&
      !!next &&
      href(next).length <= SEARCH_ADDRESS_LIMIT &&
      ((preparing && next === cursor) ||
        (searchWindowNextAllowed(current.history, from, next) && !seenCursor(current.preparing, next))),
  };
}
export type SearchWindowNavigation<Page = SearchPageData> = ReturnType<typeof useSearchWindow<Page>>;
