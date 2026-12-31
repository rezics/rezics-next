import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { stepLibraryIdentityEpoch } from '../../src/library/identity-epoch-participant.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { LibraryIdentityWorkAdvanced } from '../../src/semantic/contract/identity-errors.ts';
import { createNativeIdentityCapabilities } from '../../src/semantic/identity-adapter-runtime.ts';
import { createIdentityReaders } from '../../src/semantic/identity-adapters/identity-epoch-read.ts';
import { stepIdentityEpochMapping } from '../../src/semantic/identity-epoch-mapping.ts';
import { identityEpochStore } from '../../src/semantic/identity-adapters/index.ts';
import { withIdentitySourceConsumerMaintenance } from '../../src/semantic/identity-source-consumer-maintenance.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { createIdentityMappingFixture } from './support/identity-epoch-mapping.ts';
import { digest, release } from './support/identity-epoch.ts';

test('native mapping drains actual admitted cross-home effects with real receipt custody but cannot publish missing participants', async () => {
  const f = await createIdentityMappingFixture({ poolMax: 1 });
  try {
    const input = await f.admitMerge();
    const progress = await f.drainMapping(input.job, 512);
    expect(progress.length).toBeGreaterThan(0);
    const final = progress.at(-1)!;
    expect(final.job).toEqual(input.job);
    expect(final.state).toBe('complete');
    expect(final.receipt.step).toBe('mapping');
    expect(final.receipt.version).toBe(1);
    for (const row of progress) {
      expect(row.frontier.after.length).toBeLessThanOrEqual(8);
      expect(Buffer.byteLength(JSON.stringify(row.frontier))).toBeLessThanOrEqual(2048);
    }
    for (const original of input.redirectedOriginals)
      expect(await f.nativeDirectRedirect(original)).toBe(input.survivor);
    const ack = await identityEpochStore().reconcileStepReceipt(f.pool, final.receipt);
    expect(ack).toEqual(final);
    const job = await f.readJob(input.job);
    expect(job!.mapping!.state).toBe('complete');
    expect(job!.participants['search-canonical-index']).toBeNull();
    // Every transient payload was captured under the effect's own actor and
    // retired by a separate native command. Its absence alone proves nothing.
    const payloads = await f.admin.query(
      `SELECT count(*)::int AS effects,
              bool_and(s.native_present IS TRUE AND s.xmin=e.xmin AND p.unit IS NULL
                AND removed.transaction_id IS NOT NULL AND removed.xmin=d.xmin AND c.transaction_id IS NOT NULL AND c.xmin=d.xmin
                AND removed.position>n.position) AS witnessed
       FROM semantic.identity_epoch_mapping_effect e
       JOIN semantic.identity_epoch_native_commit n USING(partition_no,transaction_id)
       LEFT JOIN semantic.erasure_source_record s ON
         (s.partition_no,s.account_id,s.store,s.source_transaction_id,s.delivery_position)=
         (e.partition_no,$2,'identity_epoch_mapping_payload',e.transaction_id,n.position) AND s.role='actor'
       LEFT JOIN semantic.identity_epoch_mapping_payload p ON (p.partition_no,p.job_id,p.unit)=(e.partition_no,e.job_id,e.unit)
       LEFT JOIN semantic.erasure_source_disposition d ON
         (d.partition_no,d.store,d.record_key)=(s.partition_no,s.store,s.record_key) AND d.disposition='removed'
       LEFT JOIN semantic.identity_epoch_native_commit removed ON
         (removed.partition_no,removed.transaction_id)=(d.partition_no,d.transaction_id) AND removed.purpose='mapping'
       LEFT JOIN semantic.erasure_source_commit c ON
         (c.partition_no,c.transaction_id,c.position)=(d.partition_no,d.transaction_id,removed.position)
       WHERE e.job_id=$1`,
      [input.job.jobId, (await f.actor()).accountId],
    );
    expect(payloads.rows[0].effects).toBeGreaterThan(0);
    expect(payloads.rows[0].witnessed).toBeTrue();
    // A mapping also enrolls the Follow stream, even with no Library members.
    // Use the coordinator's real allowance per turn. Only committed progress
    // can request another turn in this fixture without external work.
    const advance = () =>
      withIdentitySourceConsumerMaintenance(
        { pool: f.pool, env: {}, independentLibraryReceiver: true },
        { deadline: Date.now() + 30_000 },
        async () => {
          try {
            return await stepLibraryIdentityEpoch(f.pool, input.job, 'select-ticket');
          } catch (error) {
            if (error instanceof LibraryIdentityWorkAdvanced) return null;
            throw error;
          }
        },
      );
    let library = await advance();
    expect(library).toBeNull();
    for (let turn = 1; !library && turn < 32; turn++) library = await advance();
    if (!library) throw new Error('Library did not finish the admitted Mapping Follow stream');
    const cursor = await f.admin.query(
      `SELECT f.exhausted, f.final_unit=m.unit AND m.follow_enrolled_through=m.unit AS covered,
              f.completion_transaction_id=m.transaction_id AS original,
              n.xmin=f.xmin AND n.position<$4::bigint AS committed
       FROM library.identity_epoch_mapping_follow_cursor f
       JOIN semantic.identity_epoch_mapping_head m USING (partition_no,job_id)
       JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(f.partition_no,f.transaction_id)
       WHERE (f.partition_no,f.job_id,f.job_epoch)=($1,$2,$3)
         AND n.purpose='library-private-follow-counts'`,
      [
        library.receipt.native.partition,
        input.job.jobId,
        input.job.epoch.toString(),
        library.receipt.native.position.toString(),
      ],
    );
    expect(cursor.rows).toEqual([{ exhausted: true, covered: true, original: true, committed: true }]);
    expect(library.state).toBe('complete');
    expect(library.receipt.step).toBe('library-private-follow-counts');
    const libraryAck = await identityEpochStore().reconcileStepReceipt(f.pool, library.receipt);
    expect(libraryAck.state).toBe('complete');
    expect((await f.readJob(input.job))!.participants['library-private-follow-counts']?.state).toBe('complete');
    await expect(f.publish(input.job)).rejects.toMatchObject({ code: 'identity_participants_incomplete' });
    expect((await f.readJob(input.job))!.state).not.toBe('published');
    expect(f.operationBackendIds().size).toBeLessThanOrEqual(1);
  } finally {
    await f.close();
  }
}, 180_000);

