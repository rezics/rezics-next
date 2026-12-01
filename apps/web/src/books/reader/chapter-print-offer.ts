import * as v from 'valibot';
import type { Locale } from '../../paraglide/runtime.js';
import { parseSearch } from '../../router-search';
import { hostedBookHref, hostedBookVisitSchema } from './address';
import { hostedId } from './native-api';
import { sameSelection, type BookAddress, type BookSelection } from './source';

export const chapterPrintPath = '/api/book-chapter-print';

const offerSchema = v.strictObject({
  href: v.pipe(v.string(), v.minLength(1), v.maxLength(1024)),
  authorId: hostedId,
  publicationTitle: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(512)),
  byline: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(256)),
});

export type ChapterPrintBinding = { HOSTED_BOOK_PRINT_OFFER?: string };

export function chapterPrintOffer(raw: string | undefined) {
  if (!raw || raw.length > 4096) return;
  try {
    const offer = v.parse(offerSchema, JSON.parse(raw));
    const address = new URL(offer.href, 'https://book-print.invalid');
    const [, locale, , catalogueId] = address.pathname.split('/');
    const parsed = v.parse(hostedBookVisitSchema, { catalogueId, locale, search: parseSearch(address.search) });
    const { view, release, occurrence, bodyPost, bodyRevision, bodySha256, bodyLanguage } = parsed.search;
    if (view !== 'chapter' || !release || !occurrence || !bodyPost || !bodyRevision || !bodySha256) return;
    const href = hostedBookHref(parsed.catalogueId, parsed.locale, {
      view,
      release,
      occurrence,
      bodyPost,
      bodyRevision,
      bodySha256,
      ...(bodyLanguage ? { bodyLanguage } : {}),
    });
    if (offer.href !== href) return;
    const selection: BookSelection = {
      occurrenceId: occurrence,
      body: { postId: bodyPost, revisionId: bodyRevision, sha256: bodySha256 },
      ...(bodyLanguage ? { bodyLanguage } : {}),
    };
    return { ...offer, catalogueId: parsed.catalogueId, locale: parsed.locale, release, selection };
  } catch {
    return;
  }
}

export function chapterPrintHref(raw: string, address: BookAddress, locale: Locale): string | undefined {
  if (address.kind !== 'chapter') return;
  const offer = chapterPrintOffer(raw);
  if (
    offer &&
    offer.locale === locale &&
    offer.catalogueId === address.publication.id &&
    offer.release === address.publication.releaseRevisionId &&
    sameSelection(address.selection, offer.selection)
  )
    return `${chapterPrintPath}?${new URLSearchParams({ href: offer.href })}`;
}
