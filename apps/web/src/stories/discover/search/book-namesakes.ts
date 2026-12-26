import { reviewId as fixtureId } from '../../../kernel/fixtures/collection-showcase';
import type { ResultHit } from '../../../search/results';

export function namesake(index: number, title: string, author?: string, year?: number): ResultHit {
  const id = fixtureId(810 + index);
  const summary = { id, type: 'schema:Book', creativeWork: true };
  return {
    id,
    type: summary.type,
    labels: { en: title },
    summary,
    facts: {
      ...(author && {
        'schema:author': [{ kind: 'item' as const, id: fixtureId(830 + index), labels: { en: author } }],
      }),
      ...(year !== undefined && { 'schema:datePublished': [{ kind: 'time' as const, year }] }),
    },
    matchEvidence: {
      state: 'current',
      source: { id, revision: 1 },
      query: '0'.repeat(64),
      reasons: [
        {
          field: 'title',
          language: 'en',
          text: title,
          spans: [...title.matchAll(/\S+/g)].map((match) => ({
            start: match.index,
            end: match.index + match[0].length,
          })),
        },
      ],
    },
  };
}

export const lanternBooks = [
  namesake(1, 'The Lantern Ferry', 'Ada Marsh'),
  namesake(2, 'The Lantern Ferry', 'Otis Reed'),
];
