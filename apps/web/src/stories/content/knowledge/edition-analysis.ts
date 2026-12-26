import { bookEditions } from '../../../kernel/fixtures/book-showcase';
import { fromPlainText } from '@rezics/document';
import { writeReference } from '../../../knowledge/reference-model';

const edition = bookEditions[2]!;

export function editionFact(property: 'schema:datePublished' | 'schema:translator') {
  const statement = edition.statements[property]![0]!;
  return {
    kind: 'fact' as const,
    subjectId: edition.id,
    property: statement.property.id,
    statementId: statement.id,
    ...statement.rezics,
  };
}

export function editionAnalysis(withdrawn = false) {
  const body = fromPlainText(
    'The English translation was already credited in the 2018 hardback, a year before the paperback appeared.',
    'blocks',
  );
  const draft = writeReference(
    { body, references: [] },
    {
      id: 'credit',
      sourceBlockId: body.doc.content![0]!.attrs!.id as string,
      role: 'cites',
      target: withdrawn ? null : editionFact('schema:translator'),
    },
    withdrawn ? 'Unavailable reference' : 'Catalogue fact',
  );
  return { ...draft, title: 'Dating the first English translation', subjectIds: [edition.id] };
}
