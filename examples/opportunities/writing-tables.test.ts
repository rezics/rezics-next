import { expect, test } from 'bun:test';
import { readTable } from '../../packages/definitions/src/research-table.ts';
import { retainedCopy } from '../../apps/web/src/studio/manuscript-review-text.ts';
import { betaNotes, changedClaims, copyRoutes, freshRound, terminology } from './writing-tables.ts';

async function example(name: string) {
  return readTable(await Bun.file(new URL(name + '.research-table.json', import.meta.url)).bytes());
}

test('an exception keeps its own locator alongside the competing spelling', async () => {
  const result = terminology(await example('writing/terms'), 'en');
  expect(result.rows.get('Mira')).toEqual([1, 2]);
  expect(result.rows.get('Mirabel')).toEqual([1]);
  expect(result.records[1]).toMatchObject({ decision: 'Exception', source: 'second.md line 5' });
});

test('a new round removes private notes and old verdicts even for the same question', async () => {
  const template = await example('beta-notes');
  const previous = structuredClone(template);
  previous.rows.push({
    id: 1,
    status: 'cited',
    year: 2026,
    title: 'A1 When does she return?',
    source: 'client',
    finding: 'Previous reason',
    answers: { p1: 'old', p2: 'reader', p3: 'Pacing', p4: 'Resolved' },
  });
  previous.nextId = 2;
  const result = readTable(new TextEncoder().encode(freshRound(template, previous, 'old', 'new')));
  expect(result.rows).toEqual([
    {
      id: 1,
      status: 'queue',
      year: null,
      title: 'A1 When does she return?',
      source: '',
      finding: '',
      answers: { p1: 'new', p3: 'Pacing' },
    },
  ]);
});

test('a correction blocks a downstream destination until the intermediate is updated', async () => {
  const table = await example('writing/routes');
  expect(copyRoutes(table).at(-1)).toMatchObject({ title: 'CxC', state: 'wait', blockedBy: 'vocus' });
  table.rows[2]!.answers = { p1: 'b2', p2: 'v2' };
  expect(copyRoutes(table).at(-1)).toMatchObject({ title: 'CxC', state: 'recopy', sourceVersion: 'b2' });
});

test('a changed passage affects both locales but unchanged text only flags a missing return', async () => {
  const old = await example('writing/brief-1');
  const next = await example('writing/brief-2');
  const translations = await example('writing/returns');
  translations.rows.pop();
  const { review } = changedClaims(old, next, translations, ['fr', 'de']);
  expect(review.map(({ title, locale, change, missing }) => [title, locale, change, missing])).toEqual([
    ['voice', 'fr', 'changed', false],
    ['voice', 'de', 'changed', false],
    ['time', 'fr', 'same', true],
  ]);
});

test('two readers sharing one fingerprint keep separate decisions after suggestion 200', async () => {
  const template = await example('beta-notes');
  const copy = (word: string) =>
    retainedCopy(
      new TextEncoder().encode(
        'REZICS Chapter 1 · ' +
          'a'.repeat(64) +
          '\n\nCrossing\n\n' +
          Array.from({ length: 101 }, (_, i) => '[' + (i + 1) + '] ' + word).join('\n\n') +
          '\n',
      ),
    );
  const sent = copy('dawn');
  const feedback = await betaNotes(
    template,
    sent,
    ['A', 'v1', 'sent', 'noon', 'B', 'v1', 'sent', 'night'],
    2,
    async (key) => (key === 'sent' ? sent : copy(key)),
  );
  const result = readTable(new TextEncoder().encode(feedback.text));
  expect(feedback.count).toBe(202);
  expect(feedback.nextPage).toBeNull();
  expect(result.rows.map((row) => [row.title, row.answers?.p2])).toEqual([
    ['Current [100]', 'B'],
    ['Current [101]', 'B'],
  ]);
});