test('multi-home mapping batches exact keys into two physical snapshots and detects a real admission between them', async () => {
  const f = await createIdentityMappingFixture({ poolMax: 1 });
  try {
    const caps = createNativeIdentityCapabilities();
    const { withReadStatement, withPhysicalReadSnapshot, ...transactions } = caps.read;
    const control = createIdentityReaders({ ...caps, read: transactions });
    const originals = await Promise.all(
      [0x7310, 0x7320].map(async (route) => (await f.create('Local mapping', route)).subject.id),
    );
    const [redirected, survivor] = originals as [string, string];
    const unknown = newId(0x7310);
    const keys = [redirected, survivor, unknown, redirected];
    const physical = { coLocatedHomes: true };
    const expected = await control.readIdentityMappings(f.pool, keys);
    expect(expected.map(({ state }) => state)).toEqual(['mapped', 'mapped', 'absent', 'mapped']);
    let reads = 0;
    let admit = false;
    let job: Awaited<ReturnType<typeof f.admit>> | undefined;
    // The native co-located reader can release a single statement or an
    // entire physical snapshot. Admit only after its first checkout ends.
    const observed = async () => {
      if (++reads === 1 && admit) job = await f.admit({ kind: 'merge', redirected, survivor, release: release.digest });
    };
    const reader = createIdentityReaders({
      ...caps,
      read: {
        ...caps.read,
        async withReadStatement(pool, read, deadline) {
          const result = await withReadStatement!(pool, read, deadline);
          await observed();
          return result;
        },
        async withPhysicalReadSnapshot(pool, read, deadline) {
          const result = await withPhysicalReadSnapshot!(pool, read, deadline);
          await observed();
          return result;
        },
      },
    });
    const oneHome = [redirected, unknown, redirected];
    expect(await reader.readIdentityMappings(f.pool, oneHome, physical)).toEqual(
      await control.readIdentityMappings(f.pool, oneHome),
    );
    expect(reads).toBe(1);
    reads = 0;
    expect(await reader.readIdentityMappings(f.pool, keys)).toEqual(expected);
    expect(reads).toBe(4);
    reads = 0;
    expect(await reader.readIdentityMappings(f.pool, keys, physical)).toEqual(expected);
    expect(reads).toBe(2);
    reads = 0;
    admit = true;
    const changed = await reader.readIdentityMappings(f.pool, keys, physical);
    expect(job).toBeDefined();
    expect(changed.every(({ state }) => state === 'unavailable')).toBe(true);
    expect(reads).toBe(2);
    admit = false;
    await f.drainMapping(job!, 512);
    expect(await f.nativeDirectRedirect(redirected)).toBe(survivor);
    expect(await reader.readIdentityMappings(f.pool, keys, physical)).toEqual(
      await control.readIdentityMappings(f.pool, keys),
    );
    reads = 0;
    expect(await reader.readIdentityMappings(f.pool, [redirected])).toEqual(
      await control.readIdentityMappings(f.pool, [redirected]),
    );
    expect(reads).toBe(2);
    expect(f.operationBackendIds().size).toBe(1);
  } finally {
    await f.close();
  }
}, 180_000);

