import type { VideoReference } from '@rezics/document/snapshot';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import type { Author } from './authors';
import type { Row, Source } from './project';
import { renderBibliography, renderCitation, type CitationLabels, type CitationText } from './render';

/** Different printings can have the same title and ISBN. Keep the extent separate from the reader's locator. */
export function editionLength(source: Source, locale: Locale) {
  const count = source.csl?.type === 'book' && source.csl['number-of-pages'];
  return count ? m.cite_editions_pages({ count }, { locale }) : undefined;
}

export {
  authorNames,
  fits,
  formatCsl,
  inputLimit,
  line,
  locationLimit,
  needsAuthors,
  validLocation,
  type BibliographySources,
  type CitationIdentity,
  type CitationText,
} from './render';

export { citationPath } from './address';

function labels(locale: Locale): CitationLabels {
  const o = { locale };
  return {
    authors: m.cite_author_label({}, o),
    location: m.subject_citation_reader({}, o),
    revision: (revision) => m.changes_revision({ revision: String(revision) }, o),
    sources: m.subject_sources({}, o),
  };
}

export function formatCitation(
  source: CitationText,
  location: string,
  locale: string,
  origin: string,
  authors?: Author[],
  video?: VideoReference,
) {
  return renderCitation(source, location, labels(locale as Locale), origin, authors, video);
}

export function formatBibliography(rows: readonly Row[], locale: Locale, origin: string, numbered: boolean) {
  return renderBibliography(rows, labels(locale), origin, numbered);
}
