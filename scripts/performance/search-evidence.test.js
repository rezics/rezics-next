import { expect, test } from 'bun:test';
import { hasCurrentSubjectEvidence, matchesPublicSearchOrder } from './search-evidence.js';

test('rank qualification checks exact order, membership and owner identity', () => {
  const order = [
    ['semantic', 'schema:Book', 'first'],
    ['accounts', 'account', 'second'],
  ];
  const hits = order.map(([owner, kind, id]) => ({ key: { owner, kind, id } }));
  expect(matchesPublicSearchOrder(hits, order)).toBe(true);
  for (const wrong of [
    [...hits].reverse(),
    hits.slice(0, 1),
    [...hits, hits[0]],
    [hits[0], hits[0]],
    [hits[0], { key: { ...hits[1].key, owner: 'semantic' } }],
    [hits[0], {}],
  ]) {
    expect(matchesPublicSearchOrder(wrong, order)).toBe(false);
  }
});

test('original-title acceptance requires usable highlights from the expected Subject', () => {
  const id = 'ab19c346-7a23-4787-8cb7-0c9708b94945';
  const reason = { field: 'title', language: 'ja', text: '本𠮷', spans: [{ start: 1, end: 3 }] };
  const evidence = { state: 'current', source: { id, revision: 1 }, query: '1'.repeat(64), reasons: [reason] };
  const accepts = (matchEvidence) => hasCurrentSubjectEvidence({ matchEvidence }, id);
  expect(accepts(evidence)).toBe(true);
  for (const replacement of [
    { state: 'absent' },
    { source: { id: 'another-subject', revision: 1 } },
    { query: '' },
    { reasons: [] },
    { reasons: [reason, { ...reason, language: '' }] },
    { reasons: [{ ...reason, spans: [] }] },
    { reasons: [{ ...reason, spans: [{ start: 1, end: 2 }] }] },
    { reasons: [{ ...reason, spans: [{ start: 2, end: 3 }] }] },
    { reasons: [{ ...reason, spans: [{ start: 1, end: 4 }] }] },
  ]) {
    expect(accepts({ ...evidence, ...replacement })).toBe(false);
  }
});
