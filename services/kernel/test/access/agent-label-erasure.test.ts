import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { releaseDigest } from '@rezics/definitions';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createReceiptTestPool } from '../support/receipt-test-pool.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { EVENT_TYPES } from '../../src/events/log.ts';
import { ACCOUNT_AGENT_EVENT_TYPES, applyAccountAgentEffect } from '../../src/access/account-agent-effect.ts';
import {
  createLifecycleCommands,
  createLifecycleInternals,
  LIFECYCLE_ACTIONS,
  type RecoveryEvidence,
} from '../../src/access/lifecycle.ts';
import { accountAgentId } from '../../src/semantic/agents.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { GLOBAL_SUBJECT_CONTEXT } from '../../src/semantic/contract/subject-values.ts';
import { identityReceiptKey } from '../../src/semantic/identity-adapters/identity-epoch-contract.ts';
import {
  cancelIdentityEpochAdmission,
  stepIdentityEpochAdmission,
} from '../../src/semantic/identity-epoch-admission.ts';
import { readItemDetails, readLabels } from '../../src/semantic/public-subject-facts.ts';
import { publicFilterSource } from '../../src/semantic/public-filter-source.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import {
  prepareRetainedIdentitySourceProjections,
  readIdentitySourceProjection,
} from '../../src/semantic/search-source.ts';
import { systemClock } from '../../src/clock.ts';
import { installStagedFollowsReservation } from '../../src/semantic/selected-follows-adoption-reservation.ts';
import { discoverSelectedFollowsInSnapshot } from '../../src/semantic/selected-follows-observation.ts';
import { admittedAccess, authenticateAccount } from '../support/admitted-access.ts';
import { activateAgentFollowsFixture } from '../support/agent-follows-overlap.ts';
import { runAccountIdentityReversal } from '../support/account-identity-publication.ts';
import { startAccountIdentityPublication } from '../support/identity-work-process.ts';
import { publishVerifiedAgentFixture } from '../support/verified-agent-fixture.ts';
import type { AgentVerificationReversal } from '../../src/access/agent-verification.ts';
import { Value } from 'typebox/value';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createReceiptTestPool(databaseUrl);
const route = 0x5348;
const routeKey = Buffer.alloc(32, 38);
const access = admittedAccess({ actions: LIFECYCLE_ACTIONS });
const recovery = new Map<object, RecoveryEvidence>();
const lifecycle = createLifecycleInternals({
  pool,
  routeKey,
  provisioningEvidence: async () => null,
  recoveryEvidence: async (evidence) => recovery.get(evidence as object) ?? null,
});
beforeAll(() => bootstrapRelease(pool, bundledRelease));
afterAll(() => pool.end());

async function seed(kind: 'person' | 'organization' | 'software' = 'person') {
  const id = newId(route);
  const handle = `erasure_${randomUUID().replaceAll('-', '')}`;
  const name = `Private name ${randomUUID()}`;
  await pool.query(
    `INSERT INTO access.account
       (route, account_id, kind, handle, display_name, state, operator_account_id, transaction_id)
     VALUES ($1, $2, $3, $4, $5, 'active', $6, $2)`,
    [
      route,
      id,
      kind === 'organization' ? 'organization' : 'actor',
      handle,
      name,
      kind === 'software' ? newId(route) : null,
    ],
  );
  await applyAccountAgentEffect(pool, activation(id));
  return { id, handle, name, kind };
}

function activation(accountId: string): CloudEvent {
  return {
    specversion: '1.0',
    id: newId(route),
    source: `urn:rezics:log:${partitionOf(route)}.1`,
    type: 'com.rezics.access.actor-activated.v1',
    subject: accountId,
    time: '2026-10-28T00:00:00.000Z',
    datacontenttype: 'application/json',
    sequence: '0000000000000000001',
    data: { accountId },
  };
}

