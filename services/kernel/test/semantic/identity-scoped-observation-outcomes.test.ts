import { expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { digestLibraryIdentityValue } from '../../src/library/identity-native-planner.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  createNativeLibrarySourceCustody,
  type NativeSourceFrontier,
  type NativeSourceIdentity,
} from '../../src/library/native-source-custody.ts';
import { readNativeCollectionMetadata } from '../../src/library/collection-source-native.ts';
import { builtinCollectionId } from '../../src/library/builtin-identity.ts';
import { nativeSourceIdentity } from '../../src/library/canonical-source-store.ts';
import { createLibraryIdentityEpochReceiver } from '../../src/library/module.ts';
import { advanceScheduledLibraryIdentityOwnerPublication } from '../../src/library/identity-owner-canonical-publication.ts';
import { libraryIdentityRoles } from '../../src/library/owner-identity.ts';
import { stepOwnerIndex } from '../../src/library/owner-index.ts';
import { OWNER_INDEX_WORKFLOW } from '../../src/library/owner-index-work.ts';
import { runOperationalTransaction } from '../../src/command/operational.ts';
import { createWorkClient } from '../../src/work/client.ts';
import {
  advanceScheduledIdentityScopeRepair,
  createIdentityScopedObservations,
  identityScopeAddress,
} from '../../src/semantic/identity-scoped-observations.ts';
import { identityEpochStore } from '../../src/semantic/identity-epoch-store.ts';
import {
  stepIdentityEpochAdmission,
  cancelIdentityEpochAdmission,
} from '../../src/semantic/identity-epoch-admission.ts';
import { readIdentityPrearmTicket } from '../../src/semantic/identity-epoch-prearm-contract.ts';
import {
  identitySourceConsumerLibraryWork,
  withIdentitySourceConsumerMaintenance,
} from '../../src/semantic/identity-source-consumer-maintenance.ts';
import type { IdentityScopeKey, IdentityScopeObservation } from '../../src/semantic/identity-scope-types.ts';
import { epochFixture, digest, release, type EpochFixture } from './support/identity-epoch.ts';
import { libraryCutoverInput } from './support/identity-epoch-cutover.ts';

