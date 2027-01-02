import { QueryClientContext } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useContext, useLayoutEffect, type MouseEvent, type RefObject } from 'react';
import { readerSessionSource, type ReaderSessionSource } from '../../reader/lifetime';
import { bookPreferenceFromSearch, chapterVisit, exactChapter, hostedBookAddressHref } from './address';
import { bookCatalogueReturn, withBookCatalogueReturn } from './catalogue-navigation';
import { sameBookLanguagePreference } from './languages';
import type { ReaderPassagePosition } from './checkpoint-position';
import { sameBookAddress, type BookChapterPage } from './source';

type Position = NonNullable<ReturnType<ReaderPassagePosition['capture']>>;
type ChapterReturn = {
  cancel: () => void;
  explicit: (href: string) => void;
  read: (href: string, work: string, reader: ReaderSessionSource) => string | undefined;
  take: (page: BookChapterPage, locale: string, session: ReaderSessionSource) => Position | undefined;
};

const returns = new WeakMap<AnyRouter, ChapterReturn>();

const lifetime = 30 * 60 * 1000;

/** Only an ordinary Read activation may change its chapter. A copied link still opens the published entry. */
export function readInVisit(router: AnyRouter, work: string, reader: ReaderSessionSource, href: string) {
  return returns.get(router)?.read(href, work, reader) ?? href;
}

/** Keep one admitted block per tab. Neither the body nor the block travels in history or a link. */
function remember(
  router: AnyRouter,
  session: ReaderSessionSource,
  locale: string,
  { address, language }: BookChapterPage,
  block: Position,
  destination: string | undefined,
  subject: string | null | undefined,
) {
  returns.get(router)?.cancel();
  const location = router.state.resolvedLocation;
  const key = location?.state.__TSR_key;
  if (!key || location?.hash || window.location.hash || key !== router.history.location.state.__TSR_key) return;
  const viewer = session.read();
  if (viewer?.state !== 'signed-in' && viewer?.state !== 'signed-out') return;
  const generation = session.snapshot();
  const target = destination && new URL(destination, window.location.origin).href;
  const ordinary = subject !== undefined;
  const until = Date.now() + lifetime;
  let away: string | undefined;
  let arrival: string | undefined;
  let explicit: string | undefined;
  const input = new AbortController();
  const cancel = () => {
    returns.delete(router);
    clearTimeout(expiry);
    stopRoute();
    stopSession();
    input.abort();
  };
  const expiry = window.setTimeout(cancel, lifetime);
  const stopSession = session.subscribe(cancel);
  window.addEventListener('pagehide', cancel, { signal: input.signal });
  const stopRoute = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
    const next = toLocation.state.__TSR_key;
    if (arrival || !next || Date.now() >= until || (!ordinary && toLocation.hash)) return cancel();
    if (!away) {
      if (
        fromLocation?.state.__TSR_key !== key ||
        (target && new URL(toLocation.publicHref, window.location.origin).href !== target)
      )
        return cancel();
      away = next;
      return;
    }
    if (!ordinary && fromLocation?.state.__TSR_key !== away) return cancel();
    if (next !== key && toLocation.publicHref !== explicit) {
      // A different chapter selection supersedes the tab's place. Other pages are just a detour.
      if (!ordinary || /^\/[^/]+\/books\/[^/]+\/read$/.test(toLocation.pathname)) return cancel();
      explicit = undefined;
      return;
    }
    if (toLocation.hash) return cancel();
    arrival = next;
    // Reader input can precede both the route response and the first frame of the chapter.
    for (const event of ['wheel', 'pointerdown', 'touchstart', 'keydown'])
      window.addEventListener(event, cancel, { capture: true, passive: true, signal: input.signal });
    window.addEventListener(
      'scroll',
      () => {
        // The router itself resets the window to the top on navigation.
        if (window.scrollX || window.scrollY) cancel();
      },
      { signal: input.signal },
    );
  });
  returns.set(router, {
    cancel,
    explicit: (href) => {
      explicit = href;
    },
    read(href, work, reader) {
      if (
        !away ||
        arrival ||
        work !== subject ||
        session !== reader ||
        generation !== reader.snapshot() ||
        Date.now() >= until
      )
        return;
      const visit = chapterVisit(href);
      if (!visit || visit.locale !== locale || visit.catalogueId !== address.publication.id) return;
      const { search } = visit;
      const first = exactChapter(search);
      if (
        !first ||
        search.start ||
        search.subject !== subject ||
        search.release !== address.publication.releaseRevisionId ||
        first.selection.bodyLanguage !== address.selection.bodyLanguage ||
        !sameBookLanguagePreference(bookPreferenceFromSearch(search), address.languagePreference)
      )
        return;
      explicit = withBookCatalogueReturn(
        hostedBookAddressHref(address, visit.locale, null, work, search.workReturn),
        bookCatalogueReturn(search),
      );
      return explicit;
    },
    take(page, readingLocale, readerSession) {
      if (!arrival || router.history.location.state.__TSR_key !== arrival) return;
      cancel();
      if (
        Date.now() < until &&
        readerSession === session &&
        session.snapshot() === generation &&
        locale === readingLocale &&
        !window.location.hash &&
        language === page.language &&
        sameBookAddress(address, page.address)
      )
        return block;
    },
  });
}

