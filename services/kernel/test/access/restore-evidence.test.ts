import { expect, test } from 'bun:test';
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createPostgresAuthRestoreDatabaseOwner, verifyRecoveryImage, type PostgresRecoveryImage } from '@rezics/auth';
import { Pool } from 'pg';
import { capture } from '../../scripts/restore/capture.ts';
import {
  openEvidence,
  parseRecord,
  readPublicKey,
  readRecord,
  type ParticipantRecord,
  type RecoveryPlan,
  type RecoverySeal,
} from '../../scripts/restore/evidence.ts';
import { changeVaultGrant } from '../../scripts/vault-grant.ts';
import { vaultGrantorRegistration, withVaultGrantor } from '../../scripts/vault-grantor.ts';
import { ERASURE_PARTICIPANTS } from '../../src/access/contract/erasure.ts';
import { initializeRestoredHome } from '../../src/access/restore-erasure.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { cloneAuthDatabase } from '../support/auth-database.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { gateFixture } from './gates/gate-fixture.ts';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const invalid = 'Invalid restore evidence';
const mismatch = 'restore-lineage-mismatch';

function survivor(database: string): PostgresRecoveryImage {
  return {
    database,
    systemIdentifier: '778899',
    sourceTimeline: 3,
    timeline: 3,
    sourceLineage: hash(database),
    capturePoint: '0/FF',
    committedTail: '1/10',
    inventoryEntry: database,
    inventoryVersion: '1',
    priorIncarnation: null,
    incarnation: crypto.randomUUID(),
    mode: 'surviving',
  };
}

async function signed(path: string, record: unknown, key: KeyObject) {
  const bytes = JSON.stringify(record);
  await writeFile(path, bytes);
  await writeFile(path + '.sig', sign(null, Buffer.from(bytes), key));
  return hash(bytes);
}

