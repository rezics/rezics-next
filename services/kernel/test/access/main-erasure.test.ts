import { expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { migratePlatform } from '../../scripts/migrations.ts';
import { platformMainAuthority } from '../../src/access/main-authority.ts';
import {
  advanceMainErasure,
  enableMainErasureReceiving,
  readMainErasureEvidence,
  receiveMainErasureEvidence,
} from '../../src/access/main-erasure.ts';
import { parseMainErasureEvidence, type MainErasureEvidence } from '../../src/access/main-erasure-contract.ts';
import { advanceMainLifecycle, readMainLifecycle } from '../../src/access/main-lifecycle.ts';
import { connectMainAuthority, mainAuthorityHandler } from '../../src/composition/main-transport.ts';
import fence from '../../src/access/lifecycle-fence.sql';
import erase from '../../src/access/lifecycle-erasure.sql';
import { createPool } from '../../src/database/pool.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const deadline = () => Date.now() + 10_000;
const route = 64003;
const at = '2025-02-28 12:34:56.123456+00';
const expiresAt = '2025-03-01T00:00:00.123Z';
const resolvedAt = '2025-03-01T00:00:00.123456+00:00';

// Wire fixture for receiver validation only. Never insert acknowledgements into
// either store or use this message as a substitute for participant acceptance.
function message(accountId: string, receiptId: string): MainErasureEvidence {
  const none = { outcome: 'none', retained: [], resolutions: {} } as const;
  return {
    route,
    accountId,
    version: 1,
    at,
    receiptId,
    minimumAuthnEpoch: '2',
    workflowUntil: '1740746096124',
    revision: '1',
    lateItems: false,
    outcomes: {
      library: none,
      commerce: none,
      community: none,
      semantic: none,
      search: none,
      imports: none,
      delivery: none,
      'shared-history': { ...none, outcome: 'erased' },
      content: {
        outcome: 'erased',
        retained: [{ store: 'content.appeal', fields: ['reason'], purpose: 'Appeal record', expiresAt }],
        resolutions: {},
      },
    },
  };
}

test('private erasure decoding requires every Main owner and the original retention contract', () => {
  const input = message(newId(route), newId(route));
  const { content, ...rest } = input.outcomes;
  expect(parseMainErasureEvidence({ ...input, outcomes: rest })).toBeNull();
  expect(parseMainErasureEvidence({ ...input, outcomes: { ...rest, auth: content } })).toBeNull();
  for (const resolutions of [
    { 'content.other': resolvedAt },
    { 'content.appeal': '2025-03-01T00:00:00.122999Z' },
    { 'content.appeal': '2025-04-31T00:00:00.122999Z' },
  ])
    expect(
      parseMainErasureEvidence({ ...input, outcomes: { ...rest, content: { ...content, resolutions } } }),
    ).toBeNull();
  expect(parseMainErasureEvidence({ ...input, revision: '0' })).toBeNull();
});

async function exercise(platform: Pool, main: Pool) {
  const accountId = newId(route);
  const receiptId = newId(route);
  const transactionId = Bun.randomUUIDv7();
  const secret = randomBytes(32).toString('base64url');
  const handler = mainAuthorityHandler(secret, {
    ...platformMainAuthority(platform),
    lifecycle: (request, end) => readMainLifecycle(platform, request, end),
    erasure: (evidence, end) => receiveMainErasureEvidence(platform, evidence, end),
  });
  const client = connectMainAuthority({ origin: 'http://platform.test', secret }, handler);
  const project = () => advanceMainLifecycle(main, partitionOf(route), client.lifecycle, deadline());
  const initial = message(accountId, receiptId);
  const send = (data: MainErasureEvidence) => client.erasure(data, deadline());
  const current = async () =>
    (
      await platform.query(
        `SELECT revision, late_items, outcomes->'content'->'resolutions' AS resolutions
         FROM access.main_erasure_evidence WHERE route=$1 AND account_id=$2`,
        [route, accountId],
      )
    ).rows;
  await platform.query(
    "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',$2)",
    [route, accountId],
  );
  await project();
  const connection = await platform.connect();
  try {
    await connection.query('BEGIN');
    await fence.run(connection, {
      route,
      account_id: accountId,
      receipt_id: receiptId,
      tombstone: true,
      kind: 'tombstone',
      prior_operator_id: '',
      transaction_id: transactionId,
      at,
    });
    await erase.run(connection, { route, account_id: accountId, version: 1, at });
    await connection.query('COMMIT');
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
  await project();
  await expect(send(initial)).rejects.toThrow();
  await expect(enableMainErasureReceiving(main, deadline())).rejects.toThrow('Platform erasure receiver');
  await enableMainErasureReceiving(platform, deadline());
  await enableMainErasureReceiving(platform, deadline());
  await expect(platform.query('UPDATE access.main_erasure_receiving SET singleton=false')).rejects.toThrow('permanent');

  // An older worker may try to retire the original receipt before transfer.
  // The specific issuer guard must refuse it independently of Auth's witness.
  const key = [route, accountId, receiptId];
  const retire = () =>
    platform.query(
      'DELETE FROM access.lifecycle_fence_receipt WHERE route=$1 AND account_id=$2 AND receipt_id=$3',
      key,
    );
  const receipt = async () =>
    (
      await platform.query(
        'SELECT * FROM access.lifecycle_fence_receipt WHERE route=$1 AND account_id=$2 AND receipt_id=$3',
        key,
      )
    ).rows;
  const original = await receipt();
  expect(original).toEqual([
    {
      route,
      account_id: accountId,
      receipt_id: receiptId,
      minimum_authn_epoch: '2',
      kind: 'tombstone',
      prior_operator_account_id: null,
      transaction_id: transactionId,
      operator_account_id: null,
      operator_reservation_id: null,
      operator_continuation_id: null,
      barrier_purpose: null,
    },
  ]);
  await expect(retire()).rejects.toThrow('Main tombstone transfer pending');
  expect(await receipt()).toEqual(original);

  // No local owner has run, including shared History. No sender can infer none.
  expect(await readMainErasureEvidence(main, initial, deadline())).toBeNull();
  expect(await advanceMainErasure(main, client.erasure, deadline())).toBe('idle');
  const attemptCompletion = () =>
    platform.query('UPDATE access.erasure SET completed_at=now() WHERE route=$1 AND account_id=$2', [route, accountId]);
  await expect(attemptCompletion()).rejects.toThrow('Main erasure evidence pending');
  await expect(send({ ...initial, at: at.replace('123456', '123455') })).rejects.toThrow();
  await expect(send({ ...initial, receiptId: newId(route) })).rejects.toThrow();
  await expect(send({ ...initial, minimumAuthnEpoch: '3' })).rejects.toThrow();
  expect(await current()).toEqual([]);

  expect(await send(initial)).toBe(true);
  expect(await send(initial)).toBe(true);
  expect(await current()).toEqual([{ revision: '1', late_items: false, resolutions: {} }]);
  const late = { ...initial, revision: '2', lateItems: true };
  expect(await send(late)).toBe(true);
  await expect(send(initial)).rejects.toThrow();
  await expect(send({ ...late, lateItems: false })).rejects.toThrow();
  await expect(attemptCompletion()).rejects.toThrow('Main erasure evidence pending');
  await expect(retire()).rejects.toThrow('Main tombstone transfer pending');
  expect(await receipt()).toEqual(original);
  expect(await current()).toEqual([{ revision: '2', late_items: true, resolutions: {} }]);

  const resolutions = { 'content.appeal': resolvedAt };
  const content = { ...initial.outcomes.content, resolutions };
  const final = { ...initial, revision: '3', outcomes: { ...initial.outcomes, content } };
  expect(await send(final)).toBe(true);
  await expect(send({ ...initial, revision: '4' })).rejects.toThrow();
  const changed = { ...content, retained: [{ ...content.retained[0]!, purpose: 'Altered' }] };
  await expect(send({ ...final, revision: '4', outcomes: { ...final.outcomes, content: changed } })).rejects.toThrow();
  expect(await current()).toEqual([{ revision: '3', late_items: false, resolutions }]);
  const local = await platform.query(
    `SELECT e.completed_at, a.participant FROM access.erasure e
     LEFT JOIN access.erasure_acknowledgement a USING(route, account_id) WHERE e.route=$1 AND e.account_id=$2`,
    [route, accountId],
  );
  expect(local.rows).toEqual([{ completed_at: null, participant: null }]);
}

test('Platform binds Main evidence to the original barrier and rejects stale deliveries after a late copy', async () => {
  const empty = new URL(process.env.DATABASE_URL!);
  empty.pathname = '/template0';
  const issuer = await openIsolatedDatabase(empty);
  const platform = createPool(issuer.url, { max: 1 });
  try {
    await migratePlatform(issuer.url);
    const product = await openIsolatedDatabase();
    const main = createPool(product.url, { max: 1 });
    try {
      await exercise(platform, main);
    } finally {
      await closeDatabaseResources(() => main.end(), product.close);
    }
  } finally {
    await closeDatabaseResources(() => platform.end(), issuer.close);
  }
}, 180_000);
