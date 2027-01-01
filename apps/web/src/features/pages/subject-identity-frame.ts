import { originalLanguage, originalTitle } from '../../subject/language';
import { readingDateText, timePresentation } from '../../subject/time-presentation';
import type { Subject } from '../../subject/read-contract';
import type { SubjectSummary } from '../../media/summary';
import { eventDateLabel, eventStart } from './event-values';
import { bestRank, pageText, spoilerLevel, type Stmt } from './reading-values';

const DATE_PROPERTIES = ['schema:datePublished', 'schema:startDate', 'schema:dateCreated'];

export type SubjectFrameData = {
  allowLike?: boolean;
  /** This released type is a quotation target. The quotation reader still checks admission. */
  quotationSource?: true;
  id: string;
  type: string;
  /** Exact current Context from the same native subject/page read. */
  context?: string | undefined;
  /** The title in the reader's language; empty for a subject with no label at all. */
  title: { text: string; lang?: string | undefined };
  /** The title the subject was first written under, when it differs from the one shown. */
  original?: { text: string; lang: string };
  date?: string;
  summary: SubjectSummary | null;
};

/** The first date the subject states, at its own precision, in the reader's language. */
function dateOf(subject: Subject, locale: string): string | undefined {
  const statements = subject.statements as unknown as Record<string, Stmt[]>;
  for (const property of subject.type === 'schema:Event' ? eventStart : DATE_PROPERTIES) {
    const eligible = Object.hasOwn(statements, property) ? (statements[property] ?? []) : [];
    for (const statement of bestRank(eligible.filter((value) => spoilerLevel(value) === 0))) {
      if (statement.property.data_type !== 'time') continue;
      const occurrence = subject.type === 'schema:Event' && eventDateLabel(statement, locale);
      if (occurrence) return occurrence;
      const presented = timePresentation(statement.value, locale);
      if (presented.state === 'supported' && presented.structuredDate) return readingDateText(presented, locale);
    }
  }
}

export function subjectIdentityFrame(subject: Subject, summary: SubjectSummary, locale: string): SubjectFrameData {
  const label = pageText(subject.labels, locale, originalLanguage(subject));
  const first = originalTitle(subject);
  const date = dateOf(subject, locale);
  return {
    id: subject.id,
    type: subject.type,
    context: subject.context,
    title: label,
    ...(first && label.text && first.text !== label.text ? { original: first } : {}),
    ...(date ? { date } : {}),
    summary,
  };
}
