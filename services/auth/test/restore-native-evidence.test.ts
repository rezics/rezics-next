import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import { testDatabase } from '../scripts/database.ts';
import { startNativeErasure } from '../src/erasure-native.ts';
import { readCommittedNativeProgress } from '../src/restore-native-evidence.ts';

test('the verified Auth tail preserves native instants, binding and checkpoint across reads', async () => {
  const fixture = testDatabase();
  const writer = new Pool({ connectionString: fixture.url });
  const tail = new Pool({
    connectionString: fixture.url,
    options: '-c default_transaction_read_only=on -c timezone=Asia/Kathmandu',
    max: 1,
  });
  try {
    await writer.query(`CREATE SCHEMA restore_operations;
      CREATE TABLE restore_operations.incarnation(singleton boolean PRIMARY KEY CHECK(singleton),incarnation uuid NOT NULL);
      INSERT INTO restore_operations.incarnation VALUES(true,gen_random_uuid())`);
    const identity = (
      await writer.query<NonNullable<Parameters<typeof readCommittedNativeProgress>[3]>>(
        `SELECT current_database() AS database,(pg_control_system()).system_identifier::text AS "systemIdentifier",
          (pg_control_checkpoint()).timeline_id AS timeline,incarnation::text
         FROM restore_operations.incarnation WHERE singleton`,
      )
    ).rows[0]!;
    const accountId = '01948000-0000-7000-8000-a5f000000001';
    const source = { accountId, version: 3, at: '2026-03-01 09:00:00.234567+00' };
    const read = (account: string, image = identity) =>
      readCommittedNativeProgress(tail, account, Date.now() + 5000, image);
    const missing = { pending: 'original-progress-unavailable' };
    expect(await read(accountId)).toEqual(missing);

    const id = await startNativeErasure(writer, accountId, 17, source);
    const initial = await read(accountId);
    if ('pending' in initial) throw new Error('Missing initial native row');
    expect(initial).toMatchObject({
      source: { ...source, route: 0xa5f0 },
      originalNativeId: id,
      floor: 17,
      applicable: false,
      userDeletion: { state: 'never-established' },
      consumer: { state: 'pending' },
    });
    const accepted = await writer.query('SELECT 1 FROM auth_erasure WHERE id=$1 AND accepted_at=$2', [
      id,
      initial.acceptedAt,
    ]);
    expect(accepted.rowCount).toBe(1);
    for (const wrongImage of [
      { database: identity.database + '_other' },
      { systemIdentifier: '0' },
      { timeline: identity.timeline + 1 },
      { incarnation: '00000000-0000-4000-8000-000000000000' },
    ])
      expect(await read(accountId, { ...identity, ...wrongImage })).toEqual(missing);

    // Model a previously imported native row whose local id differs from the
    // original. These synthetic instants would lose evidence in a JS Date.
    const instant = (seconds: number, micros: string) =>
      new Date(Date.parse(initial.acceptedAt) + seconds * 1000).toISOString().slice(0, 20) + micros + 'Z';
    const consumer = {
      state: 'accepted',
      workflowId: 'native-erasure-fixture',
      continuationId: '01948000-0000-7000-8000-a5f000000002',
      receiptId: '01948000-0000-7000-8000-a5f000000003',
      acceptedAt: instant(1, '111111'),
      dischargedAt: instant(1, '222222'),
      publishedAt: instant(1, '333333'),
    };
    const userDeletion = {
      state: 'established',
      deletedAt: instant(2, '234567'),
      consentDueAt: instant(312, '234566'),
      consentCompletedAt: instant(312, '234568'),
    };
    await writer.query(
      `UPDATE auth_erasure SET source_route=$2,original_native_id='9007199254740993',applicable=true,
        source_workflow_id=$3,source_continuation_id=$4,source_receipt_id=$5,
        source_accepted_at=$6,source_discharged_at=$7,source_published_at=$8,
        user_deleted_at=$9,consent_due_at=$10,consent_completed_at=$11,revision=9007199254740992 WHERE id=$1`,
      [
        id,
        initial.source.route,
        consumer.workflowId,
        consumer.continuationId,
        consumer.receiptId,
        consumer.acceptedAt,
        consumer.dischargedAt,
        consumer.publishedAt,
        userDeletion.deletedAt,
        userDeletion.consentDueAt,
        userDeletion.consentCompletedAt,
      ],
    );
    const recovered = await read(accountId);
    if ('pending' in recovered) throw new Error('Missing committed native progress');
    expect(recovered).toEqual({
      ...initial,
      originalNativeId: '9007199254740993',
      checkpoint: expect.any(String),
      applicable: true,
      consumer,
      userDeletion,
    });
    expect(await read(accountId)).toEqual(recovered);
    await writer.query('UPDATE auth_erasure SET revision=revision+1 WHERE id=$1', [id]);
    const next = await read(accountId);
    if ('pending' in next) throw new Error('Missing next native checkpoint');
    expect(next.checkpoint).not.toBe(recovered.checkpoint);

    const other = '01948000-0000-8000-b000-000000000004';
    const otherId = await startNativeErasure(writer, other, 18, { ...source, accountId: other });
    expect(await read(other)).toMatchObject({ source: { route: 0 } });
    await writer.query("UPDATE auth_erasure SET source_workflow_id='orphan' WHERE id=$1", [otherId]);
    expect(await read(other)).toEqual(missing);
    await writer.query(
      'UPDATE auth_erasure SET source_workflow_id=NULL,user_deleted_at=clock_timestamp() WHERE id=$1',
      [otherId],
    );
    expect(await read(other)).toEqual(missing);
    await writer.query(
      "UPDATE auth_erasure SET consent_due_at=user_deleted_at+interval '310 seconds',source_route=1 WHERE id=$1",
      [otherId],
    );
    expect(await read(other)).toEqual(missing);
  } finally {
    await Promise.all([writer.end(), tail.end()]);
    fixture.close();
  }
}, 60_000);
