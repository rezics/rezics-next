import * as v from 'valibot';
import type { Locale } from '../../paraglide/runtime.js';
import { parseCanonicalChapterHref } from './address';
import { hostedId } from './native-api';
import { sameSelection, type BookAddress } from './source';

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
    const chapter = parseCanonicalChapterHref(offer.href);
    if (!chapter) return;
    const {
      input: { catalogueId, locale },
      release,
      selection,
    } = chapter;
    return { ...offer, catalogueId, locale, release, selection };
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
