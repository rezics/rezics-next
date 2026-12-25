import { reviewGenres } from '../fixtures/collection-showcase';
import definitions from '../recorded/definitions-release.json';
import { isRecord } from './languages';

// Explicit public examples on the same POST as the search. Never echo arbitrary submitted filters.
const book = { type: { in: ['schema:Book'] } };
const fantasy = { statement: { property: 'schema:genre', in: [reviewGenres[0].id] } };
export const fantasyBookCondition = { and: [book, fantasy] };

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
  } else if (!body.text) {
    const clauses = isRecord(body.filter) ? body.filter.and : undefined;
    if (!Array.isArray(clauses)) return;
    const kind = (['schema:Book', 'schema:BookSeries', 'bf:Instance'] as const).find(
      (id) => JSON.stringify(clauses.at(-1)) === JSON.stringify({ kind: { in: [id] } }),
    );
    const remaining = kind ? clauses.slice(0, -1) : clauses;
    const condition = [book, fantasy, fantasyBookCondition].find(
      (item) => JSON.stringify(item) === JSON.stringify(remaining.length === 1 ? remaining[0] : { and: remaining }),
    );
    if (!condition) return;
    parameters.set('condition', JSON.stringify(condition));
    if (condition !== fantasy) selections.push({ value: 'Book', language: 'en' });
    if (condition !== book) selections.push({ value: reviewGenres[0].label, language: 'en' });
    if (kind) {
      parameters.append('kinds', kind);
      selections.push({ value: definitions.release.types[kind].labels.en, language: 'en' });
    }
    filter = JSON.stringify(kind ? { and: [condition, { kind: { in: [kind] } }] } : condition);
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
