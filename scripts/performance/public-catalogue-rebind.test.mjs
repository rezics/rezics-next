import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reboundCatalogue, requestedBindings } from './public-catalogue-rebind.mjs';

const originalIds = ['01a2030e-8f4c-7592-bd6e-c91211bbf4f5', '01a20313-e1f0-7351-b290-653171338a48'];
const fresh = ['01a29747-277d-7262-996c-0a06614d123b', '01a29747-277d-7a3b-b542-06c63d95ac46'];
const sources = ['bangumi', 'bangumi_cross_media'];
const kind = 'schema:Book';
const title = '魔法 / 同名';
const original = { subjects: originalIds.map((id) => ({ id, kind, text: title })) };
const sidecar = originalIds.map((historicalSubject, i) => ({
  historicalSubject,
  provider: sources[i],
  externalId: '26',
  kind,
}));
const acks = fresh.map((ack_id, i) => ({ source: sources[i], external_id: '26', ack_id }));
const wanted = requestedBindings(original, sidecar.toReversed(), [...acks.toReversed(), acks[0]]);
function captured() {
  return {
    database: 'fixture',
    snapshot: '27:27:',
    rows: wanted.map((x, i) => ({
      ordinal: i + 1,
      source: x.source,
      external_id: x.external_id,
      ack_id: x.ack_id,
      claimed_id: x.ack_id,
      id: x.ack_id,
      kind,
      title,
      visibility: 'visible',
      has_label: true,
      redirected: false,
    })),
  };
}

test('a regenerated ID and same-title provider aliases retain both original ordinals', () => {
  assert.deepEqual(reboundCatalogue(wanted, captured()), { subjects: fresh.map((id) => ({ id, kind, text: title })) });
  assert.deepEqual(
    wanted.map((x) => x.source),
    sources,
  );
});

test('missing, conflicting or shared bindings fail before dispatch', () => {
  for (const invalid of [
    [acks[0]],
    [...acks, { ...acks[0], ack_id: fresh[1] }],
    [acks[0], { ...acks[1], ack_id: fresh[0] }],
    [acks[0], { ...acks[1], ack_id: [fresh[1]] }],
  ])
    assert.throws(() => requestedBindings(original, sidecar, invalid));
});

test('a reordered, concealed, redirected, relabelled or wrongly claimed source refuses the complete roster', () => {
  for (const change of [
    (cut) => cut.rows.reverse(),
    (cut) => cut.rows.pop(),
    (cut) => {
      cut.rows[0].source = sources[1];
    },
    (cut) => {
      cut.rows[0].claimed_id = fresh[1];
    },
    (cut) => {
      cut.rows[0].has_label = false;
    },
    (cut) => {
      cut.rows[0].redirected = true;
    },
    (cut) => {
      cut.rows[0].kind = 'schema:Person';
    },
    (cut) => {
      cut.rows[0].visibility = 'hidden';
    },
    (cut) => {
      cut.rows[0].title += '!';
    },
    (cut) => {
      cut.snapshot = '';
    },
  ]) {
    const cut = captured();
    change(cut);
    assert.throws(() => reboundCatalogue(wanted, cut));
  }
});