async function lastEvent(accountId: string, type: string): Promise<CloudEvent> {
  const { rows } = await pool.query(
    `SELECT * FROM core.outbox WHERE partition_no = $1 AND subject = $2 AND type = $3
     ORDER BY position DESC, event_seq DESC LIMIT 1`,
    [partitionOf(route), accountId, type],
  );
  const row = rows[0];
  if (!row) throw new Error(`Missing event ${type}`);
  expect(Value.Check(EVENT_TYPES()[type]!, row.data)).toBe(true);
  return {
    ...activation(accountId),
    id: row.id,
    source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
    sequence: String(row.position).padStart(19, '0'),
    type,
    data: row.data,
  };
}

async function labels(subjectId: string) {
  const result = (await readLabels(pool, [subjectId])).get(subjectId);
  if (!result) throw new Error(`Missing visible subject ${subjectId}`);
  return result;
}

async function revision(accountId: string): Promise<number> {
  const { rows } = await pool.query<{ revision: number }>(
    `SELECT revision FROM semantic.revision WHERE route = $1 AND subject_id = $2
     ORDER BY revision DESC LIMIT 1`,
    [route, accountAgentId(accountId)],
  );
  return rows[0]!.revision;
}

async function expectErased(accountId: string, names: string[]) {
  expect(await labels(accountAgentId(accountId))).toEqual({});
  const { rows: tables } = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'semantic'");
  for (const { tablename } of tables) {
    const { rows } = await pool.query(
      `SELECT count(*)::integer AS count FROM semantic."${tablename}" AS row
       WHERE EXISTS (SELECT FROM unnest($1::text[]) name WHERE strpos(to_jsonb(row)::text, name) > 0)`,
      [names],
    );
    expect(rows, tablename).toEqual([{ count: 0 }]);
  }
  for (const table of ['outbox', 'receipt']) {
    const { rows } = await pool.query(
      `SELECT count(*)::integer AS count FROM core.${table} AS row
       WHERE EXISTS (SELECT FROM unnest($1::text[]) name WHERE strpos(to_jsonb(row)::text, name) > 0)`,
      [names],
    );
    expect(rows, table).toEqual([{ count: 0 }]);
  }
}

async function tombstone(accountId: string, authnEpoch = 1) {
  await pool.query(
    `INSERT INTO access.resource_grant(route, resource_id, subject_id, action, valid, transaction_id)
     VALUES ($1, $2, $2, 'account:delete', '(,)', $2)`,
    [route, accountId],
  );
  const actor = await authenticateAccount(
    access,
    { pool, deadline: Date.now() + 30_000 },
    { accountId, clientId: 'agent-erasure', scopes: ['account:delete'], authnEpoch },
  );
  await createLifecycleCommands({ pool, access }).tombstone(
    { actor, deadline: Date.now() + 30_000 },
    { accountId, key: randomUUID() },
  );
  return lastEvent(accountId, 'com.rezics.access.account-tombstoned.v1');
}

test('Search preparation and retained Source agree on a tombstoned Agent before label erasure', async () => {
  const account = await seed();
  const other = await seed();
  const original = accountAgentId(account.id);
  const terminal = accountAgentId(other.id);
  const config = {
    pool,
    routeKey,
    access: admittedAccess({ actions: new Map([['subject:read', { anonymous: true }]]) }),
    clock: systemClock,
  };
  const job = { jobId: newId(route), epoch: 1n };
  const release = releaseDigest(bundledRelease);
  const retain = async (terminal: string) => {
    const deadline = Date.now() + 5000;
    const verify = await prepareRetainedIdentitySourceProjections(config, {
      job,
      original,
      terminal,
      release,
      originalSupport: null,
      terminalSupport: null,
      deadline,
    });
    if (!verify) throw new Error('Missing retained Search Source verifier');
    return withReadTransaction(pool, verify, deadline);
  };
  expect(await retain(original)).toBeNull();
  await tombstone(account.id);
  expect(
    await readIdentitySourceProjection(config, publicFilterSource(config), {
      job,
      original,
      terminal: original,
      meaning: { digest: release, release: bundledRelease },
      frontier: null,
      inputLimit: 1,
      context: { deadline: Date.now() + 5000 },
    }),
  ).toMatchObject({ status: 'projected', projection: null });
  expect((await retain(original))?.has(partitionOf(route))).toBe(true);
  expect(await retain(terminal)).toBeNull();
  await tombstone(other.id);
  expect((await retain(terminal))?.has(partitionOf(route))).toBe(true);
  expect(await labels(original)).toEqual({ und: account.name });
});

