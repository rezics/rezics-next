import { expect, test } from 'bun:test';
import { modelInput, modelPrompt, readSuggestion } from './model-prompt';

const rows = [
  { id: 'private-one', label: 'Discussion', title: 'Live set', detail: 'A piano arrangement', group: 'private-source' },
  {
    id: 'private-two',
    label: 'Review',
    title: 'Concert',
    detail: 'Performing a game soundtrack',
    group: 'private-account',
  },
];
const intent = 'Find music inspired by games';
const ticket = 'ace9642f';
const proposal = { ticket, more: ['soundtrack'], less: [], keep: [], variety: false, order: [2, 1] };

test('the portable prompt discloses only the chosen summaries and restores the original identities locally', () => {
  const input = modelInput(intent, rows);
  const prompt = modelPrompt(input, ticket);
  expect(prompt).not.toContain('private-');
  expect(input.items[0]?.kind).toBe('Discussion');
  expect(prompt).toContain(rows[1]!.detail);
  expect(readSuggestion('```json\n' + JSON.stringify(proposal) + '\n```', ticket, input)?.order).toEqual([
    'private-two',
    'private-one',
  ]);

  const termsOnly = modelInput(intent, []);
  expect(modelPrompt(termsOnly, ticket)).not.toContain(rows[1]!.detail);
  expect(readSuggestion(JSON.stringify({ ...proposal, order: [] }), ticket, termsOnly)?.more).toEqual(['soundtrack']);
  expect(readSuggestion(JSON.stringify(proposal), ticket, termsOnly)).toBeNull();
});

test('a stale answer, partial permutation or expanded model authority cannot replace the draft', () => {
  const input = modelInput(intent, rows);
  for (const change of [
    { ticket: 'old' },
    { learning: 'shared' },
    { order: [1] },
    { order: [1, 1] },
    { order: [1, 3] },
    { order: ['1', 2] },
    { order: [1, 1.5] },
    { more: ['jazz, collection'] },
    { more: ['\u202Eesrever'] },
  ]) {
    expect(readSuggestion(JSON.stringify({ ...proposal, ...change }), ticket, input)).toBeNull();
  }
});