function ordinary(event: MouseEvent, link: HTMLAnchorElement) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    (!link.target || link.target === '_self') &&
    !link.hasAttribute('download')
  );
}

export function followOpeningReturn(router: AnyRouter | undefined, event: MouseEvent<HTMLAnchorElement>) {
  const href = event.currentTarget.getAttribute('href');
  if (!router || !href || !ordinary(event, event.currentTarget)) return;
  event.preventDefault();
  returns.get(router)?.explicit(href);
  void router.navigate({ href });
}

export function useChapterReturn(
  page: BookChapterPage | null,
  locale: string,
  root: RefObject<HTMLElement | null>,
  position: ReaderPassagePosition,
  current: () => boolean,
  ordinarySubject: string | null | undefined,
) {
  const router = useRouter({ warn: false });
  const session = readerSessionSource(useContext(QueryClientContext));
  const controls = () => root.current?.querySelector<HTMLElement>('[data-slot="reading-position"]') ?? null;
  useLayoutEffect(() => {
    if (!router || !page || !current()) return;
    const block = returns.get(router)?.take(page, locale, session);
    if (block) position.reveal(block, controls());
  }, [router, session, page, locale, position, current]);

  useLayoutEffect(() => {
    if (!router || ordinarySubject === undefined || !page?.address.publication.releaseRevisionId || !current()) return;
    // Sample after movement settles and before a link leaves. By onBeforeNavigate the old visit has retired.
    const capture = () => {
      if (!current() || window.location.hash || document.visibilityState === 'hidden') return;
      const block = position.capture(controls());
      if (block?.blockId && block.blockId.length <= 128)
        remember(router, session, locale, page, block, undefined, ordinarySubject);
    };
    let idle = window.setTimeout(capture, 200);
    const discard = () => window.clearTimeout(idle);
    const moved = () => {
      window.clearTimeout(idle);
      idle = window.setTimeout(capture, 200);
    };
    const leaving = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('a[href]')) capture();
    };
    window.addEventListener('pagehide', discard);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('click', leaving, true);
    return () => {
      discard();
      window.removeEventListener('pagehide', discard);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('click', leaving, true);
    };
  }, [router, session, page, locale, position, current, ordinarySubject]);

  function leave(href: string) {
    if (!router || !page?.address.publication.releaseRevisionId || !current() || window.location.hash) return;
    const block = position.capture(controls());
    if (block?.blockId && block.blockId.length <= 128 && position.hasAnchor(block))
      remember(router, session, locale, page, block, href, ordinarySubject);
  }
  function followReference(event: MouseEvent<HTMLElement>) {
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    const href = link?.getAttribute('href');
    if (!router || !link || !href?.startsWith(`/${locale}/subjects/`) || !ordinary(event, link) || window.location.hash)
      return;
    event.preventDefault();
    if (!current()) return;
    leave(href);
    void router.navigate({ href });
  }
  return { leave, followReference };
}
