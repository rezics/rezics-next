import { WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { encodeReceiptKey, receiptKeysFor } from '../../src/command/receipt-key.ts';
import { verifyCurrentHistoryReceiving } from '../../src/history/adapters/receiving.ts';
import { ACCOUNT_ROLE_BITS as R, COMMAND_HISTORY_KINDS, encodeLocator } from '../../src/history/contract/index.ts';
import { anchorRoute, partitionOf, routeOf } from '../../src/route/route.ts';
import { password } from '../access/native-account-bindings-fixture.ts';
import {
  createNativeContentSystem,
  nativeOperator,
  nativeWebsiteCredentials,
  registerNativeContentAccount,
} from '../content/support/native-system.ts';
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

test('selected History receives a personal Library save behind an earlier pending receipt across restart', async () => {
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
      earlier: control,
      source: { ...committed, receipt_state: 'minimized', response: null, event_state: 'minimized', subject: null },
      copies: [[received], [received]],
      proofs: [true, true],
    });
  } finally {
    await system.close();
  }
}, 180_000);
