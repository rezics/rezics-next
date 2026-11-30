import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import { locales, type Locale } from '../../paraglide/runtime.js';
import { hostedId } from './native-api';

export const hostedEpubPath = '/api/book-epub';

const selectionSchema = v.strictObject({ catalogueId: hostedId, release: hostedId, locale: v.picklist(locales) });
const offerSchema = v.strictObject({
  catalogueId: hostedId,
  release: hostedId,
  authorId: hostedId,
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(512)),
  language: v.pipe(
    v.string(),
    v.check((value) => canonicalLanguageKey(value) === value),
  ),
});

export type HostedEpubOffer = v.InferOutput<typeof offerSchema>;
export type HostedEpubSelection = v.InferOutput<typeof selectionSchema>;
export type HostedEpubBinding = { HOSTED_BOOK_EPUB_OFFER?: string };

export function hostedEpubOffer(
  binding: HostedEpubBinding,
  selection: Pick<HostedEpubSelection, 'catalogueId' | 'release'>,
): HostedEpubOffer | null {
  const raw = binding.HOSTED_BOOK_EPUB_OFFER;
  if (!raw || raw.length > 4096) return null;
  try {
    const offer = v.parse(offerSchema, JSON.parse(raw));
    return offer.catalogueId === selection.catalogueId && offer.release === selection.release ? offer : null;
  } catch {
    return null;
  }
}

export function hostedEpubSelection(url: URL): HostedEpubSelection | null {
  const search = url.searchParams;
  if (search.size !== 3) return null;
  const selected = v.safeParse(selectionSchema, {
    catalogueId: search.get('catalogueId'),
    release: search.get('release'),
    locale: search.get('locale'),
  });
  return selected.success ? selected.output : null;
}

export function hostedEpubHref(offer: HostedEpubOffer, locale: Locale): string {
  const query = new URLSearchParams({ catalogueId: offer.catalogueId, release: offer.release, locale });
  return `${hostedEpubPath}?${query}`;
}
