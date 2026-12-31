import { WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import { bundledRelease } from '@rezics/definitions/bundled';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { encodeReceiptKey, receiptKeysFor } from '../../src/command/receipt-key.ts';
import { verifyCurrentHistoryReceiving } from '../../src/history/adapters/receiving.ts';
import { ACCOUNT_ROLE_BITS as R, COMMAND_HISTORY_KINDS, encodeLocator } from '../../src/history/contract/index.ts';
import { libraryCommandReceiptDigestForActor } from '../../src/library/command-support.ts';
import type { ProgressSession } from '../../src/library/progress-model.ts';
import { anchorRoute, partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { password } from '../access/native-account-bindings-fixture.ts';
import {
  createNativeContentSystem,
  nativeOperator,
  nativeWebsiteCredentials,
  registerNativeContentAccount,
} from '../content/support/native-system.ts';
import { openReadingProgress } from '../library/support/hosted-reading.ts';
import { bindNativeLibraryFixture } from '../library/support/native-library-fixture-binding.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { startIdentityWorkProcess } from '../support/identity-work-process.ts';
import { testReceiptKeysEnv } from '../support/receipt-keys.ts';

function firstHomeRegistration(routeKey: Uint8Array) {
  for (let i = 0; i < 100_000; i++) {
    const key = `project_owner_${i}`;
    if (partitionOf(anchorRoute(routeKey, `access.registration:${key}`)) === 0) return key;
  }
  throw new Error('No registration key found on the first History home');
}

async function until<T>(read: () => Promise<T>, ready: (value: T) => boolean) {
  const deadline = Date.now() + 30_000;
  let value = await read();
  while (!ready(value) && Date.now() < deadline) {
    await Bun.sleep(100);
    value = await read();
  }
  return value;
}

test('selected History receives a personal Library save and an earlier preference across restart', async () => {
  const system = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  const { pool } = system.database;
  try {
    const exposure = await system.kernel.handle(
      new Request('https://content.test/v1/platform/exposure/personal_library:open', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${nativeOperator(system).bearer}`,
          'idempotency-key': JSON.stringify(randomUUID()),
        },
      }),
    );
    expect(exposure.status).toBe(200);
    const key = firstHomeRegistration(system.routeKey);
    const { accountId } = await registerNativeContentAccount(system, {
      key,
      handle: key,
      email: `${key}@content.test`,
      password,
    });
    const accountRoute = routeOf(accountId)!;
    const partition = partitionOf(accountRoute);
    expect(partition).toBe(0);
    expect(system.auth.ordinaryScopes).toContain('account:delete');
    const viewer = await nativeWebsiteCredentials(system).issue({
      accountId,
      scopes: ['account:update', 'library_resource:write'],
    });
    expect(viewer.actor.clientId).toBe(WEBSITE_CLIENT_ID);
    expect(viewer.actor.requestedBy).toBeNull();

    const write = async (method: 'PATCH' | 'PUT', path: string, command: string, body: unknown) => {
      const response = await system.kernel.handle(
        new Request(`https://content.test/v1/accounts/${accountId}/${path}`, {
          method,
          headers: {
            authorization: `Bearer ${viewer.bearer}`,
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(command),
          },
          body: JSON.stringify(body),
        }),
      );
      expect(response.status, method + ' ' + path).toBe(200);
      return response.json();
    };
    // This receipt sorts before the Library receipt on the same home.
    const preference = randomUUID();
    await write('PATCH', 'preferences', preference, { expectedVersion: 0, notifications: { reply: false } });
    const id = randomUUID();
    const save = (command: string, expectedRevision: number, name: string) =>
      write('PUT', `library-resources/${id}`, command, {
        scope: 'personal',
        expectedRevision,
        draft: { kind: 'project', name, targets: [] },
      });
    const create = randomUUID();
    await save(create, 0, 'Embers');

    const ring = receiptKeysFor(pool);
    const receipt = (kind: 'access.account.preferences' | 'library.resource.put', command: string) => {
      const address = encodeReceiptKey(ring, kind, { kind: 'account', id: accountId }, command);
      const [, version, token] = address.split('.');
      return {
        address,
        locator: {
          artifactType: 'command-receipt/v1',
          partitionNo: partition,
          principalKind: 'account',
          principalId: accountId,
          commandKindId: COMMAND_HISTORY_KINDS[kind],
          keyVersion: Number(version),
          keyToken: Buffer.from(token!, 'base64url').toString('hex'),
        } as const,
      };
    };
    const earlier = receipt('access.account.preferences', preference);
    const original = receipt('library.resource.put', create);
    const source = async () =>
      (
        await pool.query(
          `SELECT r.idempotency_key,r.request_digest,r.transaction_id,r.epoch,r.position::text,r.created_at::text,
              r.response,r.payload_state AS receipt_state,o.id AS event_id,o.event_seq,o.event_count,
              o.type,o.subject,o.data,o.recorded_at::text,o.payload_state AS event_state
         FROM core.receipt r JOIN core.outbox o USING(partition_no,epoch,position)
        WHERE r.partition_no=$1 AND r.principal_kind='account' AND r.principal_id=$2
          AND r.command_kind='library.resource.put' AND r.idempotency_key=$3 AND o.event_seq=0`,
          [partition, accountId, original.address],
        )
      ).rows[0];
    const committed = await source();
    expect(committed).toMatchObject({
      receipt_state: 'present',
      response: { id, revision: 1 },
      event_count: 1,
      event_state: 'present',
      type: 'com.rezics.library.resource.changed.v1',
      subject: accountId,
    });
    expect(committed.data).toEqual({});
    const event = {
      artifactType: 'outbox-event/v1',
      partitionNo: partition,
      position: BigInt(committed.position),
      eventSeq: committed.event_seq,
    } as const;
    const roles = R.owner | R.actor | R.principal | R['acting-human'];
    const accounts = [{ accountRoute, accountId, roles }];
    const artifacts = [original.locator, event].map((locator) => ({ partition, locator, accounts }));
    const association = async (locator: typeof original.locator | typeof event) =>
      (
        await pool.query(
          `SELECT l.account_id,l.account_route,l.roles,l.state,l.proof_barrier,p.barrier_version,p.barrier_at,p.partition_epoch
       FROM core.history_locator l LEFT JOIN core.history_receiving_proof p
         ON (p.partition_no,p.account_route,p.account_id,p.artifact_type,p.locator)=
            (l.partition_no,l.account_route,l.account_id,l.artifact_type,l.locator) AND p.partition_epoch=$4
       WHERE l.partition_no=$1 AND l.artifact_type=$2 AND l.locator=$3
       ORDER BY l.account_route,l.account_id LIMIT 2`,
          [partition, locator.artifactType, Buffer.from(encodeLocator(locator)), committed.epoch],
        )
      ).rows;
    const pending = {
      account_id: accountId,
      account_route: accountRoute,
      roles,
      state: 'pending',
      proof_barrier: null,
      barrier_version: null,
      barrier_at: null,
      partition_epoch: null,
    };
    const control = await association(earlier.locator);
    expect(control).toEqual([{ ...pending, roles: R.actor | R.principal | R['acting-human'] | R.subject }]);
    const copies = () => Promise.all(artifacts.map(({ locator }) => association(locator)));
    expect(await copies()).toEqual([[pending], [pending]]);

    // A client that lost the first response must recover revision one even after a subsequent edit.
    expect(await save(randomUUID(), 1, 'Ash')).toEqual({ id, revision: 2 });
    const head = async () =>
      (
        await pool.query('SELECT generation FROM library.resource_head WHERE route=$1 AND account_id=$2', [
          accountRoute,
          accountId,
        ])
      ).rows[0];
    const edited = await head();
    expect(edited).toBeDefined();
    expect(await save(create, 0, 'Embers')).toEqual({ id, revision: 1 });
    expect(await head()).toEqual(edited);
    expect(await source()).toEqual(committed);
    await deletePersona({ pool, auth: accountDeletionRuntime(system).auth }, { accountId, bearer: viewer.bearer });
    const [erasure] = (
      await pool.query<{ version: number; at: string }>(
        'SELECT version,at::text FROM access.erasure WHERE route=$1 AND account_id=$2',
        [accountRoute, accountId],
      )
    ).rows;
    expect(erasure).toBeDefined();
    const barrier = { accountRoute, accountId, ...erasure! };
    expect(await copies()).toEqual([[pending], [pending]]);
    expect(await source()).toEqual(committed);

    const searchPrefix = `resource-proof-${randomUUID().replaceAll('-', '')}`;
    const start = () =>
      startIdentityWorkProcess({
        databaseUrl: pool.options.connectionString!,
        routeKey: Buffer.from(system.routeKey).toString('base64url'),
        receiptKeys: testReceiptKeysEnv(ring).KERNEL_RECEIPT_KEYS,
        searchPrefix,
        executorId: `resource-receiving-${randomUUID()}`,
        workModules: ['shared_history'],
        effectsRelay: true,
      });
    // Seek only this fixture's first home. Each immutable successor identifies the selected copy
    // even after the job cursor has moved on or an earlier gap owns the progress message.
    const expectedSelections = [earlier.locator, original.locator, event].map((locator) =>
      Buffer.from(encodeLocator(locator)).toString('hex'),
    );
    const selections = async () =>
      (
        await pool.query<{ locator: string; original_id: string }>(
          `SELECT o.original_id,a.next_binding->>'scan_locator' AS locator
         FROM core.preference_history_job j
         CROSS JOIN LATERAL (
           SELECT original_id,ordinal,dispatched,advanced,spent=allowance AS paid
             FROM core.identity_history_original WHERE job_id=j.job_id ORDER BY ordinal LIMIT 16
         ) o JOIN core.identity_history_allocation a USING(original_id)
        WHERE j.account_route=$1 AND j.account_id=$2 AND j.barrier_id=$2
          AND j.barrier_version=$3 AND j.barrier_at=$4 AND o.dispatched AND o.advanced AND o.paid AND a.local_entered
          AND a.next_binding->>'scan_partition'='0' AND a.next_binding->>'scan_locator'=ANY($5::text[])
        ORDER BY o.ordinal`,
          [accountRoute, accountId, barrier.version, barrier.at, expectedSelections],
        )
      ).rows;
    const worker = await start();
    try {
      await until(selections, (rows) => rows.length === expectedSelections.length);
    } finally {
      await worker.stop();
    }
    const selected = await selections();
    expect(selected.map((row) => row.locator)).toEqual(expectedSelections);
    const restarted = await start();
    try {
      await until(copies, (rows) => rows.every(([row]) => row?.state === 'minimized'));
      await until(
        () => association(earlier.locator),
        ([row]) => row?.state === 'minimized',
      );
    } finally {
      await restarted.stop();
    }

    // Collect both results even when one of the physical copies is still present.
    const proofs = [];
    for (const artifact of artifacts) {
      const verified = await runCommand(pool, { maintenance: true, partition }, async (tx) =>
        noEffect(await verifyCurrentHistoryReceiving(tx, barrier, artifact)),
      );
      proofs.push(verified.value);
    }
    const received = {
      ...pending,
      state: 'minimized',
      proof_barrier: accountId,
      barrier_version: barrier.version,
      barrier_at: barrier.at,
      partition_epoch: committed.epoch,
    };
    expect({
      selections: await selections(),
      earlier: await association(earlier.locator),
      source: await source(),
      copies: await copies(),
      proofs,
    }).toEqual({
      selections: selected,
      earlier: [{ ...received, roles: control[0]!.roles }],
      source: { ...committed, receipt_state: 'minimized', response: null, event_state: 'minimized', subject: null },
      copies: [[received], [received]],
      proofs: [true, true],
    });
  } finally {
    await system.close();
  }
}, 180_000);

