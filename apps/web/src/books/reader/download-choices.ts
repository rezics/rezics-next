import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import { parseCanonicalChapterHref } from './address';
import type { DownloadedChapter } from './download-selection';

/** Compare only admitted metadata. Device update order cannot establish chapter order. */
export function downloadChoices(chapters: DownloadedChapter[], locale: Locale, currentHref?: string) {
  const options = { locale };
  const current = currentHref && parseCanonicalChapterHref(currentHref);
  const rows = chapters.map((chapter) => {
    // readDownloadedChapters has already rejected noncanonical and duplicate addresses.
    const { input, selection, release } = parseCanonicalChapterHref(chapter.href)!;
    const language = selection.bodyLanguage;
    return {
      ...chapter,
      current: chapter.href === currentHref,
      related: !!current && input.catalogueId === current.input.catalogueId && release === current.release,
      language: language ? (languageName(language, locale) ?? language) : m.book_reader_language_unknown({}, options),
      input,
      release,
      selection,
    };
  });
  const titles = identityPeers(
    rows,
    (row) => row.href,
    (row) => [row.publicationTitle, row.chapterTitle, row.language],
  );
  const releases = identityPeers(
    rows,
    (row) => row.release,
    (row) => [row.publicationTitle],
  );
  const choices = rows.map((row) => {
    const pins: string[] = [];
    const versions = releases.get(row.release);
    const version = versions
      ? m.book_reader_offline_version({ id: shortenIdentifier(row.release, versions) }, options)
      : undefined;
    // Eliminate a peer as soon as a displayed fact distinguishes it. The exact href stays untouched.
    let peers = rows.filter(
      (other) => other !== row && other.release === row.release && titles.get(row.href)?.includes(other.href),
    );
    function distinguish(name: string, field: (item: typeof row) => string) {
      const value = field(row);
      const values = peers.map(field);
      if (values.every((other) => other === value)) return;
      pins.push(name + ' ' + shortenIdentifier(value, values));
      peers = peers.filter((peer) => field(peer) === value);
    }
    distinguish(m.book_reader_chapter({}, options), (item) => item.selection.occurrenceId);
    distinguish('bodyLanguage', (item) => item.selection.bodyLanguage ?? '—');
    distinguish('locale', (item) => item.input.locale);
    distinguish('catalogue', (item) => item.input.catalogueId);
    distinguish('source', ({ selection: { body } }) => ('documentId' in body ? 'bodyDocument' : 'bodyPost'));
    distinguish('documentId' in row.selection.body ? 'bodyDocument' : 'bodyPost', ({ selection: { body } }) =>
      'documentId' in body ? body.documentId : body.postId,
    );
    distinguish('bodyRevision', (item) => item.selection.body.revisionId);
    distinguish('bodySha256', (item) => item.selection.body.sha256);
    return { ...row, version, pins };
  });
  return choices.sort((a, b) => Number(b.current) - Number(a.current) || Number(b.related) - Number(a.related));
}