test('another admitted mapping cannot take a live fence at a shared link destination', async () => {
  const f = await createIdentityMappingFixture({ poolMax: 1 });
  try {
    const targetRoute = 0x7350;
    const target = (await f.create('Shared link destination', targetRoute)).subject.id;
    const actor = await f.actor();
    const createBook = async (route: number, linked: boolean) => {
      const key = randomUUID();
      const { subject } = await createSubject(f.pool, {
        actor,
        target: { route, id: newId(route) },
        item: {
          type: 'schema:Book',
          labels: { en: 'Mapping book' },
          ...(linked
            ? {
                statements: {
                  'schema:author': [{ property: { id: 'schema:author' }, value: { type: 'value', content: target } }],
                },
              }
            : {}),
        },
        idempotencyKey: key,
        digest: digest(key),
        release,
        authorization: await f.authorization('subject:create'),
      });
      return subject.id;
    };
    const originalRoutes = [0x7310, 0x7330];
    const intents = [];
    for (const route of originalRoutes) {
      const redirected = await createBook(route, true);
      const survivor = await createBook(route + 16, false);
      intents.push({ kind: 'merge' as const, redirected, survivor, release: release.digest });
    }
    const relay = linkProjection(f.pool);
    const projected = async () =>
      (
        await f.admin.query(
          'SELECT source_subject_id FROM semantic.inbound_link WHERE route=$1 AND subject_id=$2 AND present',
          [targetRoute, target],
        )
      ).rows.length;
    for (let page = 0; page < 64 && (await projected()) < 2; page++) {
      for (const route of [...originalRoutes, targetRoute]) await relay.run(partitionOf(route));
    }
    expect(await projected()).toBe(2);

    const first = await f.admit(intents[0]!);
    await f.drainMapping(first, 512);
    expect((await f.readJob(first))?.state).toBe('pending');
    const fence = async () =>
      (
        await f.admin.query(
          'SELECT job_id,job_epoch,transaction_id FROM semantic.identity_epoch_mapping_fence WHERE route=$1 AND destination=$2',
          [targetRoute, target],
        )
      ).rows[0];
    const held = await fence();
    expect(held).toMatchObject({ job_id: first.jobId, job_epoch: first.epoch.toString() });
    const second = await f.admit(intents[1]!);
    await expect(f.drainMapping(second, 512)).rejects.toThrow('Another native mapping attempt fences this destination');
    expect(await fence()).toEqual(held);
    const { effects } = await f.nativeRows(second);
    expect(effects.some((effect) => effect.partition_no === partitionOf(targetRoute))).toBe(false);
  } finally {
    await f.close();
  }
}, 180_000);

