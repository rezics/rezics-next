import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import type { DirectoryFrameRead } from '../../features/catalogue/type-frame';

/** Exact released identities. An Edition is never silently replaced by its work. */
export const bookCatalogueTypes = BOOK_CATALOGUE_TYPES;
export type BookCatalogueType = (typeof bookCatalogueTypes)[number];

export type BookCatalogueChoice = {
  type: BookCatalogueType;
  state: 'ready' | 'missing' | 'unavailable';
  label?: string;
  language?: string | null;
};

/** Finite released metadata only. The destination applications own their page requests. */
export async function readBookCatalogue<Locale extends string>(
  locale: Locale,
  readFrame: (type: BookCatalogueType, locale: Locale) => Promise<DirectoryFrameRead>,
): Promise<{ locale: Locale; choices: BookCatalogueChoice[] }> {
  const choices = await Promise.all(
    bookCatalogueTypes.map(async (type): Promise<BookCatalogueChoice> => {
      const result = await readFrame(type, locale);
      if (!result.ok) return { type, state: result.reason };
      const { label, language } = result.frame;
      return { type, state: 'ready', label, language };
    }),
  );
  return { locale, choices };
}
