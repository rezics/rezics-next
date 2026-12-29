import { expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import { encode } from '../../src/search/public-filter-codec.ts';
import {
  retainedSubjectRepairWriterWinner,
  retainedRepairWriterWinner,
  validateSearchRepairWriterEvidence,
  type RetainedSearchRepairWriter,
  type SearchRepairWriterReceipt,
} from '../../src/search/writer-guard.ts';

function fixture() {
  const index = 'writer-visibility-subjects-g1';
  const partition = 0x841;
  const subject = newId(partition << 4);
  const document = {
    id: subject,
    partition,
    type: 'subject',
    security_revision: 1,
    names: [],
    descriptions: [],
    name_sort: null,
    statements: [],
    facts: [],
    credit_search_complete: false,
    credited_names: [],
  };
  const shards = { total: 1, successful: 1, failed: 0 };
  const enrollment = { partition, epoch: 1, position: 21n, transactionId: crypto.randomUUID() };
  const completion = { partition, epoch: 1, position: 22n, transactionId: crypto.randomUUID() };
  const receipt: SearchRepairWriterReceipt = {
    locator: crypto.randomUUID(),
    subject,
    partition,
    epoch: 1,
    incarnation: 'allocation',
    writeAlias: `${index}-writer-${'a'.repeat(32)}`,
    consumer: 'search_writer_visibility_subjects_g1',
    action: { op: 'index', id: subject, version: 20n, document },
    enrollment,
    completion,
    native: {
      evidence: {
        kind: 'recovered',
        current: { _index: index, _id: subject, _version: 20, _source: document, found: true },
        refresh: { _shards: shards },
      },
    },
  };
  const item = {
    _index: index,
    _id: subject,
    _version: 20,
    _shards: shards,
    _seq_no: 1,
    _primary_term: 1,
    status: 201,
    result: 'created',
  };
  return { index, subject, document, receipt, item, shards };
}

test('identity writer visibility requires an exact bulk item and refuses readback recovery', () => {
  const { index, receipt, item } = fixture();
  const identity = { allowReadbackRecovery: false };
  expect(() => validateSearchRepairWriterEvidence(index, receipt)).not.toThrow();
  expect(() => validateSearchRepairWriterEvidence(index, receipt, identity)).toThrow();
  const retainedBulk = (indexItem: typeof item) => ({
    ...receipt,
    native: { evidence: { kind: 'bulk', bulk: { errors: false, items: [{ index: indexItem }] } } },
  });
  expect(() => validateSearchRepairWriterEvidence(index, retainedBulk(item), identity)).not.toThrow();
  expect(() => validateSearchRepairWriterEvidence(index, retainedBulk({ ...item, _version: 21 }), identity)).toThrow();
});

test('independent statement hits and facets can verify only an identical later settled Subject winner', () => {
  const { index, subject, document, receipt, item, shards } = fixture();
  const stringify = (value: unknown) =>
    JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? { nativeBigint: String(v) } : v));
  const repaired = (version: number, body = document) => ({
    ...receipt,
    locator: encode({ observation: crypto.randomUUID(), execution: crypto.randomUUID(), page: 58, item: 0 }),
    enrollment: { ...receipt.enrollment, transactionId: crypto.randomUUID(), position: BigInt(version + 1) },
    completion: { ...receipt.completion, transactionId: crypto.randomUUID(), position: BigInt(version + 2) },
    action: { op: 'index' as const, id: subject, version: BigInt(version), document: body },
    native: {
      evidence: { kind: 'bulk', bulk: { errors: false, items: [{ index: { ...item, _version: version } }] } },
      winner: {
        timed_out: false,
        _shards: { ...shards, skipped: 0 },
        hits: { hits: [{ _id: subject, _index: index, _version: version, _source: body }] },
      },
    },
  });
  const original = repaired(20);
  const gate = {
    consumer: receipt.consumer,
    incarnation: receipt.incarnation,
    owner_epoch: 1,
    write_alias: receipt.writeAlias,
    closed_token: null,
  };
  const owner = { write_state: 'active', epoch: 1, position: 30n };
  const writer = (r: typeof original): RetainedSearchRepairWriter => ({
    original_id: subject,
    writer_token: null,
    closed_job: null,
    repair_account: null,
    dispatch_state: 'settled',
    repair_locator: r.locator,
    repair_action: stringify(r.action),
    repair_receipt: stringify(r),
    owner_epoch: 1,
    incarnation: r.incarnation,
    source_position: r.action.version,
    writer_transaction_id: r.enrollment.transactionId,
    writer_position: r.enrollment.position,
    visible_transaction_id: r.completion.transactionId,
    visible_position: r.completion.position,
    settled_transaction_id: r.completion.transactionId,
    settled_position: r.completion.position,
  });
  const next = repaired(22);
  const verify = (row: RetainedSearchRepairWriter, prior: SearchRepairWriterReceipt = original) =>
    retainedSubjectRepairWriterWinner(index, prior, gate, row, owner);
  expect(verify(writer(next))).toEqual(next);
  const newer = repaired(24);
  expect(verify(writer(newer))).toEqual(newer);
  expect(() => retainedRepairWriterWinner(index, original, gate, writer(next), owner)).toThrow();
  expect(() => verify(writer(repaired(22, { ...document, security_revision: 2 })))).toThrow();
  expect(() => verify(writer({ ...next, consumer: 'unrelated' }))).toThrow();
  expect(() => verify(writer({ ...next, locator: original.locator }))).toThrow();
  expect(() => verify(writer(repaired(21)))).toThrow();
  expect(() => verify({ ...writer(next), repair_action: stringify(original.action) })).toThrow();
  expect(() => verify({ ...writer(next), writer_token: crypto.randomUUID() })).toThrow();
  expect(() => verify({ ...writer(next), visible_position: original.completion.position })).toThrow();
  expect(() => verify(writer(next), { ...original, native: next.native })).toThrow();
  expect(() => verify(writer({ ...next, native: { ...next.native, winner: original.native.winner } }))).toThrow();
});