test("deleting an account erases its agent node's label with nothing left in history revisions or events", async () => {
  const account = await seed();
  const oldName = `Earlier name ${randomUUID()}`;
  await ensureAccountAgent(pool, { account: account.id, kind: 'person', name: oldName, language: 'ja' });
  await ensureAccountAgent(pool, { account: account.id, kind: 'person', name: account.name, language: 'en' });
  const deleted = await tombstone(account.id);
  expect(deleted.data).not.toHaveProperty('displayName');
  await applyAccountAgentEffect(pool, deleted);
  await expectErased(account.id, [oldName, account.name]);
});

async function clearFence(accountId: string, fence: Awaited<ReturnType<typeof lifecycle.raiseFence>>['value']) {
  const evidence = {};
  const authnEpoch = Number(fence.minimumAuthnEpoch);
  recovery.set(evidence, { ...fence, authnEpoch, establishmentId: randomUUID() });
  await lifecycle.clearFence({ accountId, key: randomUUID(), evidence });
  return authnEpoch;
}

test('fencing an account erases the label and clearing the fence restores the current display name', async () => {
  const account = await seed();
  const fenced = await lifecycle.raiseFence({ accountId: account.id, key: randomUUID() });
  const fenceEvent = await lastEvent(account.id, 'com.rezics.access.authentication-fenced.v1');
  await applyAccountAgentEffect(pool, fenceEvent);
  await expectErased(account.id, [account.name]);
  const currentName = `Current name ${randomUUID()}`;
  await pool.query('UPDATE access.account SET display_name = $3 WHERE route = $1 AND account_id = $2', [
    route,
    account.id,
    currentName,
  ]);
  await clearFence(account.id, fenced.value);
  const restored = await lastEvent(account.id, 'com.rezics.access.authentication-established.v1');
  await applyAccountAgentEffect(pool, restored);
  expect(await labels(accountAgentId(account.id))).toEqual({ und: currentName });
  await applyAccountAgentEffect(pool, fenceEvent);
  expect(await labels(accountAgentId(account.id))).toEqual({ und: currentName });
  await pool.query('UPDATE access.account SET display_name = NULL WHERE route = $1 AND account_id = $2', [
    route,
    account.id,
  ]);
  await applyAccountAgentEffect(pool, restored);
  expect(await labels(accountAgentId(account.id))).toEqual({ und: account.handle });
});

test('a repeated or replayed event converges', async () => {
  const account = await seed();
  const stale = activation(account.id);
  const deleted = await tombstone(account.id);
  await applyAccountAgentEffect(pool, stale);
  const priorRevision = await revision(account.id);
  for (const delivery of [deleted, stale, deleted]) await applyAccountAgentEffect(pool, delivery);
  expect(await revision(account.id)).toBe(priorRevision);
  await expectErased(account.id, [account.name]);
});

test('erasure preserves organization and software kinds after tombstoning clears the operator', async () => {
  for (const kind of ['organization', 'software'] as const) {
    const account = await seed(kind);
    await pool.query(
      `UPDATE access.account SET state = 'deleted', authn_fenced = true, display_name = NULL,
         handle = NULL, operator_account_id = NULL WHERE route = $1 AND account_id = $2`,
      [route, account.id],
    );
    await applyAccountAgentEffect(pool, activation(account.id));
    await expectErased(account.id, [account.name]);
    expect((await readItemDetails(pool, [accountAgentId(account.id)])).get(accountAgentId(account.id))?.type).toBe(
      kind === 'organization' ? 'schema:Organization' : 'schema:SoftwareApplication',
    );
  }
});

