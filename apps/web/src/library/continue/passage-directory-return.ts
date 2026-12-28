import type { AnyRouter } from '@tanstack/react-router';
import { bodySearch, hostedBookHref } from '../../books/reader/address';
import { checkpointBody } from '../../books/reader/checkpoint-api';
import { createPassageReopen } from '../../books/reader/passage-reopen';
import type { PassageBookmarkAddress } from '../../books/reader/passage-bookmarks';
import type { BookChapterPage } from '../../books/reader/source';
import type { Locale } from '../../paraglide/runtime.js';
import type { PageTrail } from '../../search/visited-pages';
import type { RecoveryObserver } from '../application';
import type { ReportDraft } from '../passage-notebook/report';
import type { PracticeReturn } from './study-practice';
import type { ComparisonKey } from './comparison-key';
import type { PassageKey } from './passage-directory-read';

export type DirectoryWindow = { cursor: string | undefined; trail: PageTrail };
export type Comparison = [ComparisonKey] | [ComparisonKey, ComparisonKey];
export type PassageOrigin = {
  window: DirectoryWindow;
  target: PassageKey;
  source: 'directory' | 'study' | 'comparison' | 'memo';
  comparison?: Comparison;
  practice?: PracticeReturn;
  report?: ReportDraft;
};
export type PassageExit = {
  preview: 'passages';
  go(): void;
  cancel(): void;
  take(page: BookChapterPage): PassageBookmarkAddress | undefined;
  saved?: never;
};
type Journey = {
  current(locale: Locale, viewer: string): boolean;
  originKey: string;
  origin: PassageOrigin;
  readerKey?: string;
  exit: PassageExit;
  retire(): void;
};
const visits = new WeakMap<AnyRouter, Journey>();

/** Preserve one directory visit across the exact push to Reader or to an acknowledged memo. */
export async function openLibraryPassage(
  router: AnyRouter,
  observer: RecoveryObserver,
  locale: Locale,
  viewer: string,
  origin: PassageOrigin,
  destination: PassageBookmarkAddress | { openMemo: () => Promise<void> },
) {
  visits.get(router)?.retire();
  const history = router.history;
  const start = history.location;
  const originKey = start.state.__TSR_key;
  if (!originKey || observer.read().subject !== viewer) return false;
  const identity = observer.read().identity;
  const address = 'openMemo' in destination ? undefined : destination;
  const href = address
    ? hostedBookHref(address.catalogueId, locale, {
        view: 'chapter',
        release: address.publicationRevisionId,
        occurrence: address.occurrenceId,
        bodyLanguage: address.bodyLanguage,
        ...bodySearch(checkpointBody(address)),
      })
    : '/' + locale + '/knowledge';
  const passage = createPassageReopen();
  const focus = document.activeElement;
  if (address)
    passage.stage(viewer, address, href, (cancel) => {
      const moved = (event: FocusEvent) => {
        if (
          event.target === focus ||
          (!focus?.isConnected &&
            (event.target === document.body || event.target === document.getElementById('main-content')))
        )
          return;
        cancel();
      };
      document.addEventListener('focusin', moved);
      document.addEventListener('pointerdown', cancel, true);
      window.addEventListener('blur', cancel);
      return () => {
        document.removeEventListener('focusin', moved);
        document.removeEventListener('pointerdown', cancel, true);
        window.removeEventListener('blur', cancel);
      };
    });
  const active = (): boolean => visits.get(router) === visit && observer.read().identity === identity;
  const reader = (): boolean => active() && !!visit.readerKey && history.location.state.__TSR_key === visit.readerKey;
  const visit: Journey = {
    current: (language, account) => locale === language && account === viewer && active(),
    originKey,
    origin,
    exit: {
      preview: 'passages',
      cancel: passage.cancel,
      go() {
        if (reader()) history.back();
      },
      take(page) {
        return reader() ? passage.take(viewer, page) : undefined;
      },
    },
    retire,
  };
  visits.set(router, visit);
  const stopOwner = observer.subscribe(retire);
  const stopHistory = history.subscribe(({ location, action }) => {
    const key = location.state.__TSR_key;
    if (!key || !active()) return retire();
    if (
      !visit.readerKey &&
      action.type === 'PUSH' &&
      location.state.__TSR_index === start.state.__TSR_index + 1 &&
      new URL(location.href, 'https://reader.invalid').href === new URL(href, 'https://reader.invalid').href
    ) {
      visit.readerKey = key;
      return;
    }
    passage.cancel();
    if (visit.readerKey && key === originKey && location.href === start.href) return;
    retire();
  });
  window.addEventListener('pagehide', retire);
  function retire() {
    stopOwner();
    stopHistory();
    window.removeEventListener('pagehide', retire);
    passage.cancel();
    if (visits.get(router) === visit) visits.delete(router);
  }
  try {
    if ('openMemo' in destination) await destination.openMemo();
    else await router.navigate({ href });
    return reader();
  } catch (error) {
    retire();
    throw error;
  } finally {
    // A failed admission must not carry a private jump into Retry or a fresh visit.
    if (!visit.readerKey && active()) retire();
  }
}

export function cancelIncomingPassage(router: AnyRouter) {
  const visit = visits.get(router);
  if (visit?.readerKey && visit.readerKey === router.history.location.state.__TSR_key) visit.exit.cancel();
}

export function passageExit(router: AnyRouter, locale: Locale, viewer: string) {
  const visit = visits.get(router);
  if (
    visit?.origin.source !== 'memo' &&
    visit?.readerKey &&
    visit.readerKey === router.history.location.state.__TSR_key &&
    visit.current(locale, viewer)
  )
    return visit.exit;
}

export function passageOrigin(router: AnyRouter, locale: Locale, viewer: string) {
  const visit = visits.get(router);
  return visit &&
    visit.readerKey &&
    visit.originKey === router.history.location.state.__TSR_key &&
    visit.current(locale, viewer)
    ? visit
    : undefined;
}