test('account-agent verify mapping drains from original Access source for linked agent subjects', async () => {
  const f = await createIdentityMappingFixture({ poolMax: 1 });
  try {
    const input = await f.admitAccountAgentVerify();
    expect(input.source.input.receipt).toEqual(input.receipt);
    expect(input.source.input.intent.kind).toBe('merge');
    const intent = input.source.input.intent;
    if (intent.kind !== 'merge') throw new Error('Account verification must retain its merge identity');
    const sourceRoute = routeOf(intent.redirected);
    if (sourceRoute === null) throw new Error('Account verification original must retain its native route');
    const native = await f.nativeSource(intent.redirected);
    expect(native.closure_state).toBe('active');
    expect(native.source_home).not.toBe(native.control_partition);
    expect(native.control_group).toBe(input.control);
    expect(native.original_installed).toBe(true);
    expect([...native.commits].sort()).toEqual(['ack', 'install', 'registration']);
    const pins = await f.nativeAdmissionPins(input.job, native.control_partition);
    expect(pins).toEqual({ attempt: 'acquired', prepared: 'prepared', acquired: 'acquired' });
    // The original stays withdrawn on its exact old receipts, including
    // after the new mapping has moved but before output enrollment starts.
    let remaining = 512;
    while (remaining-- > 0) {
      const step = await stepIdentityEpochMapping(f.pool, input.job);
      expect(step.state).toBe('more');
      if (step.frontier.after[1] === 'headers') break;
    }
    expect(remaining).toBeGreaterThan(0);
    const retained = await f.nativeSource(intent.redirected);
    expect(retained.closure_state).toBe('withdrawn');
    expect(retained.registration).toBe(native.registration);
    expect(retained.install).toBe(native.install);
    expect(retained.ack).toBe(native.ack);
    expect(await identityEpochStore().readMapping(f.pool, intent.redirected)).toEqual({
      state: 'unavailable',
      reason: 'bootstrap',
    });

    // An otherwise identical pending group can no longer authorize this
    // registration after a rewrite outside its exact header command.
    await f.admin.query(`CREATE FUNCTION semantic.replace_output_header_test() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE semantic.identity_epoch_group g SET version=g.version
        WHERE g.partition_no=NEW.partition_no AND g.pending_job=NEW.job_id AND g.pending_epoch=NEW.job_epoch
          AND EXISTS (SELECT 1 FROM semantic.identity_epoch_original o
           WHERE (o.partition_no,o.generation,o.terminal)=(g.partition_no,g.generation,g.terminal)
            AND o.original='${intent.redirected}' AND o.closure_state='preparing');
        RETURN NEW;
      END $$;
      CREATE TRIGGER replace_output_header_test BEFORE INSERT ON semantic.identity_epoch_mapping_effect
        FOR EACH ROW WHEN (NEW.job_id='${input.job.jobId}') EXECUTE FUNCTION semantic.replace_output_header_test()`);
    try {
      await expect(f.drainMapping(input.job, remaining)).rejects.toMatchObject({
        code: 'identity_epoch_unavailable',
        message: 'Pending output membership lost its acquired generation',
      });
    } finally {
      await f.admin.query(
        'DROP TRIGGER replace_output_header_test ON semantic.identity_epoch_mapping_effect; DROP FUNCTION semantic.replace_output_header_test()',
      );
    }
    const directory = await f.admin.query(
      `SELECT o.closure_registration_transaction AS registration
      FROM semantic.identity_epoch_original o
      JOIN semantic.identity_epoch_group g ON (g.partition_no,g.terminal,g.generation)=(o.partition_no,o.terminal,o.generation)
        AND g.pending_job=$1
      JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(o.partition_no,o.closure_registration_transaction)
        AND n.xmin=o.xmin AND n.xmin::text=o.closure_registration_xid AND n.purpose='bootstrap'
      WHERE o.original=$2 AND o.closure_state='preparing' AND o.present`,
      [input.job.jobId, intent.redirected],
    );
    expect(directory.rowCount).toBe(1);
    expect((await f.nativeSource(intent.redirected)).closure_state).toBe('withdrawn');

    // Drop the first Mapping attestation after the native source ACK has
    // committed. Releasing that step must reuse the ACK and its registration.
    await f.admin.query(`CREATE FUNCTION semantic.stop_active_output_test() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM semantic.identity_epoch_mapping m
          WHERE m.route=${sourceRoute} AND m.original='${intent.redirected}' AND m.epoch=NEW.job_epoch
            AND m.closure_state='active' AND m.closure_ack_transaction<>'${native.ack}') THEN
          RAISE EXCEPTION 'Lost output attestation';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER stop_active_output_test BEFORE INSERT ON semantic.identity_epoch_mapping_effect
        FOR EACH ROW WHEN (NEW.job_id='${input.job.jobId}') EXECUTE FUNCTION semantic.stop_active_output_test()`);
    try {
      await expect(f.drainMapping(input.job, remaining)).rejects.toThrow('Lost output attestation');
    } finally {
      await f.admin.query(
        'DROP TRIGGER stop_active_output_test ON semantic.identity_epoch_mapping_effect; DROP FUNCTION semantic.stop_active_output_test()',
      );
    }
    const visible = await f.nativeSource(intent.redirected);
    expect(visible.closure_state).toBe('active');
    expect(visible.original_installed).toBe(true);
    expect([...visible.commits].sort()).toEqual(['ack', 'install', 'registration']);
    expect(visible.registration).toBe(directory.rows[0]!.registration);
    expect(visible.registration).not.toBe(native.registration);
    expect(visible.install).not.toBe(native.install);
    expect(visible.ack).not.toBe(native.ack);
    expect(await identityEpochStore().readMapping(f.pool, intent.redirected)).toEqual({
      state: 'pending',
      original: intent.redirected,
      job: input.job,
    });
    const progress = await f.drainMapping(input.job, remaining);
    expect(await f.nativeSource(intent.redirected)).toEqual(visible);
    const promoted = await f.admin.query(
      `SELECT o.original FROM semantic.identity_epoch_original o
       JOIN semantic.identity_epoch_group g ON (g.partition_no,g.terminal,g.generation)=(o.partition_no,o.terminal,o.generation)
         AND g.pending_job=$1 AND g.pending_epoch=$2 AND g.closure_incarnation=o.closure_incarnation
       JOIN semantic.identity_epoch_mapping m ON (m.control_partition,m.terminal,m.closure_generation,m.closure_incarnation)=
         (o.partition_no,o.terminal,o.generation,o.closure_incarnation)
         AND (m.route,m.original) = ($3,$4) AND m.closure_enrollment=o.closure_enrollment
         AND m.closure_install_transaction=o.closure_install_transaction AND m.closure_registration_transaction=o.closure_registration_transaction
       JOIN semantic.identity_epoch_mapping_effect e ON (e.partition_no,e.job_id,e.job_epoch)=(g.partition_no,g.pending_job,g.pending_epoch)
         AND e.xmin=o.xmin
       JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(e.partition_no,e.transaction_id)
         AND n.xmin=e.xmin AND n.purpose='mapping'
       WHERE o.original=$4 AND o.closure_state='installed' AND o.present`,
      [input.job.jobId, input.job.epoch.toString(), sourceRoute, intent.redirected],
    );
    expect(promoted.rows).toEqual([{ original: intent.redirected }]);
    const final = progress.at(-1)!;
    expect(final).toMatchObject({
      job: input.job,
      state: 'complete',
      receipt: { step: 'mapping', version: 1 },
    });
    const ack = await identityEpochStore().reconcileStepReceipt(f.pool, final.receipt);
    expect(ack).toEqual(final);
    const job = await f.readJob(input.job);
    expect(job!.mapping!.state).toBe('complete');
    expect(job!.receipt).toEqual(input.receipt);
    expect(job!.state).not.toBe('published');
    const backlink = await f.admin.query(
      `SELECT route, subject_id, agent_id, verified, receipt_id FROM semantic.account_agent_subject WHERE account_id=$1`,
      [input.account],
    );
    expect(backlink.rows).toEqual([
      {
        route: routeOf(intent.survivor),
        subject_id: intent.survivor,
        agent_id: intent.redirected,
        verified: true,
        receipt_id: input.receipt.receipt,
      },
    ]);
    const merge = await f.admin.query(
      `SELECT r.verification_receipt_id, d.target FROM semantic.revision r JOIN semantic.redirect d
       USING(route,subject_id,recorded_transaction_id)
       WHERE r.route=$1 AND r.subject_id=$2 ORDER BY d.sequence DESC LIMIT 1`,
      [sourceRoute, intent.redirected],
    );
    expect(merge.rows).toEqual([{ verification_receipt_id: input.receipt.receipt, target: intent.survivor }]);
    expect(await f.nativeAdmissionPins(input.job, native.control_partition)).toEqual(pins);
    const committed = await f.admin.query<{
      original: string;
      terminal: string;
      epoch: string;
      transaction_id: string;
    }>(
      `SELECT m.original::text, m.terminal::text, m.epoch::text, m.recorded_transaction_id::text AS transaction_id
       FROM semantic.identity_epoch_mapping m
       JOIN semantic.identity_epoch_native_commit c
         ON c.partition_no=$2 AND c.transaction_id=m.recorded_transaction_id
        AND c.purpose='mapping' AND c.xmin=m.xmin
       WHERE m.route=$1 AND m.original=$3`,
      [sourceRoute, partitionOf(sourceRoute), intent.redirected],
    );
    expect(committed.rows).toEqual([
      {
        original: intent.redirected,
        terminal: intent.survivor,
        epoch: input.job.epoch.toString(),
        transaction_id: expect.any(String),
      },
    ]);
    await expect(f.publish(input.job)).rejects.toMatchObject({ code: 'identity_participants_incomplete' });
  } finally {
    await f.close();
  }
}, 180_000);

