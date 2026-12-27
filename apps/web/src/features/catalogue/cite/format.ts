import { m } from '../../../paraglide/messages.js';
import { baseLocale, type Locale } from '../../../paraglide/runtime.js';
import type { Author } from './authors';
import type { Row } from './project';
import { renderBibliography, renderCitation, type CitationLabels, type CitationText } from './render';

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

/** Edition exports always use the same locale, independent of the reader's interface. */
export function citationPath(id: string, locale: string = baseLocale) {
  return `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(id)}`;
}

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
) {
  return renderCitation(source, location, labels(locale as Locale), origin, authors);
}

export function formatBibliography(rows: readonly Row[], locale: Locale, origin: string, numbered: boolean) {
  return renderBibliography(rows, labels(locale), origin, numbered);
}
