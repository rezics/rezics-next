import { reviewGenres } from '../fixtures/collection-showcase';
import definitions from '../recorded/definitions-release.json';
import { isRecord } from './languages';

// Explicit public examples on the same POST as the search. Never echo arbitrary submitted filters.
const book = { type: { in: ['schema:Book'] } };
export const fantasyBookCondition = {
  and: [book, { statement: { property: 'schema:genre', in: [reviewGenres[0].id] } }],
};

export function exampleSearchLink(body: unknown) {
  if (!isRecord(body) || !body.prepareShare || !Array.isArray(body.languages) || body.sort || body.scope) return;
  const languages = body.languages.filter((value): value is string => typeof value === 'string');
  const parameters = new URLSearchParams();
  const selections: { value: string; language: string }[] = [];
  let filter: string | null = null;
  const matches = (value: unknown) => JSON.stringify(body.filter) === JSON.stringify(value);
  if (body.text === 'Mira') {
    parameters.set('q', body.text);
    if (body.filter) {
      const id = (['schema:Person', 'schema:Book', 'account'] as const).find((key) =>
        matches({ and: [{ kind: { in: [key] } }] }),
      );
      if (!id) return;
      filter = JSON.stringify({ kind: { in: [id] } });
      parameters.set('kinds', id);
      selections.push({
        value: id === 'account' ? 'Account' : definitions.release.types[id].labels.en,
        language: 'en',
      });
    }
  } else if (
    !body.text &&
    (matches({ and: [book] }) || matches(fantasyBookCondition) || matches({ and: [fantasyBookCondition] }))
  ) {
    const typeOnly = matches({ and: [book] });
    filter = JSON.stringify(typeOnly ? book : fantasyBookCondition);
    parameters.set('condition', filter);
    selections.push({ value: 'Book', language: 'en' });
    if (!typeOnly) selections.push({ value: reviewGenres[0].label, language: 'en' });
  } else return;
  for (const language of languages) parameters.append('language', language);
  return {
    status: 200,
    viewer: 'anonymous',
    action: 'allowed',
    reason: 'ready',
    document: { text: body.text ?? '', filter, languages, sort: null },
    parameters: parameters.toString(),
    selections,
  };
}
