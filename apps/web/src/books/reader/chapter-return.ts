import { QueryClientContext } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useContext, useLayoutEffect, type MouseEvent, type RefObject } from 'react';
import { readerSessionSource, type ReaderSessionSource } from '../../reader/lifetime';
import type { ReaderPassagePosition } from './checkpoint-position';
import { sameBookAddress, type BookChapterPage } from './source';

type Position = NonNullable<ReturnType<ReaderPassagePosition['capture']>>;
type ChapterReturn = {
  cancel: () => void;
  explicit: (href: string) => void;
  take: (page: BookChapterPage, locale: string, session: ReaderSessionSource) => Position | undefined;
};

const returns = new WeakMap<AnyRouter, ChapterReturn>();

/** Keep one block for one direct trip. Neither the body nor the block travels in history or a link. */
function remember(
  router: AnyRouter,
  session: ReaderSessionSource,
  locale: string,
  { address, language }: BookChapterPage,
  block: Position,
  destination: string,
) {
  returns.get(router)?.cancel();
  const location = router.state.resolvedLocation;
  const key = location?.state.__TSR_key;
  if (!key || location?.hash || window.location.hash || key !== router.history.location.state.__TSR_key) return;
  const viewer = session.read();
  if (viewer?.state !== 'signed-in' && viewer?.state !== 'signed-out') return;
  const generation = session.snapshot();
  const target = new URL(destination, window.location.origin).href;
  let away: string | undefined;
  let arrival: string | undefined;
  let explicit: string | undefined;
  const input = new AbortController();
  const cancel = () => {
    returns.delete(router);
    stopRoute();
    stopSession();
    input.abort();
  };
  const stopSession = session.subscribe(cancel);
  window.addEventListener('pagehide', cancel, { signal: input.signal });
  const stopRoute = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
    const next = toLocation.state.__TSR_key;
    if (arrival || !next || toLocation.hash) return cancel();
    if (!away) {
      if (
        fromLocation?.state.__TSR_key !== key ||
        new URL(toLocation.publicHref, window.location.origin).href !== target
      )
        return cancel();
      away = next;
      return;
    }
    if (fromLocation?.state.__TSR_key !== away || (next !== key && toLocation.publicHref !== explicit))
      return cancel();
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
    take(page, readingLocale, readerSession) {
      if (!arrival || router.history.location.state.__TSR_key !== arrival) return;
      cancel();
      if (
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
) {
  const router = useRouter({ warn: false });
  const session = readerSessionSource(useContext(QueryClientContext));
  const controls = () => root.current?.querySelector<HTMLElement>('[data-slot="reading-position"]') ?? null;
  useLayoutEffect(() => {
    if (!router || !page || !current()) return;
    const block = returns.get(router)?.take(page, locale, session);
    if (block) position.reveal(block, controls());
  }, [router, session, page, locale, position, current]);

  function leave(href: string) {
    if (!router || !page?.address.publication.releaseRevisionId || !current() || window.location.hash) return;
    const block = position.capture(controls());
    if (block?.blockId && block.blockId.length <= 128 && position.hasAnchor(block))
      remember(router, session, locale, page, block, href);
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