async function withPlan(
  run: (input: {
    directory: string;
    recovery: KeyObject;
    custody: KeyObject;
    plan: RecoveryPlan;
    pin: string;
    open: (pin?: string, recovery?: KeyObject, custody?: KeyObject) => ReturnType<typeof openEvidence>;
  }) => Promise<void>,
) {
  const scratch = resolve(import.meta.dir, '../../../../.temp');
  await mkdir(scratch, { recursive: true });
  const directory = await mkdtemp(join(scratch, 'restore-evidence-'));
  try {
    const recovery = generateKeyPairSync('ed25519');
    const custody = generateKeyPairSync('ed25519');
    const root = join(directory, 'recovery.pem');
    await writeFile(root, recovery.publicKey.export({ type: 'spki', format: 'pem' }));
    const trusted = await readPublicKey(root);
    const plan: RecoveryPlan = {
      format: 'rezics.restore/v1',
      auth: { ...survivor('auth'), timeline: 4, mode: 'replayed' },
      tail: survivor('auth'),
      platform: survivor('platform'),
      main: survivor('main'),
      isolation: hash('isolation'),
      writerFence: hash('writers'),
      ownerInstallation: hash('installation'),
      proofInventory: hash('proofs'),
      backupCustody: hash('backup'),
      revocations: { kind: 'ledger', inventory: hash('ledger') },
    };
    const pin = await signed(join(directory, 'plan.json'), plan, recovery.privateKey);
    await run({
      directory,
      plan,
      pin,
      recovery: recovery.privateKey,
      custody: custody.privateKey,
      open: (expected = pin, first = trusted, second = custody.publicKey) =>
        openEvidence(directory, first, second, expected),
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('an independent pin and distinct signing roots prevent recovery inventory substitution', () =>
  withPlan(async ({ directory, plan, pin, recovery, open }) => {
    expect((await open()).plan).toEqual(plan);
    const path = join(directory, 'plan.json');
    const sameRoot = await readPublicKey(join(directory, 'recovery.pem'));
    await expect(open(pin, undefined, sameRoot)).rejects.toThrow(invalid);
    await expect(open(pin, generateKeyPairSync('ed25519').publicKey)).rejects.toThrow(invalid);

    // Both a byte-level change under the old signature and a valid replacement under the old pin fail.
    const changed = JSON.stringify(plan) + '\n';
    await writeFile(path, changed);
    await expect(open(hash(changed))).rejects.toThrow(invalid);
    const replacement = await signed(path, { ...plan, writerFence: hash('other') }, recovery);
    await expect(open()).rejects.toThrow(invalid);
    expect((await open(replacement)).hash).toBe(replacement);
    await rm(path + '.sig');
    await expect(open(replacement)).rejects.toMatchObject({ code: 'ENOENT' });

    for (const conflict of [
      { tail: { ...plan.tail, incarnation: plan.auth.incarnation } },
      { main: { ...plan.main, database: plan.platform.database } },
    ]) {
      const duplicate = await signed(path, { ...plan, ...conflict }, recovery);
      await expect(open(duplicate)).rejects.toThrow(invalid);
    }
  }));

type Exercise = Extract<RecoveryPlan['revocations'], { kind: 'exercise' }>;

async function captureExercise(directory: string) {
  const fixture = gateFixture('restore-grant', 121);
  const { pool } = fixture;
  const point = async () =>
    (await pool.query<{ lsn: string }>('SELECT pg_current_wal_insert_lsn()::text AS lsn')).rows[0]!.lsn;
  try {
    await fixture.start(['access:grant', 'gate:any', 'gate:vault'], {});
    const governor = await fixture.person('restore_governor', ['access:grant', 'gate:any']);
    await fixture.bootstrap(governor.accountId);
    const reader = await fixture.person('restore_reader', ['gate:vault']);
    const probe = await fixture.person('restore_probe', ['gate:vault']);
    const partition = partitionOf(routeOf(probe.accountId)!);
    const home = async () =>
      (
        await pool.query(
          'SELECT initialized, head::text AS "highWater" FROM access.auth_erasure_source WHERE partition_no=$1',
          [partition],
        )
      ).rows;
    expect(await home()).toEqual([]);
    expect(await initializeRestoredHome(pool, partition, Date.now() + 5000)).toBe(true);
    expect(await home()).toEqual([{ initialized: true, highWater: '0' }]);
    const ids: Record<string, string> = {
      RESTORE_GOVERNOR_ID: governor.accountId,
      RESTORE_READER_ID: reader.accountId,
      RESTORE_FIRST_ERASURE_ID: probe.accountId,
    };
    const env = (name: string) => ids[name]!;
    const issuer = await fixture.registerClient(vaultGrantorRegistration);
    return await withVaultGrantor(
      fixture.auth.issuer,
      governor.accountId,
      issuer.password,
      async (bearer) => {
        const change = (op: 'grant' | 'revoke', id: string, key: string) =>
          changeVaultGrant(pool, bearer, op, id, key, fixture.auth);
        const grant = await change('grant', reader.accountId, Bun.randomUUIDv7());
        await capture('capture-grant', pool, directory, env);
        const unrelated = await change('grant', probe.accountId, Bun.randomUUIDv7());
        const capturePoint = await point();
        // Local disposable clusters can use asynchronous commit. Wait for the actual cut to flush.
        const deadline = Date.now() + 5000;
        while (
          !(await pool.query('SELECT 1 WHERE pg_current_wal_flush_lsn() >= $1::pg_lsn', [capturePoint])).rowCount
        ) {
          if (Date.now() >= deadline) throw new Error('Exercise backup cut did not flush');
          await Bun.sleep(20);
        }
        await capture('capture-active', pool, directory, env);
        const revoke = await change('revoke', reader.accountId, grant.transactionId);
        const lateCut = await point();
        await change('revoke', probe.accountId, unrelated.transactionId);
        await capture('capture-revoke', pool, directory, env);
        const exercise = parseRecord(await readRecord(join(directory, 'exercise.json'))) as Exercise;
        expect(exercise.original.grantTransactionId).toBe(grant.transactionId);
        expect(exercise.receipt.transactionId).toBe(revoke.transactionId);
        expect(exercise.deletion).toMatchObject({ accountId: probe.accountId, partition, highWater: '0' });
        expect(BigInt(exercise.receipt.capture.position)).toBeGreaterThan(BigInt(exercise.original.position));
        const bounds = await pool.query(
          'SELECT 1 WHERE $1::pg_lsn < $2::pg_lsn AND $2 <= $3::pg_lsn AND $3 < $4::pg_lsn AND $4 < $5::pg_lsn',
          [exercise.capturedAt, capturePoint, exercise.activeFrom, lateCut, exercise.revokedBy],
        );
        expect(bounds.rowCount).toBe(1);
        return { exercise, capturePoint, lateCut };
      },
      issuer.send,
    );
  } finally {
    await fixture.close();
  }
}

test(
  'a late receipt observation cannot prove the original Vault grant was live at the backup cut',
  () =>
    withPlan(async ({ directory, plan, recovery, open }) => {
      const { exercise, capturePoint, lateCut } = await captureExercise(directory);
      const { database, sourceTimeline, systemIdentifier, original, receipt, deletion } = exercise;
      const platform: PostgresRecoveryImage = {
        ...plan.platform,
        database,
        systemIdentifier,
        sourceTimeline,
        timeline: sourceTimeline + 1,
        mode: 'replayed',
        capturePoint,
        committedTail: exercise.revokedBy,
      };
      const check = async (revocations: Exercise, target = platform) =>
        open(await signed(join(directory, 'plan.json'), { ...plan, platform: target, revocations }, recovery));
      expect((await check(exercise)).plan.revocations).toEqual(exercise);
      await expect(check(exercise, { ...platform, mode: 'surviving', timeline: sourceTimeline })).rejects.toThrow(
        invalid,
      );
      // The original revoke already committed before this cut, but its receipt was read afterward.
      await expect(check(exercise, { ...platform, capturePoint: lateCut })).rejects.toThrow(mismatch);
      await expect(check({ ...exercise, capturedAt: lateCut })).rejects.toThrow(mismatch);
      await expect(check({ ...exercise, activeFrom: exercise.capturedAt })).rejects.toThrow(mismatch);
      await expect(check(exercise, { ...platform, committedTail: lateCut })).rejects.toThrow(mismatch);
      await expect(check({ ...exercise, revokedBy: exercise.activeFrom })).rejects.toThrow(invalid);
      for (const change of [
        { database: database + '_other' },
        { deletion: { ...deletion, partition: deletion.partition ^ 1 } },
        { deletion: { ...deletion, sourceEpoch: 0 } },
        {
          deletion: { ...deletion, accountId: original.readerId, partition: partitionOf(routeOf(original.readerId)!) },
        },
        { original: { ...original, grantTransactionId: newId(0) } },
        { original: { ...original, position: receipt.position } },
        { receipt: { ...receipt, epoch: receipt.epoch + 1 } },
        { receipt: { ...receipt, position: receipt.capture.position } },
        { receipt: { ...receipt, position: '0' + receipt.position } },
        { receipt: { ...receipt, position: '9223372036854775808' } },
      ])
        await expect(check({ ...exercise, ...change })).rejects.toThrow(invalid);
    }),
  120_000,
);

test('custody, erased mail and the final seal must independently match the pinned plan and exact work', () =>
  withPlan(async ({ directory, pin, recovery, custody, open }) => {
    const evidence = await open();
    const cutId = crypto.randomUUID();
    const obligation = {
      route: 84,
      accountId: newId(84),
      version: 3,
      at: '2026-03-01 09:00:00.234567+00',
      minimumAuthnEpoch: '17',
      receiptId: newId(84),
      ordinal: '9007199254740993',
    };
    const closure = {
      format: 'rezics.restore-custody/v1',
      planDigest: pin,
      cutId,
      obligation,
      controlRevision: '5',
      physicalClosure: hash('physical'),
      receivingClosure: hash('receiver'),
      externalClosure: hash('external'),
    };
    const read = () => evidence.closure(cutId, obligation, '5');
    await mkdir(join(directory, 'custody'));
    const path = join(directory, 'custody', obligation.accountId + '.json');
    await signed(path, closure, recovery);
    await expect(read()).rejects.toThrow(invalid);
    const receipt = await signed(path, closure, custody);
    expect((await read()).hash).toBe(receipt);
    await checkParticipants(directory, evidence, obligation.accountId, receipt, recovery, custody);
    await expect(evidence.closure(cutId, obligation, '6')).rejects.toThrow(invalid);
    await expect(evidence.closure(cutId, { ...obligation, ordinal: '9007199254740992' }, '5')).rejects.toThrow(invalid);
    await signed(path, { ...closure, obligation: { ...obligation, receiptId: newId(84) } }, custody);
    await expect(read()).rejects.toThrow(invalid);

    const mail = { accountId: obligation.accountId, deliveryId: crypto.randomUUID(), kind: 'changed' as const };
    await mkdir(join(directory, 'mail'));
    const file = join(directory, 'mail', hash(JSON.stringify([mail.accountId, mail.deliveryId, mail.kind])) + '.json');
    const erased = {
      ...mail,
      format: 'rezics.restore-mail/v1',
      planDigest: pin,
      state: 'erased',
      receipt: hash('mail'),
    };
    await signed(file, { ...erased, state: 'accepted' }, custody);
    await expect(evidence.email(mail)).rejects.toThrow(invalid);
    await signed(file, erased, custody);
    expect(await evidence.email(mail)).toEqual({ ...mail, state: 'erased' });

    const freezeRequest = crypto.randomUUID();
    await expect(evidence.seal(cutId, freezeRequest)).rejects.toMatchObject({ code: 'ENOENT' });
    const seal: RecoverySeal = {
      format: 'rezics.restore-seal/v1',
      planDigest: pin,
      cutId,
      freezeRequest,
      issuedAt: Date.now() - 5000,
      expiresAt: Date.now() + 60000,
      freeze: hash('freeze'),
      oldWritersExcluded: hash('old'),
      retiredProofsRejected: hash('retired'),
      replacementProofsVerified: hash('replacement'),
      erasureProbes: hash('probes'),
      livingAccountProbe: hash('living'),
      replicaInventory: hash('replicas'),
      subjectCensus: hash('subjects'),
      liveCopyLineage: hash('lineage'),
      deploymentGate: hash('gate'),
    };
    const sealPath = join(directory, 'seal.json');
    const sealHash = await signed(sealPath, seal, recovery);
    expect((await evidence.seal(cutId, freezeRequest)).hash).toBe(sealHash);
    // Same image and same cut, but the operator returned to mutable replay.
    await expect(evidence.seal(cutId, crypto.randomUUID())).rejects.toThrow(invalid);
    for (const changed of [
      { cutId: crypto.randomUUID() },
      { planDigest: hash('other') },
      { expiresAt: Date.now() - 1 },
    ]) {
      await signed(sealPath, { ...seal, ...changed }, recovery);
      await expect(evidence.seal(cutId, freezeRequest)).rejects.toThrow(invalid);
    }
  }));

async function checkParticipants(
  directory: string,
  evidence: Awaited<ReturnType<typeof openEvidence>>,
  accountId: string,
  custodyDigest: string,
  recovery: KeyObject,
  custody: KeyObject,
) {
  const path = join(directory, 'participants', accountId + '.json');
  const read = () => evidence.participants(accountId, custodyDigest);
  await mkdir(join(directory, 'participants'));
  await expect(read()).rejects.toMatchObject({ code: 'ENOENT' });
  const participants: ParticipantRecord['participants'] = Object.fromEntries(
    ERASURE_PARTICIPANTS[1].map((name) => [name, { outcome: 'none' as const, receipt: hash(name) }]),
  );
  participants['main-shared-history'] = { outcome: 'erased', receipt: hash('main-shared-history') };
  const record: ParticipantRecord = {
    format: 'rezics.restore-participants/v1',
    custodyDigest,
    mainRevision: '9223372036854775807',
    participants,
  };
  await signed(path, record, recovery);
  await expect(read()).rejects.toThrow(invalid);
  const pin = await signed(path, record, custody);
  expect(await read()).toEqual({ record, hash: pin });
  await expect(evidence.participants(accountId, hash('replacement-custody'))).rejects.toThrow(invalid);
  for (const change of [
    { mainRevision: '9223372036854775808' },
    { mainRevision: '0' },
    { participants: { ...participants, 'main-shared-history': undefined } },
    { participants: { ...participants, auth: { outcome: 'pending', receipt: hash('auth') } } },
    { participants: { ...participants, extra: participants.auth } },
  ]) {
    await signed(path, { ...record, ...change }, custody);
    await expect(read()).rejects.toThrow(invalid);
  }
}

async function withAuthImage(run: (reader: Pool, image: PostgresRecoveryImage, writer: Pool) => Promise<void>) {
  const db = await cloneAuthDatabase('evidence');
  const writer = new Pool({ connectionString: db.url, max: 1 });
  const reader = new Pool({ connectionString: db.url, max: 1, options: '-c default_transaction_read_only=on' });
  try {
    await writer.query(await Bun.file(new URL('../../scripts/restore/stamp.sql', import.meta.url)).text());
    const stamp = (
      await reader.query<
        Pick<
          PostgresRecoveryImage,
          'database' | 'systemIdentifier' | 'timeline' | 'incarnation' | 'priorIncarnation' | 'committedTail'
        >
      >(`SELECT current_database() AS database,(pg_control_system()).system_identifier::text AS "systemIdentifier",
       (pg_control_checkpoint()).timeline_id AS timeline,incarnation,prior_incarnation AS "priorIncarnation",
       pg_current_wal_flush_lsn()::text AS "committedTail" FROM restore_operations.incarnation WHERE singleton`)
    ).rows[0]!;
    await run(
      reader,
      {
        ...survivor(stamp.database),
        ...stamp,
        sourceTimeline: stamp.timeline,
        capturePoint: stamp.committedTail,
      },
      writer,
    );
  } finally {
    await closeDatabaseResources(
      () => writer.end(),
      () => reader.end(),
      db.close,
    );
  }
}

test(
  'PostgreSQL evidence binds the exact materialization, timeline and flushed WAL through the committed tail',
  () =>
    withAuthImage(async (reader, tail, writer) => {
      const verify = (image: PostgresRecoveryImage) => verifyRecoveryImage(reader, image, Date.now() + 5000);
      await verify(tail);
      await expect(verify({ ...tail, mode: 'replayed' })).rejects.toThrow(mismatch);
      for (const changed of [
        { systemIdentifier: tail.systemIdentifier === '1' ? '2' : '1' },
        { priorIncarnation: crypto.randomUUID() },
        { sourceTimeline: tail.timeline + 1, timeline: tail.timeline + 1 },
        { committedTail: 'FFFFFFFF/FFFFFFFF' },
        { committedTail: '0/1' },
      ])
        await expect(verify({ ...tail, ...changed })).rejects.toThrow(mismatch);

      await withAuthImage(async (other, fresh) => {
        await verifyRecoveryImage(other, fresh, Date.now() + 5000);
        await expect(verify({ ...tail, incarnation: fresh.incarnation })).rejects.toThrow(mismatch);
        await expect(verify({ ...tail, database: fresh.database })).rejects.toThrow(mismatch);
      });

      // A second pool on the same survivor cannot stand in for an independently promoted image.
      const image: PostgresRecoveryImage = {
        ...tail,
        incarnation: crypto.randomUUID(),
        mode: 'replayed',
        timeline: tail.timeline + 1,
      };
      const owner = (source: PostgresRecoveryImage) =>
        createPostgresAuthRestoreDatabaseOwner({
          image,
          tail: source,
          tailDatabase: reader,
          planDigest: hash('inventory'),
        });
      for (const changed of [
        { incarnation: image.incarnation },
        { sourceLineage: hash('another') },
        { committedTail: 'FFFFFFFF/FFFFFFFF' },
      ])
        expect(() => owner({ ...tail, ...changed })).toThrow(mismatch);
      const restore = owner(tail);
      for (const database of [reader, writer])
        expect(await restore.verifyRestoredDatabase({ database, generation: image.incarnation })).toEqual({
          pending: mismatch,
        });
    }),
  60_000,
);
