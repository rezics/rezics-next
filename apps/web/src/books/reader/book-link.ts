import { literaryReaderType } from '@rezics/composition';
import { isMangaReaderType } from '../../features/catalogue/manga-reader/types';

/** Only an intentional open resolves private chapter metadata. Lists never fetch it row by row. */
export function bookReadLink(details: string, subject: { type: string; types?: readonly string[] | undefined }) {
  return literaryReaderType(subject.type, subject.types) || isMangaReaderType(subject.type)
    ? `${details}?open=read`
    : undefined;
}

export const editionReadingFragment = '#edition-reading';
export const chapterRecordFragment = '#chapter-record';
export const bookContentsFragment = '#book-contents';
export const bookContentsChaptersFragment = '#book-contents-chapters';
