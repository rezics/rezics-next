import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { verifyPublicRankReference } from './public-rank-reference.mjs';

const id = (n) => '00000000-0000-7000-8000-' + n.toString(16).padStart(12, '0');
const key = (n) => ['semantic', 'schema:Book', id(n)];
const subjects = (a, b) => [a, b].map((n) => ({ id: id(n), kind: 'schema:Book', text: '同名' }));
function fixture() {
  return {
    original: { subjects: subjects(1, 2) },
    destination: { subjects: subjects(101, 102) },
    audit: {
      target: 'fixture-discovery-g3',
      comparison: [101, 102].map((n) => ({ id: id(n), rawCount: 2, expectedVisible: 2, changedOrder: false })),
    },
    order: { [id(101)]: [key(105), key(101)], [id(102)]: [key(102), key(105)] },
    reference: {
      version: 1,
      physicalTarget: 'fixture-discovery-g3',
      rows: [0, 1].map((i) => ({
        ordinal: i + 1,
        originalId: id(i + 1),
        destinationId: id(i + 101),
        languages: i ? ['en'] : ['zh-Hant', 'en'],
        present: [key(101 + i), key(105)],
      })),
    },
  };
}

function encode(f) {
  return Object.fromEntries(
    ['original', 'destination', 'audit', 'order'].map((name) => [name, Buffer.from(JSON.stringify(f[name]))]),
  );
}
function seal(files) {
  return Object.fromEntries(
    Object.entries(files).map(([name, bytes]) => [name, createHash('sha256').update(bytes).digest('hex')]),
  );
}
function check(f) {
  const files = encode(f);
  return verifyPublicRankReference(files, { ...f.reference, sha256: seal(files) });
}

test('complete short physical order agrees with the independently listed set after a native ID change', () => {
  assert.deepEqual(check(fixture()), {
    physicalTarget: 'fixture-discovery-g3',
    queries: 2,
    physicalHits: 4,
    discardedHits: 0,
  });
});

test('reject an omitted raw predecessor even when every old known key is present', () => {
  const f = fixture();
  f.audit.comparison[0].rawCount++;
  assert.throws(() => check(f), /zero discarded physical hits/);
});

test('reject wrong IDs and incomplete, duplicate, substituted or oversize pages even in newly sealed artifacts', () => {
  for (const mutate of [
    (f) => f.destination.subjects.reverse(), // Same title and kind.
    (f) => {
      f.reference.rows[0].destinationId = id(102);
    },
    (f) => f.audit.comparison.reverse(),
    (f) => {
      f.audit.comparison[0].expectedVisible = 1;
    },
    (f) => {
      f.audit.comparison[0].rawCount = 21;
    },
    (f) => {
      f.audit.target = 'another-discovery-g3';
    },
    (f) => {
      f.order[id(101)] = [key(101), key(101)];
    },
    (f) => {
      f.reference.rows[0].present = [key(105), key(105)];
    },
    (f) => {
      f.order[id(101)][0] = key(107);
    },
    (f) => {
      delete f.order[id(102)];
    },
    (f) => {
      f.order[id(109)] = [];
    },
    (f) => {
      f.reference.rows[1].languages = ['zh-Hant', 'en'];
    },
  ]) {
    const f = fixture();
    mutate(f);
    assert.throws(() => check(f));
  }
});

test('changing physical order within the same set breaks its independently sealed order digest', () => {
  const f = fixture(),
    sha256 = seal(encode(f));
  f.order[id(101)].reverse();
  assert.throws(() => verifyPublicRankReference(encode(f), { ...f.reference, sha256 }), /digest differs for order/);
});

test('duplicate wire keys cannot shadow an older map entry or physical count', () => {
  const f = fixture();
  for (const name of ['audit', 'order']) {
    const files = encode(f);
    const text = files[name].toString();
    const duplicated =
      name === 'audit'
        ? text.replace('"rawCount":2', '"rawCount":3,"rawCount":2')
        : text.replace('{', '{"' + id(101) + '":[],');
    files[name] = Buffer.from(duplicated);
    assert.throws(
      () => verifyPublicRankReference(files, { ...f.reference, sha256: seal(files) }),
      /Duplicate JSON property/,
    );
  }
});
