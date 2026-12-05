import assert from 'node:assert/strict';
import { test } from 'bun:test';
import {
  bookJourneyCreateStatements,
  bookJourneyEvidenceText,
  bookJourneySearchBody,
  matchesBookJourneyPage,
  validateBookJourneyFixture,
} from './book-journey.js';

const tag = '10000000-0000-0000-0000-000000000001';
const first = '20000000-0000-0000-0000-000000000001';
const second = '20000000-0000-0000-0000-000000000002';
const bookCase = {
  tag,
  minimumWordCount: 100_000,
  text: 'The open book',
  first: [first],
  second: [second],
  detailSha256: 'a'.repeat(64),
  evidenceSha256: { [first]: 'b'.repeat(64), [second]: 'c'.repeat(64) },
};
const fixture = { cases: [bookCase] };

test('Book journey fixture freezes two exact ranked pages and the complete Detail', () => {
  assert.equal(validateBookJourneyFixture(fixture), fixture);
  assert.throws(
    () => validateBookJourneyFixture({ ...fixture, cases: [{ ...bookCase, second: [first] }] }),
    /distinct expected Book IDs/,
  );
  assert.throws(() => validateBookJourneyFixture({ cases: [{ ...bookCase, tag: [tag] }] }), /require a tag/);
  assert.throws(
    () => validateBookJourneyFixture({ ...fixture, cases: [{ ...bookCase, detailSha256: '' }] }),
    /full Detail digest/,
  );
  assert.throws(
    () => validateBookJourneyFixture({ cases: [{ ...bookCase, evidenceSha256: { [first]: 'b'.repeat(64) } }] }),
    /match-evidence digest/,
  );
});

test('Book journey uses the same title, tag and word-count filter through the continuation', () => {
  const body = bookJourneySearchBody(bookCase, bookCase.text, 1);
  assert.equal(body.representation, 'discovery-v1');
  assert.equal(body.text, bookCase.text);
  assert.equal(body.limit, 1);
  assert.deepEqual(body.filter, {
    and: [
      { type: { in: ['schema:Book'] } },
      { statement: { property: 'schema:keywords', in: [tag] } },
      { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
    ],
  });
  assert.deepEqual(bookJourneySearchBody(bookCase, bookCase.text, 1, 'opaque-cursor'), {
    ...body,
    cursor: 'opaque-cursor',
  });
  const statements = bookJourneyCreateStatements(bookCase);
  assert.equal(statements['schema:keywords'][0].value.content, tag);
  assert.deepEqual(statements['schema:wordCount'][0].value.content, { amount: '+100000', unit: '1' });
});

function hit(id) {
  return {
    key: { owner: 'semantic', kind: 'schema:Book', id },
    matchEvidence: {
      state: 'current',
      source: { id, revision: 1 },
      query: 'e'.repeat(64),
      reasons: [{ field: 'title', language: 'en', text: bookCase.text, spans: [{ start: 4, end: 8 }] }],
    },
  };
}

test('Book journey rejects generic pages, reopened cursors, stale evidence and swapped rank', () => {
  const firstPage = { bookDisclosureChecked: true, hits: [hit(first)], next: 'opaque' };
  const lastPage = { bookDisclosureChecked: true, hits: [hit(second)], next: null };
  assert(matchesBookJourneyPage(firstPage, [first], false));
  assert(matchesBookJourneyPage(lastPage, [second], true));
  assert(!matchesBookJourneyPage({ hits: firstPage.hits, next: 'opaque' }, [first], false));
  assert(!matchesBookJourneyPage({ ...lastPage, next: 'more' }, [second], true));
  assert(!matchesBookJourneyPage({ ...firstPage, next: null }, [first], false));
  assert(!matchesBookJourneyPage({ ...lastPage, hits: [hit(first)] }, [second], true));
  assert(!matchesBookJourneyPage({ ...lastPage, hits: [{ ...hit(second), matchEvidence: null }] }, [second], true));
  assert(!matchesBookJourneyPage({ ...lastPage, hits: [hit(second), hit(first)] }, [first, second], true));
  assert.equal(bookJourneyEvidenceText(firstPage.hits[0]), '[["title","en","The open book",[[4,8]]]]');
});
