import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/release-contract';
import { discoverySearchHref } from '../../search/search-params';
import type { LegacySearchPage } from '../../search/discovery';

/** Exact released identities. An Edition is never silently replaced by its work. */
export const bookCatalogueTypes = BOOK_CATALOGUE_TYPES;
export type BookCatalogueType = (typeof bookCatalogueTypes)[number];
export const bookPreviewTypes = ['schema:Book', 'schema:BookSeries'] as const satisfies readonly BookCatalogueType[];
export const bookPreviewLimit = 6;
export type BookPreviewShelf = { type: (typeof bookPreviewTypes)[number] } & (
  | { state: 'ready'; subjects: Pick<LegacySearchPage['subjects'][number], 'id' | 'type' | 'labels' | 'summary'>[] }
  | { state: 'unavailable' }
);

export type BookCatalogueChoice = {
  type: BookCatalogueType;
  state: 'ready' | 'missing' | 'unavailable';
  label?: string;
  language?: string | null;
  description?: string | null;
  descriptionLanguage?: string | null;
};

type SummaryRead =
  | { ok: false; reason: 'missing' | 'unavailable' }
  | {
      ok: true;
      summary: {
        label: string;
        language: string | null;
        description: string | null;
        descriptionLanguage: string | null;
      };
    };

/** Finite released metadata only. The destination applications own their page requests. */
export async function readBookCatalogue<Locale extends string>(
  locale: Locale,
  readSummaries: (types: readonly BookCatalogueType[], locale: string) => Promise<SummaryRead[]>,
): Promise<{ locale: Locale; choices: BookCatalogueChoice[] }> {
  const results = await readSummaries(bookCatalogueTypes, locale);
  const choices = bookCatalogueTypes.map((type, i): BookCatalogueChoice => {
    const result = results[i];
    if (!result) return { type, state: 'unavailable' };
    if (!result.ok) return { type, state: result.reason };
    const { label, language, description, descriptionLanguage } = result.summary;
    return { type, state: 'ready', label, language, description, descriptionLanguage };
  });
  return { locale, choices };
}

/** Search owns query admission, filtering, native pagination and result rendering. */
export function bookDiscoveryHref(locale: string, type: BookCatalogueType): string {
  return discoverySearchHref(locale, {
    query: '',
    type,
    facets: {},
    cursor: undefined,
    sort: undefined,
  });
}
