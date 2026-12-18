import { createContext, useContext, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { documentExcerpt } from '../document-excerpt';
import { statementDocument } from '../documents';
import { SubjectPassage } from '../subject-passage';

export const PeopleDetailsHref = createContext<string | null | undefined>(undefined);

export function ProfileDetailsLink({ locale }: { locale: string }) {
  const href = useContext(PeopleDetailsHref);
  return href ? (
    <a href={href} className="ui-touch-target inline-flex items-center text-primary underline-offset-4 hover:underline">
      {m.person_reader_more({}, { locale: locale as never })}
    </a>
  ) : null;
}

/** The family has already checked the definition, selected locale and spoiler gate for this document. */
export function ProfilePassage({
  subject,
  statement,
  documents,
  locale,
  children,
}: {
  subject: string;
  statement: { id?: string; value: { type: string; content?: unknown } };
  documents: unknown;
  locale: string;
  children: ReactNode;
}) {
  const document = statementDocument(subject, statement, documents);
  if (!document) return children;
  const value = statement.value.content;
  const language =
    value && typeof value === 'object' && 'language' in value && typeof value.language === 'string'
      ? value.language
      : undefined;
  return (
    <SubjectPassage
      biography
      book
      locale={locale}
      language={language}
      excerpt={documentExcerpt(document, 900, { maxParagraphs: 3, paragraphSeparator: '\n', plain: true })}
    >
      {children}
    </SubjectPassage>
  );
}
