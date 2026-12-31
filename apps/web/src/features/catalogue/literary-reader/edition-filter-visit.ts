import type { CoverSummary } from '@rezics/ui/cover';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { browserSessionOwner } from '../../../session/browser-state';
import { rememberHistoryReturnTarget, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import type { EditionSelection } from '../edition-filters';
import {
  editionBookmark,
  readEditionBookmark,
  type EditionChoices,
  type EditionOpener,
  type EditionPick,
  type EditionSearch,
} from './edition-history';

export { comparisonLimit, type EditionPick, type EditionSearch } from './edition-history';

type Visit = {
  preparingReader: boolean;
  scope: string;
  cursor?: string | undefined;
  focus?: string | undefined;
  work: string;
  node: string;
  address: string;
  facets: readonly string[] | undefined;
  account: string | null | undefined;
  current(): boolean;
};
type Handoff = EditionChoices & {
  previews?: Map<string, CoverSummary>;
  arrivalKey?: string;
  destination: string;
  skipEntry?: string | undefined;
};

// Explicit page turns and Change editions can arrive at a new history entry.
const pending = new WeakMap<AnyRouter, Handoff>();
// A memory router or a document without writable history still has one same-document return.
const bookmarks = new WeakMap<AnyRouter, { entry: string; revision: number; raw: string | undefined }>();
const slot = 'rezicsEditionReturn';

export function ordinaryLink(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
    return false;
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
  return (
    !!link &&
    (!link.target || link.target === '_self') &&
    !link.hasAttribute('download') &&
    !link.relList.contains('external') &&
    link.origin === link.ownerDocument.location.origin
  );
}

function stored(router: AnyRouter, entry: string): unknown {
  const recent = bookmarks.get(router);
  if (recent?.entry === entry)
    return recent.revision === browserSessionOwner.getSnapshot().revision ? recent.raw : undefined;
  try {
    const state = window.history.state;
    if (state?.__TSR_key === entry) return state[slot];
  } catch {
    // Some hosts allow navigation without exposing the entry's stored state.
  }
}

function resting(document: Document, target: EventTarget | null) {
  return (
    !target ||
    target === document.body ||
    target === document.documentElement ||
    target === document.getElementById('main-content')
  );
}

export function useEditionFilterVisit(visit: Visit | undefined) {
  const router = useRouter({ warn: false });
  const destination = (cursor?: string, focus?: string) =>
    JSON.stringify([
      browserSessionOwner.getSnapshot().revision,
      visit?.account !== undefined,
      visit?.account,
      visit?.scope,
      cursor,
      focus,
    ]);
  const [location] = useState(() => router?.state.location);
  const entry = location?.state.__TSR_key;
  const owner =
    entry && visit && visit.account !== undefined
      ? JSON.stringify([entry, location?.publicHref, visit.account, visit.scope, visit.cursor])
      : undefined;
  const current = () =>
    !!router &&
    !!entry &&
    visit?.current() &&
    router.history.location.state.__TSR_key === entry &&
    router.history.location.href === location?.publicHref;
  const [explicit] = useState(() => {
    if (!router || !visit) return;
    const saved = pending.get(router);
    if (saved?.arrivalKey && saved.arrivalKey !== entry) return;
    if (saved?.skipEntry && saved.skipEntry === entry) return;
    return saved?.destination === destination(visit.cursor, visit.focus) ? saved : undefined;
  });
  const [back] = useState(() => {
    if (!explicit && router && visit && entry && owner && current())
      return readEditionBookmark(stored(router, entry), owner, visit);
  });
  const arrival = explicit ?? back;
  const [search, setSearch] = useState<EditionSearch>(arrival?.search ?? {});
  const [picks, setPicks] = useState<EditionPick[]>(arrival?.picks ?? []);
  // A native page turn can carry the selected, already visible thumbnails to this same reader.
  // This map never enters history, bookmark data, a detail link or the evidence used in comparison.
  const previews = useState(() => explicit?.previews ?? new Map<string, CoverSummary>());
  const preparingReader = visit?.preparingReader;
  useEffect(() => {
    if (!router || preparingReader === undefined) return;
    const saved = pending.get(router);
    if (!saved) return;
    // The Work can mount with default preferences before the reader's actual settings.
    // Give that second mount the same exact check, only on this arrival.
    if (!arrival && preparingReader && entry && (!saved.arrivalKey || saved.arrivalKey === entry)) {
      saved.arrivalKey = entry;
    } else pending.delete(router);
  }, [arrival, entry, preparingReader, router]);

  function rememberBack(opener: EditionOpener, selection?: EditionSelection, element?: HTMLElement | null) {
    if (!router || !owner || !entry || !current()) return;
    const native = typeof opener !== 'string' && opener.statement !== null;
    const raw = editionBookmark(
      owner,
      { selection, picks, search: native ? undefined : search },
      opener,
      element?.getBoundingClientRect().top,
    );
    pending.delete(router);
    bookmarks.set(router, { entry, revision: browserSessionOwner.getSnapshot().revision, raw });
    rememberHistoryReturnTarget(router, 'book-directory', 'edition', owner, element ?? undefined);
    try {
      // A state-only write preserves the router and scroll keys without loading this Work a second time.
      const state = window.history.state;
      if (state?.__TSR_key === entry)
        window.History.prototype.replaceState.call(window.history, { ...state, [slot]: raw }, '');
    } catch {
      // The in-document return remains available.
    }
  }

  const finished = useRef(false);
  useLayoutEffect(() => {
    if (!back || finished.current) return;
    const cancel = () => {
      finished.current = true;
    };
    const focus = (event: FocusEvent) => {
      if (!resting(document, event.target)) cancel();
    };
    document.addEventListener('focusin', focus, true);
    document.addEventListener('keydown', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('wheel', cancel, { capture: true, passive: true });
    return () => {
      document.removeEventListener('focusin', focus, true);
      document.removeEventListener('keydown', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('wheel', cancel, true);
    };
  }, [back]);

  function restore(element: HTMLElement | null) {
    if (!router || !back || !current() || !element?.isConnected || finished.current) return;
    if (element.closest('[hidden], [inert], [aria-hidden="true"]')) return;
    finished.current = true;
    // In a running shell, also respect movement before the returning Work mounted.
    if (restoreHistoryReturnFocus(router, 'book-directory', element, owner, () => element)) return;
    const document = element.ownerDocument;
    if (!resting(document, document.activeElement)) return;
    element.focus({ preventScroll: true });
    if (element !== document.activeElement) return;
    if (back.top !== undefined)
      document.defaultView?.scrollBy({ top: element.getBoundingClientRect().top - back.top, behavior: 'instant' });
    else element.scrollIntoView({ block: 'nearest' });
  }

  function carry(
    href: string,
    selection?: EditionSelection,
    { search, skipEntry, turning }: { search?: EditionSearch; skipEntry?: string | undefined; turning?: boolean } = {},
  ) {
    if (!router || !visit?.current()) return;
    const params = new URL(href, 'https://rezics.invalid').searchParams;
    pending.set(router, {
      destination: destination(params.get('cursor') ?? undefined, params.get('focus') ?? undefined),
      skipEntry,
      ...(turning &&
        visit.account !== undefined && {
          previews: new Map(
            [...previews[0]].filter(([id, cover]) => !cover.withheld && picks.some((pick) => pick.id === id)),
          ),
        }),
      picks,
      selection,
      // A link back to an exact native statement must reveal it, even after comparing across streams.
      search: params.get('focus') ? undefined : search,
    });
  }

  const next =
    router && visit
      ? (href: string, selection?: EditionSelection) => {
          carry(href, selection, { turning: true });
          void router.navigate({ href });
        }
      : undefined;

  return {
    initial: arrival?.selection,
    returning: !!back,
    search,
    setSearch,
    picks,
    setPicks,
    previews,
    next,
    rememberSearch(element: HTMLElement | null) {
      rememberBack('more', undefined, element);
    },
    restoreSearch(element: HTMLElement | null) {
      if (back?.opener === 'more') restore(element);
    },
    restoreFallback(region: HTMLElement | null) {
      if (back && (typeof back.opener === 'string' || back.opener.statement === null)) restore(region);
    },
    restoreRow(region: HTMLElement | null) {
      const opener = back?.opener;
      if (!region || !opener || typeof opener === 'string' || finished.current) return;
      // A native window can appear while Search admission is still being determined.
      if ((opener.statement !== null) !== (region.dataset.slot === 'literary-window')) return;
      const key = JSON.stringify(opener);
      const target = [...region.querySelectorAll<HTMLAnchorElement>('a[data-edition-return][href]')].find(
        (link) => link.dataset.editionReturn === key,
      );
      restore(target ?? region);
    },
    openRow(
      event: MouseEvent<HTMLAnchorElement>,
      opener: Exclude<EditionOpener, string>,
      selection?: EditionSelection,
    ) {
      const link = event.currentTarget;
      const href = link.getAttribute('href');
      if (!router || !visit || !href?.startsWith('/') || !ordinaryLink(event)) return;
      rememberBack(opener, selection, link);
      // A new Change editions entry needs the same picks. Browser Back uses the original row bookmark.
      const via = new URL(link.href).searchParams.get('via');
      if (via) carry(via, selection, { search, skipEntry: entry });
      event.preventDefault();
      void router.navigate({ href });
    },
    turn(event: MouseEvent<HTMLAnchorElement>, selection?: EditionSelection) {
      if (!next || (!picks.length && !selection) || !ordinaryLink(event)) return;
      const href = event.currentTarget.getAttribute('href');
      if (!href?.startsWith('/')) return;
      // A native page turn carries private criteria and exact picks, never a Search cursor.
      event.preventDefault();
      next(href, selection);
    },
    remember(event: MouseEvent | undefined, returnTo?: string, selection?: EditionSelection) {
      if (event && !ordinaryLink(event)) return;
      if (event?.target instanceof Element && event.target.closest('a[data-edition-return]')) return;
      if (returnTo) carry(returnTo, selection, { search });
      // Chapter links and Cite return to the open comparison with Browser Back.
      else if (router && visit?.current() && entry)
        pending.set(router, {
          arrivalKey: entry,
          destination: destination(visit.cursor, visit.focus),
          picks,
          selection,
          search,
        });
    },
  };
}
