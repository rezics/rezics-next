import { literaryReaderType } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { isMangaReaderType } from '../../features/catalogue/manga-reader/types';

/** Only an intentional open resolves private chapter metadata. Lists never fetch it row by row. */
export function bookReadLink(
  details: string,
  subject: { type: string; types?: readonly string[] | undefined },
  locale: Locale,
) {
  return literaryReaderType(subject.type, subject.types) || isMangaReaderType(subject.type)
    ? { href: `${details}?open=read`, label: m.literary_edition_check_selected({}, { locale }) }
    : undefined;
}

export const editionReadingFragment = '#edition-reading';
export const chapterRecordFragment = '#chapter-record';
export const bookContentsFragment = '#book-contents';
export const bookContentsChaptersFragment = '#book-contents-chapters';