test('selected History minimizes the original Website scalar progress receipt after account erasure and restart', async () => {
  const system = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  const { pool } = system.database;
  let restoreLibrary: (() => void) | undefined;
  try {
    restoreLibrary = bindNativeLibraryFixture({ pool, access: system.access, routeKey: system.routeKey });
    await bootstrapRelease(pool, bundledRelease);
    await openReadingProgress(system);
    const key = firstHomeRegistration(system.routeKey);
    const { accountId } = await registerNativeContentAccount(system, {
      key,
      handle: key,
      email: `${key}@content.test`,
      password,
    });
    expect(system.auth.ordinaryScopes.includes('account:delete')).toBeTrue();
    const ring = receiptKeysFor(pool);
    const post = (bearer: string, path: string, body: unknown, command = randomUUID()) =>
      system.kernel.handle(
        new Request(`https://content.test/v1/${path}`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${bearer}`,
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(command),
          },
          body: JSON.stringify(body),
        }),
      );
    const book = await post(system.actors.author.bearer, 'subjects', {
      type: 'schema:Book',
      labels: { en: 'Progress receipt recovery' },
    });
    expect(book.status).toBe(201);
    const subjectId = ((await book.json()) as { subject: { id: string } }).subject.id;
    const kind = 'progress_session.record';
    expect(COMMAND_HISTORY_KINDS[kind]).toBe(4005);
    const roles = R.owner | R.actor | R.principal | R['acting-human'];
    type Progress = { progressSession: Omit<ProgressSession, 'accountId' | 'transactionId'> };

    async function save(owner: string) {
      const accountRoute = routeOf(owner)!;
      const partition = partitionOf(accountRoute);
      const { actor, bearer } = await nativeWebsiteCredentials(system).issue({
        accountId: owner,
        scopes: ['subject:read', 'progress_session:create', 'progress_session:read', 'progress_session:update'],
      });
      expect(
        actor.accountId === owner && actor.clientId === WEBSITE_CLIENT_ID && actor.requestedBy === null,
      ).toBeTrue();
      const startCommand = randomUUID();
      const create = await post(
        bearer,
        'progressSessions',
        { subjectId, mode: 'scalar_amount', unit: 'percent' },
        startCommand,
      );
      expect(create.status).toBe(201);
      const { id: sessionId, revision } = ((await create.json()) as Progress).progressSession;
      expect(revision).toBe(1);
      const command = randomUUID();
      const path = `progressSessions/${sessionId}`;
      const record = { revision, amount: '12.5' };
      const replay = () => post(bearer, path + ':record', record, command);
      const read = () =>
        system.kernel.handle(
          new Request(`https://content.test/v1/${path}`, {
            headers: { authorization: `Bearer ${bearer}` },
          }),
        );
      const reply = await replay();
      expect(reply.status).toBe(200);
      const { progressSession: saved } = (await reply.json()) as Progress;
      expect(
        saved.id === sessionId &&
          saved.subjectId === subjectId &&
          saved.revision === 2 &&
          saved.state === 'active' &&
          saved.mode === 'scalar_amount' &&
          saved.unit === 'percent' &&
          saved.amount === record.amount,
      ).toBeTrue();
      const address = encodeReceiptKey(ring, kind, { kind: 'account', id: owner }, command);
      const [, version, token] = address.split('.');
      const locator = {
        artifactType: 'command-receipt/v1',
        partitionNo: partition,
        principalKind: 'account',
        principalId: owner,
        commandKindId: COMMAND_HISTORY_KINDS[kind],
        keyVersion: Number(version),
        keyToken: Buffer.from(token!, 'base64url').toString('hex'),
      } as const;
      const bytes = Buffer.from(encodeLocator(locator));
      const started = encodeReceiptKey(ring, 'progress_session.start', { kind: 'account', id: owner }, startCommand);
      const [, startVersion, startToken] = started.split('.');
      const startLocator = {
        ...locator,
        commandKindId: COMMAND_HISTORY_KINDS['progress_session.start'],
        keyVersion: Number(startVersion),
        keyToken: Buffer.from(startToken!, 'base64url').toString('hex'),
      };
      const startReceipt = (
        await pool.query(
          `SELECT position,response->>'id' AS session_id FROM core.receipt
         WHERE partition_no=$1 AND principal_kind='account' AND principal_id=$2
           AND command_kind='progress_session.start' AND idempotency_key=$3 AND history_kind_id=4006`,
          [partition, owner, started],
        )
      ).rows[0]!;
      expect(startReceipt.session_id).toBe(sessionId);
      const digest = libraryCommandReceiptDigestForActor(actor, kind, { sessionId, ...record });

      // Independent exact keys in one snapshot. The Library rows must be able to disappear
      // without taking the receipt or its enrollment out of the observation.
      const inspect = async () =>
        (
          await pool.query(
            `SELECT r.transaction_id,r.epoch,r.position::text,r.created_at::text,r.request_digest,
                r.response,r.payload_state,l.roles,l.minimizer_version,l.state,l.proof_barrier,
                p.barrier_version,p.barrier_at,p.partition_epoch,h.phase,h.barrier_id,
                s.session_id IS NOT NULL AS session_present,
                s.account_id=$3 AND s.subject_id=$7 AND s.revision=2 AND s.amount=$8 AND
                  s.transaction_id=r.transaction_id AND s.unit='percent' AND s.mode='scalar_amount' AS saved,
                e.event_count=1 AND e.epoch=r.epoch AND e.subject=r.principal_id::text AND
                  e.type='com.rezics.library.progress_session.updated.v1' AND e.data->>'sessionId'=s.session_id::text AS recorded,
                ARRAY(SELECT c.change_no=2 AND c.transaction_id=r.transaction_id FROM library.progress_change c
                  WHERE c.route=$2 AND c.session_id=$4 ORDER BY c.change_no LIMIT 2) AS changes
         FROM (VALUES (1)) witness(n)
         LEFT JOIN core.receipt r ON r.partition_no=$1 AND r.principal_kind='account' AND r.principal_id=$3
           AND r.command_kind='progress_session.record' AND r.idempotency_key=$5
         LEFT JOIN core.outbox e ON e.partition_no=$1 AND e.position=r.position AND e.event_seq=0
         LEFT JOIN library.progress_session s ON s.route=$2 AND s.session_id=$4
         LEFT JOIN core.history_locator l ON l.partition_no=$1 AND l.account_route=$2 AND l.account_id=$3
           AND l.artifact_type='command-receipt/v1' AND l.locator=$6
         LEFT JOIN core.history_receiving_proof p ON p.partition_no=$1 AND p.account_route=$2 AND p.account_id=$3
           AND p.artifact_type='command-receipt/v1' AND p.locator=$6 AND p.partition_epoch=r.epoch
         LEFT JOIN core.history_seal h ON h.partition_no=$1 AND h.account_route=$2 AND h.account_id=$3`,
            [partition, accountRoute, owner, sessionId, address, bytes, subjectId, record.amount],
          )
        ).rows[0]!;
      const committed = await inspect();
      expect(committed.saved && committed.request_digest.toString('hex') === digest).toBeTrue();
      expect(committed.recorded && isDeepStrictEqual(committed.changes, [true])).toBeTrue();
      expect(
        committed.payload_state === 'present' &&
          isDeepStrictEqual(committed.response, {
            ...saved,
            accountId: owner,
            transactionId: committed.transaction_id,
          }),
      ).toBeTrue();
      expect(
        committed.phase === 'open' &&
          committed.barrier_id === null &&
          committed.state === 'pending' &&
          committed.proof_barrier === null &&
          committed.barrier_version === null,
      ).toBeTrue();
      const event = Buffer.from(
        encodeLocator({
          artifactType: 'outbox-event/v1',
          partitionNo: partition,
          position: BigInt(committed.position),
          eventSeq: 0,
        }),
      );
      const enrolled = async () =>
        (
          await pool.query(
            `SELECT artifact_type,account_route,account_id,roles,minimizer_version,state,proof_barrier
           FROM core.history_locator WHERE partition_no=$1 AND
           ((artifact_type='command-receipt/v1' AND locator=$2) OR (artifact_type='outbox-event/v1' AND locator=$3))
          ORDER BY artifact_type LIMIT 3`,
            [partition, bytes, event],
          )
        ).rows;
      const declarations = ['command-receipt/v1', 'outbox-event/v1'].map((artifact_type) => ({
        artifact_type,
        account_route: accountRoute,
        account_id: owner,
        roles,
        minimizer_version: 1,
        state: 'pending',
        proof_barrier: null,
      }));
      const access = async (erased: boolean) => {
        for (const request of [read, replay]) {
          const response = await request();
          expect(response.status).toBe(erased ? 401 : 200);
          const body = (await response.json()) as Partial<Progress> & { code?: string };
          if (erased) expect(body.code === 'invalid_credentials' && !Object.hasOwn(body, 'progressSession')).toBeTrue();
          else expect(isDeepStrictEqual(body.progressSession, saved)).toBeTrue();
        }
      };
      const unchanged = async () => {
        expect(isDeepStrictEqual(await inspect(), committed)).toBeTrue();
        expect(isDeepStrictEqual(await enrolled(), declarations)).toBeTrue();
      };
      expect(isDeepStrictEqual(await enrolled(), declarations)).toBeTrue();
      await access(false);
      await unchanged();
      return {
        accountRoute,
        partition,
        bearer,
        bytes,
        inspect,
        committed,
        access,
        unchanged,
        artifacts: [
          startLocator,
          locator,
          ...[startReceipt.position, committed.position].map((position) => ({
            artifactType: 'outbox-event/v1' as const,
            partitionNo: partition,
            position: BigInt(position),
            eventSeq: 0,
          })),
        ].map((locator) => ({ partition, locator, accounts: [{ accountRoute, accountId: owner, roles }] })),
      };
    }

    const original = await save(accountId);
    const { partition, accountRoute, committed } = original;
    expect(partition).toBe(0);
    expect(system.actors.other.actor.accountId !== accountId).toBeTrue();
    const control = await save(system.actors.other.actor.accountId);
    const deletion = await deletePersona(
      { pool, auth: accountDeletionRuntime(system).auth },
      { accountId, bearer: original.bearer },
    );
    const erasure = (
      await pool.query<{ version: number; at: string }>(
        'SELECT version,at::text FROM access.erasure WHERE route=$1 AND account_id=$2',
        [accountRoute, accountId],
      )
    ).rows[0]!;
    expect(erasure?.version > 0 && new Date(erasure.at).toISOString() === deletion.at).toBeTrue();
    const barrier = { accountRoute, accountId, ...erasure };
    await original.access(true);
    await original.unchanged();

    const searchPrefix = `progress-proof-${randomUUID().replaceAll('-', '')}`;
    const start = () =>
      startIdentityWorkProcess({
        databaseUrl: pool.options.connectionString!,
        routeKey: Buffer.from(system.routeKey).toString('base64url'),
        receiptKeys: testReceiptKeysEnv(ring).KERNEL_RECEIPT_KEYS,
        searchPrefix,
        executorId: `progress-receiving-${randomUUID()}`,
        workModules: ['shared_history', 'library'],
        effectsRelay: true,
      });
    // A job gap can describe an earlier copy. Only a paid original with this exact
    // successor on the immutable deletion barrier proves the receipt was selected.
    const selections = async () =>
      (
        await pool.query(
          `SELECT o.original_id,o.binding,a.next_binding
         FROM core.preference_history_job j
         CROSS JOIN LATERAL (
           SELECT original_id,binding,dispatched,advanced,spent=allowance AS paid
             FROM core.identity_history_original WHERE job_id=j.job_id ORDER BY ordinal LIMIT 16
         ) o JOIN core.identity_history_allocation a USING(original_id)
         CROSS JOIN LATERAL (SELECT jsonb_build_object(
           'job_id',j.job_id,'partition_no',j.partition_no,'account_route',j.account_route,'account_id',j.account_id,
           'barrier_id',j.barrier_id,'barrier_version',j.barrier_version,'barrier_at',j.barrier_at,
           'registry_digest',j.registry_digest,'registry_generation',j.registry_generation::text,
           'phase','scan','scan_partition',j.partition_no) AS fixed) b
        WHERE j.partition_no=$1 AND j.account_route=$2 AND j.account_id=$3 AND j.barrier_id=$3
          AND j.barrier_version=$4 AND j.barrier_at=$5 AND o.dispatched AND o.advanced AND o.paid AND a.local_entered
          AND o.binding @> b.fixed AND a.next_binding @> b.fixed
          AND a.next_binding->>'scan_type'='command-receipt/v1'
          AND a.next_binding->>'scan_locator'=$6`,
          [partition, accountRoute, accountId, barrier.version, barrier.at, original.bytes.toString('hex')],
        )
      ).rows;
    const sameHeader = (row: typeof committed) =>
      row.transaction_id === committed.transaction_id &&
      row.epoch === committed.epoch &&
      row.position === committed.position &&
      row.created_at === committed.created_at &&
      isDeepStrictEqual(row.request_digest, committed.request_digest);
    const worker = await start();
    try {
      await until(selections, (rows) => rows.length === 1);
    } finally {
      await worker.stop();
    }
    const selected = await selections();
    expect(selected.length, 'paid selection of the original 4005 receipt').toBe(1);
    expect(sameHeader(await original.inspect()), 'selected receipt header before worker restart').toBeTrue();
    const verifyCopies = async () => {
      const results = [];
      for (const artifact of original.artifacts) {
        const verified = await runCommand(pool, { maintenance: true, partition }, async (tx) =>
          noEffect(await verifyCurrentHistoryReceiving(tx, barrier, artifact)),
        );
        results.push(verified.value);
      }
      return results;
    };
    const restarted = await start();
    try {
      await until(verifyCopies, (results) => results.every(Boolean));
      await until(original.inspect, (row) => !row.session_present && !row.changes.length && row.state === 'minimized');
    } finally {
      await restarted.stop();
    }

    expect(isDeepStrictEqual(await selections(), selected), 'same paid selection after worker restart').toBeTrue();
    await original.access(true);
    await control.access(false);
    await control.unchanged();
    const current = await original.inspect();
    expect({ sessionRemoved: !current.session_present, changesRemoved: !current.changes.length }).toEqual({
      sessionRemoved: true,
      changesRemoved: true,
    });
    const verified = await verifyCopies();
    expect({
      sameReceipt: sameHeader(current),
      originalStillPending:
        current.state === 'pending' &&
        current.proof_barrier === null &&
        current.barrier_version === null &&
        current.payload_state === 'present' &&
        isDeepStrictEqual(current.response, committed.response),
      sameDeclaration: current.roles === roles && current.minimizer_version === 1,
      sealed: current.barrier_id === accountId && ['sealed', 'complete'].includes(current.phase),
      responseMinimized: current.payload_state === 'minimized' && current.response === null,
      locatorMinimized: current.state === 'minimized' && current.proof_barrier === accountId,
      originalBarrier:
        current.partition_epoch === committed.epoch &&
        current.barrier_version === barrier.version &&
        current.barrier_at === barrier.at,
      verified,
    }).toEqual({
      sameReceipt: true,
      originalStillPending: false,
      sameDeclaration: true,
      sealed: true,
      responseMinimized: true,
      locatorMinimized: true,
      originalBarrier: true,
      verified: [true, true, true, true],
    });
  } finally {
    restoreLibrary?.();
    await system.close();
  }
}, 180_000);
