import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import { locales, type Locale } from '../../paraglide/runtime.js';
import { hostedId } from './native-api';

export const hostedEpubPath = '/api/book-epub';
export const hostedEpubMediaType = 'application/epub+zip';

const selectionSchema = v.strictObject({
  catalogueId: hostedId,
  release: hostedId,
  locale: v.picklist(locales),
  editionSubjectId: v.exactOptional(hostedId),
});
const offerSchema = v.strictObject({
  catalogueId: hostedId,
  release: hostedId,
  authorId: hostedId,
  editionSubjectId: v.exactOptional(hostedId),
  title: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(512)),
  language: v.pipe(
    v.string(),
    v.check((value) => canonicalLanguageKey(value) === value),
  ),
});

export type HostedEpubOffer = v.InferOutput<typeof offerSchema>;
export type HostedEpubSelection = v.InferOutput<typeof selectionSchema>;
export type HostedEpubBinding = { HOSTED_BOOK_EPUB_OFFER?: string };

export function configuredHostedEpubOffer(binding: HostedEpubBinding): HostedEpubOffer | null {
  const raw = binding.HOSTED_BOOK_EPUB_OFFER;
  if (!raw || raw.length > 4096) return null;
  try {
    return v.parse(offerSchema, JSON.parse(raw));
  } catch {
    return null;
  }
}

export function hostedEpubOffer(
  binding: HostedEpubBinding,
  selection: Pick<HostedEpubSelection, 'catalogueId' | 'release'>,
): HostedEpubOffer | null {
  const offer = configuredHostedEpubOffer(binding);
  return offer?.catalogueId === selection.catalogueId && offer.release === selection.release ? offer : null;
}

export function hostedEpubSelection(url: URL): HostedEpubSelection | null {
  const search = url.searchParams;
  const editionSubjectId = search.get('editionSubjectId');
  if (search.size !== (editionSubjectId === null ? 3 : 4)) return null;
  const selected = v.safeParse(selectionSchema, {
    catalogueId: search.get('catalogueId'),
    release: search.get('release'),
    locale: search.get('locale'),
    ...(editionSubjectId === null ? {} : { editionSubjectId }),
  });
  return selected.success ? selected.output : null;
}

export function hostedEpubHref(offer: HostedEpubOffer, locale: Locale): string {
  const query = new URLSearchParams({ catalogueId: offer.catalogueId, release: offer.release, locale });
  if (offer.editionSubjectId) query.set('editionSubjectId', offer.editionSubjectId);
  return `${hostedEpubPath}?${query}`;
}