test('account-agent verify mapping refuses a changed acquired pin on an active foreign-control source', async () => {
  const f = await createIdentityMappingFixture({ poolMax: 1 });
  try {
    const input = await f.admitAccountAgentVerify();
    const intent = input.source.input.intent;
    if (intent.kind !== 'merge') throw new Error('Account verification must retain its merge identity');
    const native = await f.nativeSource(intent.redirected);
    expect(native.closure_state).toBe('active');
    expect(native.source_home).not.toBe(native.control_partition);
    expect(native.control_group).toBe(input.control);
    const before = await f.sourceFactSnapshot([intent.redirected, input.control]);
    await f.closeAcquiredPin(input.job, native.control_partition);
    await expect(f.drainMapping(input.job, 512)).rejects.toMatchObject({ code: 'identity_epoch_unavailable' });
    expect(await f.sourceFactSnapshot([intent.redirected, input.control])).toEqual(before);
    expect(await f.nativeSource(intent.redirected)).toEqual(native);
    expect(await f.nativeDirectRedirect(intent.redirected)).toBe(input.control);
    expect((await f.readJob(input.job))!.mapping?.state).not.toBe('complete');
    expect((await f.readJob(input.job))!.state).not.toBe('published');
    const rows = await f.nativeRows(input.job);
    expect(rows.effects.filter((row) => row.partition_no === native.source_home)).toEqual([]);
  } finally {
    await f.close();
  }
}, 180_000);