// The existing native Source fixture allowance; admission's own preparation work is separate.
const sourceWork = () => ({
  deadline: Date.now() + 5000,
  allowance: {
    reservationId: randomUUID(),
    remaining: {
      candidateKeys: 100,
      identityMetadataRows: 0,
      nativeRows: 100000,
      nativePoints: 1000,
      witnessKeys: 100,
      statements: 100,
      bytes: 1024 * 1024,
      emptySeeks: 100,
    },
  },
});
async function observe(f: EpochFixture, original: string): Promise<IdentityScopeObservation> {
  const library = await libraryCutoverInput(f, [original]);
  const route = routeOf(library.collection.id)!;
  const metadata = await readNativeCollectionMetadata(
    f.pool,
    { route, collectionId: library.collection.id },
    sourceWork(),
  );
  if (!metadata.metadata) throw new Error('Missing actual committed Collection metadata');
  const owner = (await f.pool.query('SELECT epoch FROM core.partition WHERE partition_no=$1', [partitionOf(route)]))
    .rows[0];
  const identity: NativeSourceIdentity = {
    route,
    collectionId: library.collection.id,
    accountId: library.account,
    incarnation: metadata.metadata.incarnation,
    generation: metadata.metadata.sourceGeneration,
    scope: 'curated',
    ownerEpoch: owner.epoch,
    receivingEpoch: '1',
    effectKey: randomUUID(),
  };
  return registerCapturedSource(f, { source: { kind: 'library', identity }, scopeId: randomUUID() });
}
async function registerCapturedSource(
  f: EpochFixture,
  key: IdentityScopeKey & { source: { kind: 'library'; identity: NativeSourceIdentity } },
  work = sourceWork,
): Promise<IdentityScopeObservation> {
  const { identity } = key.source;
  const custody = createNativeLibrarySourceCustody({ pool: f.pool });
  let frontier: NativeSourceFrontier | null = null;
  for (let page = 0; page < 100; page++) {
    const result = await custody.capturePage({ ...work(), identity, frontier, limit: 1 });
    expect(result.status).toBe('pending');
    if (result.status !== 'pending') throw new Error(`Native Source capture unavailable: ${result.reason}`);
    frontier = result.frontier;
    if (frontier.driver === 'done') break;
  }
  if (!frontier || frontier.driver !== 'done') throw new Error('Finite native capture did not exhaust');
  const captured = await custody.finishCapture({ ...work(), identity, frontier });
  expect(captured.status).toBe('complete');
  if (captured.status !== 'complete') throw new Error('Native Source capture did not retain its receipt');
  const sealedFrontier = frontier;
  const observations = createIdentityScopedObservations(f.pool);
  for (let step = 0; step < 100; step++) {
    const deadline = work().deadline;
    const result = await withIdentitySourceConsumerMaintenance({ pool: f.pool, env: {} }, { deadline }, () =>
      observations.register({
        key,
        capture: { kind: 'library', capture: captured.capture, frontier: sealedFrontier, allowance: work().allowance },
        deadline,
      }),
    );
    if (result.status === 'registered') return result.observation;
    expect(result.status, 'native capture must enroll through the real Source producer').toBe('pending');
  }
  throw new Error('Finite native registration did not finish');
}
async function prepare(f: EpochFixture, original: string, terminal: string, key = randomUUID()) {
  const actor = await f.actor();
  return identityEpochStore().prepareAdmission(
    f.pool,
    {
      basis: { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
      authorization: await f.authorization('subject:merge'),
      deadline: Date.now() + 5000,
    },
    {
      intent: { kind: 'merge', redirected: original, survivor: terminal, release: release.digest },
      receipt: {
        kind: 'subject.merge',
        command: { actorAccountId: actor.accountId, kind: 'subject.merge', key, digest: digest(key) },
      },
    },
  );
}

test('ordinary Source repair uses the copied pending ticket and its exact logical Everything capture to seal a plan', async () => {
  const f = await epochFixture();
  try {
    const route = 0xac10;
    const home = partitionOf(route);
    const original = (await f.create('Logical Source repair original', route)).id;
    const terminal = (await f.create('Logical Source repair survivor', route)).id;
    const { account } = await libraryCutoverInput(f, []);
    const collectionId = builtinCollectionId(account, { kind: 'everything' });
    await f.pool.query(
      `INSERT INTO library.entry_clear(route,account_id,subject_id,owner_write_seq,transaction_id)
       VALUES($1,$2,$3,1,$5),($1,$2,$4,2,$5)`,
      [route, account, original, terminal, randomUUID()],
    );
    const liveLabel = newId(route);
    const dormantLabel = newId(route);
    const unidentifiedLabel = newId(route);
    const liveAssignment = randomUUID();
    const dormantAssignment = randomUUID();
    await f.pool.query(
      `INSERT INTO library.personal_label(route,account_id,label_id,normalized_name,revision,created_at,updated_at,
        transaction_id,deleted_at,purge_after)
       VALUES($1,$2,$3,'logical active',1,now(),now(),$6,NULL,NULL),
             ($1,$2,$4,'logical dormant',2,now(),now(),$6,now(),now()+interval '720 hours'),
             ($1,$2,$5,'logical unidentified',1,now(),now(),$6,NULL,NULL)`,
      [route, account, liveLabel, dormantLabel, unidentifiedLabel, randomUUID()],
    );
    await f.pool.query(
      `INSERT INTO library.label_assignment(route,account_id,subject_id,label_id,revision,created_at,updated_at,
        transaction_id,slot_no,assignment_id,deleted_at,purge_after)
       VALUES($1,$2,$3,$4,1,now(),now(),$5,NULL,NULL,now(),now()+interval '720 hours')`,
      [route, account, original, unidentifiedLabel, randomUUID()],
    );
    await f.pool.query(
      `INSERT INTO library.label_assignment(route,account_id,subject_id,label_id,revision,created_at,updated_at,
        transaction_id,slot_no,assignment_id)
       VALUES($1,$2,$3,$4,1,now(),now(),$6,0,$7),($1,$2,$3,$5,1,now(),now(),$6,1,$8)`,
      [route, account, original, liveLabel, dormantLabel, randomUUID(), liveAssignment, dormantAssignment],
    );
    const client = await createWorkClient(f.pool.options.connectionString!, f.pool);
    try {
      let ready = false;
      for (let page = 0; page < 8 && !ready; page++) {
        const frontier = await runOperationalTransaction(
          f.pool,
          { mode: 'work-step', partition: home, kind: OWNER_INDEX_WORKFLOW, accounts: [account], workClient: client },
          (tx) => stepOwnerIndex(tx, account),
        );
        ready = frontier.phase === 'ready';
      }
      expect(ready).toBe(true);
    } finally {
      await client.close();
    }
    const { metadata } = await readNativeCollectionMetadata(f.pool, { route, collectionId }, sourceWork());
    expect(metadata?.createdAt).toBeNull();
    if (!metadata) throw new Error('Missing native logical Source');
    const identity = nativeSourceIdentity(metadata);
    const work = () => {
      const input = sourceWork();
      input.allowance.remaining.identityMetadataRows = 128;
      return input;
    };
    const key = { source: { kind: 'library' as const, identity }, scopeId: 'collection-source' };
    const registered = await registerCapturedSource(f, key, work);
    const repair = () => advanceScheduledIdentityScopeRepair({ pool: f.pool, env: {} }, key);
    const advancePublication = () =>
      advanceScheduledLibraryIdentityOwnerPublication(
        { pool: f.pool, env: {} },
        { route, collectionId, accountId: account },
      );
    const job = await prepare(f, original, terminal);
    expect(partitionOf(routeOf(job.jobId)!)).toBe(home);
    const observations = createIdentityScopedObservations(f.pool);
    const plan = async () =>
      (
        await f.pool.query(
          `SELECT p.state,p.capture_id,p.source_identity,q.exhausted,q.owner_readback,p.generation::text
           FROM library.identity_scope_plan p
           LEFT JOIN library.identity_epoch_participant_scope q ON q.partition_no=$1 AND q.job_id=p.job_id
            AND q.job_epoch=p.job_epoch AND (q.source_route,q.source_id,q.plan_key)=(p.route,p.collection_id,p.plan_key)
           WHERE p.route=$2 AND p.collection_id=$3 AND p.job_id=$4`,
          [home, route, collectionId, job.jobId],
        )
      ).rows;
    await repair();
    expect(await plan()).toHaveLength(0);
    for (let step = 0; step < 100; step++)
      if ((await stepIdentityEpochAdmission(f.pool, job)).state === 'pending') break;
    expect((await identityEpochStore().readJob(f.pool, job))?.state).toBe('pending');
    expect(
      (
        await f.pool.query(
          `SELECT 1 FROM semantic.identity_epoch_prearm_custody
           WHERE partition_no=$1 AND job_id=$2 AND NOT empty AND source_receipt IS NOT NULL`,
          [home, job.jobId],
        )
      ).rowCount,
    ).toBeGreaterThan(0);
    for (let page = 0; page < 40; page++) {
      await repair();
      if ((await plan())[0]?.state === 'sealed') break;
    }
    expect(await plan()).toMatchObject([
      {
        state: 'sealed',
        capture_id: registered.captureId,
        source_identity: identity,
        exhausted: false,
        owner_readback: { state: 'scanning' },
      },
    ]);
    const receiver = createLibraryIdentityEpochReceiver({
      pool: f.pool,
      frame: { libraryWork: identitySourceConsumerLibraryWork },
    });
    const receive = () =>
      withIdentitySourceConsumerMaintenance(
        { pool: f.pool, env: {}, independentLibraryReceiver: true },
        { deadline: work().deadline },
        (context) => receiver.step(job, context),
      );
    // Ignore the first committed owner result to exercise ordinary recovery from its saved cursor.
    for (let turn = 0; turn < 48; turn++) {
      await receive();
      if ((await plan())[0]?.owner_readback.fold) break;
    }
    const [first, second] = [original, terminal].sort() as [string, string];
    const saved = (await plan())[0]!;
    expect(saved).toMatchObject({
      exhausted: true,
      owner_readback: {
        state: 'scanning',
        fold: {
          generation: saved.generation,
          frontier: { canonical: terminal, original: first },
          winner: { original: first, sequence: first === terminal ? '2' : '1', kind: 'clear' },
          digest: null,
        },
      },
    });
    // The manifest keeps native label keys. The generation and support use serving assignment keys.
    expect(
      (
        await f.pool.query(
          `SELECT e.operation->'raw'->>'factId' AS label,e.operation->'labelReference' AS reference
           FROM library.identity_scope_plan p JOIN library.identity_scope_effect e USING(route,collection_id,plan_key)
           WHERE (p.route,p.collection_id,p.generation)=($1,$2,$3)
             AND e.disposition='NEW' AND e.operation->'raw'->>'driver'='label'
           ORDER BY label`,
          [route, collectionId, saved.generation],
        )
      ).rows,
    ).toEqual(
      [
        { label: liveLabel, reference: { kind: 'assignment', assignmentId: liveAssignment } },
        { label: dormantLabel, reference: { kind: 'assignment', assignmentId: dormantAssignment } },
        { label: unidentifiedLabel, reference: { kind: 'deleted-without-assignment' } },
      ].sort((a, b) => a.label.localeCompare(b.label)),
    );
    expect(
      (
        await f.pool.query(
          `SELECT fact_id::text FROM library.canonical_source_reference
           WHERE (route,collection_id,generation,canonical_subject_id,stored_subject_id,driver)=($1,$2,$3,$4,$5,$6)
           ORDER BY fact_id`,
          [route, collectionId, saved.generation, terminal, original, libraryIdentityRoles.indexOf('label')],
        )
      ).rows.map((row) => row.fact_id),
    ).toEqual([liveAssignment, dormantAssignment].sort());
    expect(
      (
        await f.pool.query(
          `SELECT canonical_subject_id::text AS terminal,stored_subject_id::text AS original,label_id::text AS label
           FROM library.identity_scope_label_absence WHERE (route,collection_id,generation)=($1,$2,$3)`,
          [route, collectionId, saved.generation],
        )
      ).rows,
    ).toEqual([{ terminal, original, label: unidentifiedLabel }]);
    expect(
      (
        await f.pool.query(
          `SELECT fact_id::text FROM library.owner_identity_candidate_support
           WHERE (partition_no,owner_id,canonical_id,original_id,source_id,incarnation,role)=($1,$2,$3,$4,$5,$6,'label')`,
          [home, account, terminal, original, collectionId, identity.incarnation],
        )
      ).rows,
    ).toEqual([{ fact_id: liveAssignment }]);
    expect(await receive()).toMatchObject({ state: 'owner-readback-progress' });
    expect((await plan())[0]?.owner_readback).toMatchObject({
      state: 'scanning',
      fold: {
        frontier: { canonical: terminal, original: second },
        winner: { original: terminal, sequence: '2', kind: 'clear' },
      },
    });
    expect(await receive()).toMatchObject({ state: 'owner-readback-progress' });
    const readback = {
      state: 'folded',
      generation: saved.generation,
      digest: createHash('sha256')
        .update(JSON.stringify([null, terminal, [terminal, '2', 'clear']]))
        .digest('hex'),
    };
    expect((await plan())[0]?.owner_readback).toEqual(readback);
    // Discard the first verification result. The second turn must resume its saved native cursor.
    await receive();
    const verification = (await plan())[0]?.owner_readback.verification;
    expect(verification).toMatchObject({
      state: 'scanning',
      sealTransactionId: expect.any(String),
      fold: {
        generation: saved.generation,
        frontier: { canonical: terminal, original: first },
        winner: { original: first, sequence: first === terminal ? '2' : '1', kind: 'clear' },
      },
    });
    expect(await receive()).toMatchObject({ state: 'owner-readback-progress' });
    const compared = (await plan())[0]?.owner_readback;
    expect(compared.verification).toMatchObject({
      fold: {
        frontier: { canonical: terminal, original: second },
        winner: { original: terminal, sequence: '2', kind: 'clear' },
      },
    });
    const replaceExpectedDigest = async (digest: string) => {
      const result = await f.pool.query(
        `UPDATE library.identity_epoch_participant_scope SET owner_readback=jsonb_set(owner_readback,'{digest}',to_jsonb($6::text))
         WHERE (partition_no, job_id, job_epoch, source_route, source_id)=($1,$2,$3,$4,$5)`,
        [home, job.jobId, job.epoch.toString(), route, collectionId, digest],
      );
      expect(result.rowCount).toBe(1);
    };
    await replaceExpectedDigest('0'.repeat(64));
    expect(await receive()).toMatchObject({ state: 'owner-readback-blocked' });
    expect((await plan())[0]?.owner_readback.verification).toEqual(compared.verification);
    await replaceExpectedDigest(readback.digest);
    expect(await receive()).toMatchObject({ state: 'owner-readback-progress' });
    const matched = {
      ...readback,
      verification: { state: 'matched', sealTransactionId: verification.sealTransactionId },
    };
    expect((await plan())[0]?.owner_readback).toEqual(matched);
    expect(await advancePublication()).toBe(false);
    // Keep the published same-home projection explicit so its old checkpoints still replay.
    const admittedInputs = (
      await f.pool.query<{ prearm_sequence: string }>(
        `SELECT terminal::text,generation::text,basis_version::text,control_partition,owner_epoch,
          prearm_sequence::text,prearm_transaction_id::text,prearm_epoch,prearm_position::text
         FROM semantic.identity_epoch_input WHERE (partition_no,job_id)=($1,$2)
         ORDER BY terminal LIMIT 3`,
        [home, job.jobId],
      )
    ).rows;
    const [admission] = (
      await f.pool.query<{ recorded_transaction_id: string; scope_digest: string }>(
        `SELECT recorded_transaction_id::text,scope_digest FROM semantic.identity_epoch_job
         WHERE (partition_no,job_id,epoch)=($1,$2,$3)`,
        [home, job.jobId, job.epoch.toString()],
      )
    ).rows;
    if (!admission) throw new Error('Missing exact admitted directory job');
    const publishedInputDigest = digestLibraryIdentityValue([
      job,
      admission.recorded_transaction_id,
      admission.scope_digest,
      admittedInputs,
    ]);
    const pageCount = admittedInputs.reduce((total, row) => total + Number(row.prearm_sequence), 0);
    expect(pageCount).toBeGreaterThan(admittedInputs.length);
    const directorySteps = () =>
      f.pool.query(
        `SELECT s.frontier FROM semantic.identity_epoch_step s
         JOIN semantic.identity_epoch_native_commit n
           ON (n.partition_no,n.transaction_id,n.epoch,n.position)=(s.partition_no,s.transaction_id,s.native_epoch,s.native_position)
         WHERE (s.partition_no,s.job_id,s.job_epoch)=($1,$2,$3)
           AND s.step='library-private-follow-counts' AND s.state='more' AND n.xmin=s.xmin
           AND s.frontier->'after'->>0='library-prearm-directory'
         ORDER BY (s.frontier->'after'->>3)::numeric`,
        [home, job.jobId, job.epoch.toString()],
      );
    // Lose the first response. Each subsequent delivery reads its committed predecessor.
    await receive();
    expect((await directorySteps()).rows[0]?.frontier.after[1]).toBe(publishedInputDigest);
    for (let page = 1; page < pageCount; page++) expect(await receive()).toMatchObject({ state: 'directory-progress' });
    const directory = (await directorySteps()).rows.map((row) => row.frontier);
    expect(directory.map((frontier) => frontier.after[3])).toEqual(
      Array.from({ length: pageCount }, (_, index) => String(index + 1)),
    );
    expect(directory.at(-1)).toMatchObject({
      segment: admittedInputs.length,
      after: [
        'library-prearm-directory',
        publishedInputDigest,
        '0',
        String(pageCount),
        String(pageCount - admittedInputs.length),
        expect.stringMatching(/^[0-9a-f]{64}$/),
        expect.stringMatching(/^[0-9a-f]{64}$/),
      ],
    });
    expect(await receive()).toMatchObject({ state: 'owner-readback-blocked' });
    expect((await directorySteps()).rowCount).toBe(pageCount);
    expect((await plan())[0]?.owner_readback).toEqual(matched);
    // The installed repair turn must produce the real Semantic scope finish under its own live frame.
    let ready: IdentityScopeObservation | undefined;
    for (let turn = 0; turn < 24; turn++) {
      const result = await repair();
      if (result.status !== 'repaired') continue;
      ready = result.observation;
      break;
    }
    if (!ready) throw new Error('Scheduled repair did not restore the exact logical Source scope');
    expect(ready.captureId).toBe(registered.captureId);
    expect(ready.committedRevision).toBeGreaterThan(registered.committedRevision);
    expect(await observations.revalidate({ key, expected: ready, deadline: work().deadline })).toMatchObject({
      status: 'current',
      observation: ready,
    });
    const scope = identityScopeAddress(key);
    expect(
      (
        await f.pool.query(
          `SELECT n.purpose, c.seal->'receipt'->>'transactionId' AS seal_transaction_id
           FROM semantic.identity_scope_attempt a
           JOIN semantic.identity_scope_completion c USING(partition_no,source_key,scope_id,registration,job_id,job_epoch)
           JOIN semantic.identity_epoch_native_commit n ON n.partition_no=a.partition_no
             AND n.transaction_id=a.transaction_id AND n.xmin=a.xmin AND n.xmin=c.xmin
           WHERE (a.partition_no,a.source_key,a.scope_id,a.job_id,a.job_epoch)=($1,$2,$3,$4,$5)
             AND a.state='finished' AND c.complete AND c.capture_id=$6`,
          [scope.partition, scope.source, scope.scope, job.jobId, job.epoch.toString(), ready.captureId],
        )
      ).rows,
    ).toEqual([{ purpose: 'identity-scope-finish', seal_transaction_id: verification.sealTransactionId }]);
    // A retained seal with the previous Label encoding keeps its custody and remains ineligible.
    const generationKey = [route, collectionId, saved.generation];
    const priorBasis = (
      await f.pool.query(
        `UPDATE library.canonical_source_generation SET basis=basis-'labelReferenceEncoding'
         WHERE (route,collection_id,generation)=($1,$2,$3) RETURNING basis`,
        generationKey,
      )
    ).rows[0]!.basis;
    expect(await advancePublication()).toBe(false);
    expect((await plan())[0]?.owner_readback).toEqual(matched);
    await f.pool.query(
      `UPDATE library.canonical_source_generation SET basis=$4::jsonb
       WHERE (route,collection_id,generation)=($1,$2,$3)`,
      [...generationKey, JSON.stringify({ ...priorBasis, labelReferenceEncoding: 'native-assignment-v1' })],
    );
    // Lose the staging return and recover only by rereading its native transaction.
    await advancePublication();
    const staged = (await plan())[0]?.owner_readback.publication;
    const [copiedTicket] = (
      await f.pool.query(
        `SELECT p.generation::text,p.sequence::text,c.transaction_id::text AS "transactionId"
         FROM semantic.identity_epoch_prearm_custody c
         JOIN semantic.identity_epoch_prearm_page p ON (p.partition_no,p.page_id)=(c.directory_partition,c.page_id)
         WHERE c.partition_no=$1 AND c.job_id=$2 AND p.capture_id=$3 AND c.source_receipt IS NOT NULL
         ORDER BY p.transaction_id,p.page_id LIMIT 1`,
        [home, job.jobId, ready.captureId],
      )
    ).rows;
    expect(copiedTicket).toBeDefined();
    expect(directory.some((frontier) => frontier.after[6] === digestLibraryIdentityValue(copiedTicket))).toBe(true);
    expect(staged).toMatchObject({
      state: 'staged',
      basis: {
        captureId: ready.captureId,
        captureRevision: ready.committedRevision.toString(),
        readyTransactionId: expect.any(String),
        copiedTicket,
      },
      transactionId: expect.any(String),
    });
    expect(await advancePublication()).toBe(true);
    const publication = (await plan())[0]?.owner_readback.publication;
    expect(publication).toMatchObject({
      ...staged,
      state: 'readback',
      transactionId: expect.any(String),
      stagingTransactionId: staged.transactionId,
    });
    expect(publication.transactionId).not.toBe(staged.transactionId);
    expect(
      (
        await f.pool.query(
          `SELECT 1 FROM library.identity_epoch_participant_scope s JOIN semantic.identity_epoch_native_commit n
         ON n.partition_no=s.partition_no AND n.transaction_id=$6 AND n.xmin=s.xmin
         WHERE (s.partition_no,s.job_id,s.job_epoch,s.source_route,s.source_id)=($1,$2,$3,$4,$5)
           AND n.purpose='library-private-follow-counts'`,
          [home, job.jobId, job.epoch.toString(), route, collectionId, publication.transactionId],
        )
      ).rowCount,
    ).toBe(1);
    expect(
      (
        await f.pool.query('SELECT 1 FROM library.canonical_source_head WHERE route=$1 AND collection_id=$2', [
          route,
          collectionId,
        ])
      ).rowCount,
    ).toBe(0);
    expect(await receive()).toMatchObject({ state: 'owner-readback-blocked' });
    expect(await advancePublication()).toBe(false);
    const pending = await identityEpochStore().readJob(f.pool, job);
    expect(pending?.state).toBe('pending');
    expect(pending?.participants['library-private-follow-counts']).toBeUndefined();
  } finally {
    await f.close();
  }
}, 120000);

test('Library directory inventory replays copied tickets and EOF across released input homes', async () => {
  const f = await epochFixture();
  try {
    const original = (await f.create('Foreign directory original', 0xac10)).id;
    const terminal = (await f.create('Foreign directory survivor', 0xad20)).id;
    await observe(f, original);
    await observe(f, terminal);
    const job = await prepare(f, original, terminal);
    const home = partitionOf(routeOf(job.jobId)!);
    for (let turn = 0; turn < 100; turn++)
      if ((await stepIdentityEpochAdmission(f.pool, job)).state === 'pending') break;
    expect((await identityEpochStore().readJob(f.pool, job))?.state).toBe('pending');
    const { rows: copies } = await f.pool.query<{
      generation: string;
      sequence: string;
      transactionId: string;
      directory_partition: number;
      empty: boolean;
    }>(
      `SELECT c.generation::text,c.sequence::text,c.transaction_id::text AS "transactionId",
          c.directory_partition,c.empty
       FROM semantic.identity_epoch_input i JOIN semantic.identity_epoch_prearm_custody c USING(partition_no,job_id,generation)
       WHERE (i.partition_no,i.job_id)=($1,$2) ORDER BY i.terminal,c.sequence`,
      [home, job.jobId],
    );
    expect(copies.some((row) => row.directory_partition !== home && !row.empty)).toBe(true);
    expect(copies.some((row) => row.directory_partition !== home && row.empty)).toBe(true);
    const receiver = createLibraryIdentityEpochReceiver({
      pool: f.pool,
      frame: { libraryWork: identitySourceConsumerLibraryWork },
    });
    const receive = () =>
      withIdentitySourceConsumerMaintenance(
        { pool: f.pool, env: {}, independentLibraryReceiver: true },
        { deadline: Date.now() + 5000 },
        (context) => receiver.step(job, context),
      );
    await receive(); // Lose the first receiver result.
    for (let turn = 1; turn < copies.length; turn++)
      expect(await receive()).toMatchObject({ state: 'directory-progress' });
    const { rows: progress } = await f.pool.query(
      `SELECT frontier FROM semantic.identity_epoch_step
       WHERE (partition_no,job_id,job_epoch)=($1,$2,$3) AND step='library-private-follow-counts'
         AND state='more' AND frontier->'after'->>0='library-prearm-directory'
       ORDER BY (frontier->'after'->>3)::numeric`,
      [home, job.jobId, job.epoch.toString()],
    );
    expect(progress.map(({ frontier }) => frontier.after[6])).toEqual(
      copies.map(({ generation, sequence, transactionId }) =>
        digestLibraryIdentityValue({ generation, sequence, transactionId }),
      ),
    );
    expect(progress.at(-1)?.frontier.segment).toBe(2);
    expect(progress.slice(0, -1).every(({ frontier }) => frontier.after.length === 7)).toBe(true);
    expect(progress.at(-1)?.frontier.after[7]).toMatch(/^[0-9a-f]{64}$/);
    expect(
      (await identityEpochStore().readJob(f.pool, job))?.participants['library-private-follow-counts'],
    ).toBeUndefined();
  } finally {
    await f.close();
  }
}, 120000);

test('Real pending identity claims commit only after complete native scope pre-arm custody so two unchanged local Source probes detect relevant claims without disjoint blocking', async () => {
  const f = await epochFixture();
  try {
    const original = (await f.create('Relevant original', 0x8710)).id;
    const terminal = (await f.create('Relevant terminal', 0x8720)).id;
    const unrelated = (await f.create('Disjoint original', 0x8730)).id;
    const relevant = await observe(f, original),
      disjoint = await observe(f, unrelated);
    const observations = createIdentityScopedObservations(f.pool);
    const probe = (expected: IdentityScopeObservation) =>
      observations.revalidate({ key: expected.key, expected, deadline: Date.now() + 5000 });
    expect((await probe(relevant)).status).toBe('current');
    expect((await probe(disjoint)).status).toBe('current');
    const before = await f.snapshot([original, terminal, unrelated]);
    const job = await prepare(f, original, terminal);
    const claims = async () =>
      (await f.pool.query('SELECT terminal FROM semantic.identity_epoch_group WHERE pending_job=$1', [job.jobId])).rows;
    expect(await claims()).toHaveLength(0);
    expect((await identityEpochStore().readJob(f.pool, job))?.state).toBe('preparing');
    let claimed = false;
    for (let step = 0; step < 100; step++) {
      await stepIdentityEpochAdmission(f.pool, job);
      if ((await claims()).length) {
        claimed = true;
        break;
      }
      // Every intermediate preparation commit is genuinely claim-free.
      expect((await identityEpochStore().readJob(f.pool, job))?.state).toBe('preparing');
    }
    expect(claimed, 'finite real pre-arm must eventually permit an actual native pending claim').toBe(true);
    const root = partitionOf(routeOf(job.jobId)!);
    const unresolved = await f.pool.query(
      `SELECT terminal FROM semantic.identity_epoch_input
      WHERE partition_no=$1 AND job_id=$2 AND prearm_transaction_id IS NULL`,
      [root, job.jobId],
    );
    expect(unresolved.rows).toHaveLength(0);
    const uncopied = await f.pool.query(
      `SELECT p.page_id FROM semantic.identity_epoch_prearm_page p
      LEFT JOIN semantic.identity_epoch_prearm_custody c ON c.partition_no=$1 AND c.job_id=p.job_id
       AND c.directory_partition=p.partition_no AND c.page_id=p.page_id
      WHERE p.job_id=$2 AND c.page_id IS NULL`,
      [root, job.jobId],
    );
    expect(uncopied.rows).toHaveLength(0);
    const retainedTickets = await f.pool.query(
      `SELECT p.page_id FROM semantic.identity_epoch_prearm_page p
      JOIN semantic.identity_epoch_prearm_disposition d ON d.partition_no=p.partition_no AND d.page_id=p.page_id
       AND d.stage='unsafe' AND d.source_receipt IS NOT NULL
      WHERE p.job_id=$1 AND p.original IS NOT NULL`,
      [job.jobId],
    );
    expect(
      retainedTickets.rows.length,
      'the real relevant Source must have native pre-arm receiving custody',
    ).toBeGreaterThan(0);
    // Ordinary asynchronous arm was never invoked. Both probes use their unchanged native observation.
    const relevantFinal = await probe(relevant),
      disjointFinal = await probe(disjoint);
    expect(relevantFinal.status).not.toBe('current');
    if (relevantFinal.status !== 'current') expect(relevantFinal.reason).toBe('pending_claim');
    expect(disjointFinal.status).toBe('current');
    if (disjointFinal.status === 'current') expect(disjointFinal.observation).toEqual(disjoint);
    for (const result of [relevantFinal, disjointFinal]) expect(result.work.statements).toBeLessThanOrEqual(12);
    const after = await f.snapshot([original, terminal, unrelated]);
    for (const field of ['subjects', 'revisions', 'redirects', 'members']) expect(after[field]).toBe(before[field]);
    for (let step = 0; step < 100; step++) {
      if ((await stepIdentityEpochAdmission(f.pool, job)).state === 'pending') break;
    }
    expect((await identityEpochStore().readJob(f.pool, job))?.state).toBe('pending');
  } finally {
    await f.close();
  }
}, 120000);

test('Claim-free native preparation cancels every planned attempt before releasing its original reservation and rejects invented ticket locators', async () => {
  const f = await epochFixture();
  try {
    const original = (await f.create('Cancelled original', 0x8810)).id;
    const terminal = (await f.create('Cancelled terminal', 0x8820)).id;
    const key = randomUUID();
    const job = await prepare(f, original, terminal, key);
    expect(
      await readIdentityPrearmTicket(f.pool, {
        job,
        pageId: randomUUID(),
        ordinal: 0,
        directory: { partition: partitionOf(routeOf(job.jobId)!), transactionId: randomUUID(), epoch: 1, position: 1n },
      }),
    ).toBeNull();
    await cancelIdentityEpochAdmission(f.pool, job);
    for (let step = 0; step < 100; step++) {
      const claims = await f.pool.query('SELECT terminal FROM semantic.identity_epoch_group WHERE pending_job=$1', [
        job.jobId,
      ]);
      expect(claims.rows).toHaveLength(0);
      if ((await stepIdentityEpochAdmission(f.pool, job)).state === 'cancelled') break;
    }
    expect((await identityEpochStore().readJob(f.pool, job))?.state).toBe('cancelled');
    const retained = await f.pool.query(
      'SELECT partition_no FROM semantic.identity_epoch_control WHERE prepare_job=$1',
      [job.jobId],
    );
    expect(retained.rows).toHaveLength(0);
    const planned = (
      await f.pool.query(
        `SELECT p.resource_home,a.state,p.released FROM semantic.identity_epoch_admission_plan p
      LEFT JOIN semantic.identity_epoch_admission_attempt a ON a.partition_no=p.resource_home AND a.job_id=p.job_id
      WHERE p.partition_no=$1 AND p.job_id=$2`,
        [partitionOf(routeOf(job.jobId)!), job.jobId],
      )
    ).rows;
    expect(planned.length).toBeGreaterThan(0);
    for (const home of planned) {
      expect(home.state).toBe('closed');
      expect(home.released).toBe(true);
    }
    const resumed = await prepare(f, original, terminal, key);
    expect(resumed.jobId).not.toBe(job.jobId);
    expect(resumed.epoch).toBeGreaterThan(job.epoch);
    expect((await identityEpochStore().readJob(f.pool, resumed))?.state).toBe('preparing');
    for (let step = 0; step < 100; step++) {
      if ((await stepIdentityEpochAdmission(f.pool, resumed)).state === 'pending') break;
    }
    expect((await identityEpochStore().readJob(f.pool, resumed))?.state).toBe('pending');
    const receipts = (
      await f.pool.query(
        `SELECT receipt_key,receipt,intent FROM semantic.identity_epoch_job
      WHERE partition_no=$1 AND job_id=ANY($2::uuid[]) ORDER BY epoch`,
        [partitionOf(routeOf(job.jobId)!), [job.jobId, resumed.jobId]],
      )
    ).rows;
    expect(receipts).toHaveLength(2);
    expect(receipts[0]).toEqual(receipts[1]);
  } finally {
    await f.close();
  }
}, 120000);
