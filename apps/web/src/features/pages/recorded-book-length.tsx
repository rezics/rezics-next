import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { BookLength, bookLengthLabels } from '../../subject/book-length';
import type { Reader } from '../../subject/reader';
import type { Subject } from './shared';
import { publicPublicationStatements } from './subject-metadata';

/** The catalogue describes this exact Work or Edition independently of any hosted publication. */
export function RecordedBookLength({ subject, reader, locale }: { subject: Subject; reader: Reader; locale: string }) {
  const lengths = bookLengthLabels(subject.type, locale, (property) => {
    const candidates = (subject.statements[property] ?? []).filter((entry) => entry.rank !== 'deprecated');
    if (candidates.length !== 1) return;
    const [statement] = publicPublicationStatements(subject, property, reader, locale);
    if (
      statement?.property.id === property &&
      statement.property.data_type === 'quantity' &&
      statement.value.type === 'value'
    )
      return statement.value.content;
  });
  return <BookLength lengths={lengths} label={m.book_overview_recorded({}, { locale: locale as Locale })} />;
}
