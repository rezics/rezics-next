import type { QueryClient } from '@tanstack/react-query';
import { slug } from '@rezics/definitions/slug';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { bookWorkReturn } from './address';
import { bookContentsChaptersFragment } from './book-link';
import { withBookCatalogueReturn } from './catalogue-navigation';
import { readSubjectBookAction } from './subject-contents-read';

/** Pin the released chapter first. The public work return never carries the opening intent. */
export function readingHref(chapter: string, subjectId: string, locale: Locale, workReturn: string | undefined) {
  const origin = bookWorkReturn(workReturn, locale);
  const href = withBookCatalogueReturn(chapter, { subjectId, cursor: null });
  return origin ? `${href}&workReturn=${encodeURIComponent(origin)}` : href;
}

/** One activation, including a native new tab. Never preload every shelf member's private position. */
export async function openBookFromWork(
  client: QueryClient,
  params: { id: string; slug: string },
  locale: Locale,
  signal: AbortSignal,
) {
  const subjectId = params.id;
  const details = `/${locale}/subjects/${encodeURIComponent(subjectId)}/${slug(params.slug)}`;
  const session = readerSessionSource(client);
  const current = session.read();
  const viewer = current?.state === 'signed-in' ? current.subject : current?.state === 'signed-out' ? null : undefined;
  const generation = session.publicReadSnapshot();
  let changed = false;
  const stop = session.subscribe(() => {
    changed = generation !== session.publicReadSnapshot();
  });
  const resolved = await readSubjectBookAction({
    data: { subjectId, locale, ...(viewer === undefined ? {} : { viewer }) },
    signal,
  })
    .catch(() => null)
    .finally(stop);
  signal.throwIfAborted();
  if (!resolved || changed) return details;
  return resolved.chapter
    ? readingHref(resolved.chapter, subjectId, locale, details)
    : `${details}/contents${bookContentsChaptersFragment}`;
}
