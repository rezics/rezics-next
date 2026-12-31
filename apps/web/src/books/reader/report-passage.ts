import type { AnyRouter } from '@tanstack/react-router';
import type { QuotationSelector } from '../../knowledge/quotation-location';
import type { Locale } from '../../paraglide/runtime.js';
import type { ReaderSessionSource } from '../../reader/lifetime';
import { hostedBookHref, type parseCanonicalChapterHref } from './address';
import type { DevicePassageAddress } from './device-passage-bookmarks';
import { passageBookmarkChapterOf } from './passage-bookmarks';
import { sameSelection, type BookChapterPage } from './source';
import { visiblePassages } from './visible-passages';

export type ReportPosition = { index: number; total: number; quotation?: QuotationSelector };
type Chapter = NonNullable<ReturnType<typeof parseCanonicalChapterHref>>;
type Visit = {
  viewer: string;
  from: 'memo' | 'schedule';
  active: () => boolean;
  stop: () => void;
  go: () => void;
  take: (page: BookChapterPage) => DevicePassageAddress | 'unavailable' | undefined;
};
const visits = new WeakMap<AnyRouter, Visit>();

export function reportPassage(router: AnyRouter | undefined, viewer: string | undefined) {
  const visit = router && visits.get(router);
  return visit && viewer === visit.viewer && visit.active() ? visit : undefined;
}

// Keep the number in this tab for just the accepted push. Neither history entry carries private data.
export async function openReportPassage(
  router: AnyRouter,
  session: ReaderSessionSource,
  viewer: string,
  locale: Locale,
  { input, release, selection }: Chapter,
  { index, total, quotation }: ReportPosition,
  leaving?: (entry: string) => void,
  from: Visit['from'] = 'memo',
) {
  const history = router.history;
  const start = history.location.state;
  const origin = start.__TSR_key;
  const account = session.read();
  if (!origin || account?.state !== 'signed-in' || account.subject !== viewer) return;
  visits.get(router)?.stop();
  const href = hostedBookHref(input.catalogueId, locale, input.search);
  const controller = new AbortController();
  let arrival: string | undefined;
  const jump = new AbortController();
  const expires = Date.now() + 15 * 60_000;
  const active = () => !!arrival && !controller.signal.aborted && history.location.state.__TSR_key === arrival;
  let onArrival: typeof leaving | undefined = leaving;
  const unsubscribe = session.subscribe(stop);
  const navigation = history.subscribe(({ location, action }) => {
    const key = location.state.__TSR_key;
    if (
      arrival ||
      !key ||
      action.type !== 'PUSH' ||
      location.state.__TSR_index !== start.__TSR_index + 1 ||
      location.href !== href
    )
      return stop();
    arrival = key;
    onArrival?.(origin);
    // Release the workspace callback while the chapter remains open.
    onArrival = undefined;
  });
  function stop() {
    if (controller.signal.aborted) return;
    controller.abort();
    jump.abort();
    unsubscribe();
    navigation();
    visits.delete(router);
  }
  window.addEventListener('pagehide', stop, { signal: controller.signal });
  // Interacting with the destination before its body arrives cancels the jump, but preserves Back.
  for (const event of ['wheel', 'pointerdown', 'touchstart', 'keydown'])
    window.addEventListener(event, () => jump.abort(), { capture: true, passive: true, signal: jump.signal });

  visits.set(router, {
    viewer,
    from,
    active,
    stop,
    go() {
      if (active()) history.back();
    },
    take(page) {
      if (!active() || jump.signal.aborted) return;
      jump.abort();
      if (Date.now() >= expires) return 'unavailable';
      const chapter = passageBookmarkChapterOf(page);
      if (
        !chapter ||
        chapter.catalogueId !== input.catalogueId ||
        chapter.publicationRevisionId !== release ||
        !sameSelection(selection, page.address.selection)
      )
        return 'unavailable';
      let count = 0;
      let blockId: string | undefined;
      for (const passage of visiblePassages(page.body.document.doc)) {
        if (++count === index) blockId = passage.id;
      }
      if (count !== total || !blockId) return 'unavailable';
      return { ...chapter, documentPosition: { blockId, offset: 0 }, ...(quotation && { quotation }) };
    },
  });
  try {
    await router.navigate({ href });
  } finally {
    if (!active()) stop();
  }
}