test('all native fence and restoration events are bound to account agent synchronization', () => {
  for (const type of [
    'authentication-fenced',
    'authentication-floor-advanced',
    'authentication-established',
    'account.suspended',
    'account.reinstated',
    'operator.subject-fenced',
    'operator.subject-unfenced',
    'agent-verification.reversed',
  ])
    expect(ACCOUNT_AGENT_EVENT_TYPES).toContain(`com.rezics.access.${type}.v1`);
});

test('a verified Account reverses and erases its agent label during an overlapping Follows hold', async () => {
  const { id: accountId, name } = await seed();
  const reviewer = await seed();
  const catalogueId = newId(route + 32);
  const catalogueLabels = { en: 'Independent catalogue name', ja: 'Catalogue alias' };
  const publication = await startAccountIdentityPublication({
    databaseUrl,
    routeKey: routeKey.toString('base64url'),
    searchPrefix: `agent-erasure-${randomUUID().slice(0, 8)}-`,
    openSearchUrl: process.env.OPENSEARCH_URL,
    selectedFollowsIdentity: true,
  });
  const unrelatedPartition = 4095;
  const movedTo = `agent-erasure-${randomUUID()}`;
  const readFollows = () =>
    withReadTransaction(pool, (tx) => discoverSelectedFollowsInSnapshot(tx, GLOBAL_SUBJECT_CONTEXT));
  const restorePartition = () =>
    pool.query(
      `UPDATE core.partition SET write_state = 'active', moved_to = NULL
       WHERE partition_no = $1 AND write_state = 'moved' AND moved_to = $2`,
      [unrelatedPartition, movedTo],
    );
  const readHold = async (id: string) =>
    (
      await pool.query<{ state: string; epoch: string; vertices: string[] | null }>(
        `SELECT state, epoch::text, follows_hold::text[] AS vertices
       FROM semantic.identity_epoch_job WHERE partition_no = $1 AND job_id = $2`,
        [partitionOf(routeOf(id)!), id],
      )
    ).rows[0];
  async function identityJob(kind: 'account-agent.verify' | 'account-agent.unverify', receipt: string) {
    const result = await pool.query<{ partition_no: number; state: string; vertices: string[] | null }>(
      `SELECT partition_no, state, follows_hold::text[] AS vertices FROM semantic.identity_epoch_job WHERE receipt_key = $1`,
      [identityReceiptKey({ kind, account: accountId, receipt })],
    );
    expect(result.rows).toHaveLength(1);
    return result.rows[0]!;
  }
  let fixture: Awaited<ReturnType<typeof activateAgentFollowsFixture>> | undefined;
  let overlapRef: { jobId: string; epoch: bigint } | undefined;
  try {
    installStagedFollowsReservation(pool, { identityAdmission: true });
    fixture = await activateAgentFollowsFixture(pool, accountId, reviewer.id);
    const { holder, other, original } = await fixture.createPair(route + 64, route + 96);
    expect((await readFollows()).status).toBe('observed');
    const verified = await publishVerifiedAgentFixture(
      pool,
      publication.workClient,
      accountId,
      catalogueId,
      catalogueLabels,
      fixture.pins,
    );
    expect(await identityJob('account-agent.verify', verified.receiptId)).toMatchObject({
      state: 'published',
      vertices: expect.arrayContaining([original, catalogueId, holder]),
    });
    expect(await labels(catalogueId)).toEqual(catalogueLabels);
    const before = await readFollows();
    expect(before).toMatchObject({
      status: 'observed',
      edges: expect.arrayContaining([expect.objectContaining({ subject: holder, target: original })]),
      identity: expect.arrayContaining([{ original, canonical: catalogueId }]),
    });
    const selected =
      before.status === 'observed' &&
      before.edges.find(({ subject, target }) => subject === holder && target === original);
    if (!selected) throw new Error('Fixture requires the exact original selected Follows edge');
    const overlap = await fixture.admitOverlap(holder, other);
    const held = await readHold(overlap.operation.id);
    if (!held) throw new Error('Missing independent native identity job');
    overlapRef = { jobId: overlap.operation.id, epoch: BigInt(held.epoch) };
    expect(held).toMatchObject({
      state: 'preparing',
      vertices: expect.arrayContaining([holder, other, original, catalogueId]),
    });

    const fenced = await lifecycle.raiseFence({ accountId: accountId, key: randomUUID() });
    await applyAccountAgentEffect(pool, await lastEvent(accountId, 'com.rezics.access.authentication-fenced.v1'));
    expect(await labels(catalogueId)).toEqual(catalogueLabels);

    const authnEpoch = await clearFence(accountId, fenced.value);
    const moved = await pool.query(
      `UPDATE core.partition SET write_state = 'moved', moved_to = $2
       WHERE partition_no = $1 AND write_state = 'active' AND moved_to IS NULL`,
      [unrelatedPartition, movedTo],
    );
    expect(moved.rowCount).toBe(1);
    expect(await readFollows()).toEqual({ status: 'indeterminate', reason: 'owner-unavailable' });
    const deleted = await tombstone(accountId, authnEpoch);
    await applyAccountAgentEffect(pool, deleted);
    const reversing = await lastEvent(accountId, 'com.rezics.access.agent-verification.reversing.v1');
    expect(
      (
        await pool.query("SELECT body FROM semantic.fact WHERE route = $1 AND subject_id = $2 AND kind = 'label'", [
          route,
          accountAgentId(accountId),
        ])
      ).rows,
    ).toEqual([{ body: name }]);
    await expect(applyAccountAgentEffect(pool, deleted)).rejects.toThrow('Account agent work is still pending');

    const decision = reversing.data as AgentVerificationReversal;
    await runAccountIdentityReversal(pool, publication.workClient, decision);
    const reversalJob = await identityJob('account-agent.unverify', decision.receiptId);
    expect(reversalJob).toMatchObject({
      state: 'published',
      vertices: null,
    });
    expect(reversalJob.partition_no).not.toBe(partitionOf(routeOf(overlapRef.jobId)!));
    expect(await readHold(overlapRef.jobId)).toEqual(held);
    await expectErased(accountId, [name]);
    const reversed = await lastEvent(accountId, 'com.rezics.access.agent-verification.reversed.v1');
    await applyAccountAgentEffect(pool, reversed);
    await applyAccountAgentEffect(pool, activation(accountId));
    await expectErased(accountId, [name]);
    expect(await labels(catalogueId)).toEqual(catalogueLabels);
    expect(
      (
        await pool.query('SELECT * FROM access.agent_page WHERE route = $1 AND subject_id = $2', [
          route + 32,
          catalogueId,
        ])
      ).rows,
    ).toEqual([]);
    expect(await readFollows()).toEqual({ status: 'indeterminate', reason: 'owner-unavailable' });
    await restorePartition();
    expect(await readFollows()).toMatchObject({
      status: 'observed',
      edges: expect.arrayContaining([selected]),
      identity: expect.arrayContaining([{ original, canonical: original }]),
    });
    expect(await readHold(overlapRef.jobId)).toEqual(held);
  } finally {
    try {
      await restorePartition();
      if (overlapRef) {
        await cancelIdentityEpochAdmission(pool, overlapRef);
        for (let step = 0; step < 100; step++) {
          if ((await stepIdentityEpochAdmission(pool, overlapRef)).state === 'cancelled') break;
        }
        expect((await readHold(overlapRef.jobId))?.state).toBe('cancelled');
      }
      await fixture?.restoreRelease();
    } finally {
      await publication.stop();
    }
  }
}, 240_000);