test('foreign point custody refuses a legacy directory label that retains a native registration', async () => {
  const f = await createIdentityMappingFixture({ poolMax: 1 });
  try {
    const { job, agent, control } = await f.admitAccountAgentVerify(async (agent) => {
      const native = await f.nativeSource(agent);
      expect(native.closure_state).toBe('active');
      expect(native.source_home).not.toBe(native.control_partition);
      const changed = await f.admin.query(
        `UPDATE semantic.identity_epoch_original SET closure_state='legacy'
         WHERE partition_no=$1 AND original=$2 AND closure_registration_transaction=$3 AND closure_state='installed'`,
        [native.control_partition, agent, native.registration],
      );
      expect(changed.rowCount).toBe(1);
    });
    const before = await f.nativeSource(agent);
    await expect(f.drainMapping(job, 512)).rejects.toThrow('Control-home point proof is not current');
    expect(await f.nativeSource(agent)).toEqual(before);
    expect(await f.nativeDirectRedirect(agent)).toBe(control);
    expect((await f.nativeRows(job)).effects.filter((row) => row.partition_no === before.source_home)).toEqual([]);
    expect(
      (
        await f.admin.query(
          'SELECT 1 FROM semantic.identity_epoch_mapping_point_custody WHERE partition_no=$1 AND job_id=$2 AND original=$3',
          [partitionOf(routeOf(control)!), job.jobId, agent],
        )
      ).rows,
    ).toEqual([]);
  } finally {
    await f.close();
  }
}, 180_000);
