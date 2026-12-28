import type { Release } from '../../subject/definitions';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { libraryStateLabel } from '../profiles';
import { progressView, type ProgressView } from '../activity/progress/progress-label';
import { subjectOf, type LibrarySubject } from '../subject-summary';
import { displayLibraryTitle } from '../title';
import type { ImportLibraryPage } from './read';

/** Parallel to the native rows: identities and occurrence order remain in the original page. */
export type ImportLibraryLabels = {
  state: string;
  stateLanguage?: string;
};

export function importLibraryLabels(page: ImportLibraryPage, locale: string, release?: Release): ImportLibraryLabels[] {
  return page.libraryEntries.map((entry) => {
    const label =
      release && entry.subject ? libraryStateLabel(release, entry.subject.type, entry.state, locale) : undefined;
    return {
      state: label?.text ?? m.library_other({}, { locale: locale as Locale }),
      ...(label?.lang ? { stateLanguage: label.lang } : {}),
    };
  });
}

type CurrentViewerFacts = Extract<NonNullable<ImportLibraryPage['viewerFacts']>, { state: 'current' }>;

function currentViewerFacts(page: ImportLibraryPage): CurrentViewerFacts | undefined {
  const facts = page.viewerFacts;
  return facts?.state === 'current' ? facts : undefined;
}

export type ImportLibraryRow = {
  /** Local occurrence key includes page position; two entries for one disclosed Subject are distinct rows. */
  key: string;
  entry: ImportLibraryPage['libraryEntries'][number];
  subject: LibrarySubject | null;
  title: string;
  titleLanguage?: string;
  state: string;
  stateLanguage?: string;
  progress: ProgressView | null;
  vote: CurrentViewerFacts['rows'][number]['vote'] | null;
  voteQuestion: CurrentViewerFacts['question'];
};

/** Only current facts supplied by this FULL page participate. No source XML, receipts or point reads. */
export function importLibraryRows(
  page: ImportLibraryPage,
  locale: string,
  labels?: readonly ImportLibraryLabels[],
): ImportLibraryRow[] {
  const facts = currentViewerFacts(page);
  const question = facts?.question ?? null;
  return page.libraryEntries.map((entry, index) => {
    const subject = subjectOf(entry.subject);
    const title = subject
      ? displayLibraryTitle(subject.label, locale)
      : { text: m.library_subject_unavailable({}, { locale: locale as Locale }), lang: undefined };
    const occurrence = facts?.rows[index];
    return {
      key: `${index}:${entry.subjectId}:${entry.revision}`,
      entry,
      subject,
      title: title.text,
      ...(title.lang ? { titleLanguage: title.lang } : {}),
      state: labels?.[index]?.state ?? m.library_other({}, { locale: locale as Locale }),
      ...(labels?.[index]?.stateLanguage ? { stateLanguage: labels[index]!.stateLanguage } : {}),
      // Native occurrence order includes repeated Subjects even when votes or the question are withheld.
      vote: occurrence?.vote ?? null,
      voteQuestion: occurrence ? question : null,
      progress: progressView('activeProgressSession' in entry ? (entry.activeProgressSession ?? null) : null, locale),
    };
  });
}
