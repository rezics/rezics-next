import { afterAll, expect, test } from 'bun:test';
import { isDeepStrictEqual } from 'node:util';
import { readPartition } from '../../src/partition/partition.ts';
import {
  readIdentityEpochCutover,
  runIdentityEpochBootstrapBatch,
  stepIdentityEpochBootstrap,
} from '../../src/semantic/identity-epoch-bootstrap.ts';
import {
  admitIdentityTerminalCapture,
  runIdentityTerminalCommand,
} from '../../src/semantic/identity-terminal-closure-command.ts';
import sealHome from '../../src/semantic/identity-epoch-bootstrap-update-bootstrap-home-2.sql';
import closureReceipt from '../../src/semantic/identity-epoch-bootstrap-closure-receipt.sql';
import { IDENTITY_EPOCH_PROGRESS } from '../../src/semantic/events.ts';
import { advanceIdentityTerminalClosures } from '../../src/semantic/identity-terminal-closure.ts';
import {
  appendEdge,
  appendMember,
  sourceHead,
  atBoundary,
  isolatedDeployment,
  historicalEdge,
} from './support/identity-terminal-closure.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { installIdentityEpochBootstrap } from '../../src/semantic/identity-epoch-bootstrap-install.ts';
import { resumeIdentityEpochJob, waitIdentityEpochPublished } from '../../src/semantic/identity-epoch-coordinator.ts';
import type { IdentityJobRef } from '../../src/semantic/identity-adapters/identity-epoch-contract.ts';
import { readIdentityMappingFollowPageAt } from '../../src/semantic/identity-epoch-mapping-follow.ts';
import { pendingLibraryMappingSQL } from '../../src/semantic/identity-pending-library-mapping-statements.ts';
import { stepIdentityEpochMapping } from '../../src/semantic/identity-epoch-mapping.ts';
import { probeAccountIdentityPublication } from '../../src/access/agent-verification-identity.ts';
import { mergeVerifiedAgent, unmergeVerifiedAgent } from '../../src/access/agent-verification.ts';
import {
  CommandUnavailableError,
  noEffect,
  runCommand,
  isUnconfirmedCommandCommit,
} from '../../src/command/command.ts';
import { newId, PARTITIONS, routeOf } from '../../src/route/route.ts';
import { ensureAccountAgent, verifyAccountAgent, unverifyAccountAgent } from '../../src/semantic/account-agents.ts';
import { createSubjectPagePublicationStore } from '../../src/semantic/subject-page-publication-store.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { identityEpochStore, identityJobPartition } from '../../src/semantic/identity-adapters/index.ts';
import {
  type AccountIdentityPublicationReceipt,
  publishAccountIdentity,
  runAccountIdentityReversal,
  runAccountIdentityVerification,
} from '../support/account-identity-publication.ts';
import { startAccountIdentityPublication } from '../support/identity-work-process.ts';
import {
  declareCommandHistory,
  enqueueAgentIdentityReversal,
  enqueueAgentIdentityVerification,
  readAgentIdentitySourceHandoff,
} from '../../src/history/application/index.ts';
import { subjectIndexName } from '../../src/search/indices.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { accessCommandAuthorization } from '../../src/request/access.ts';
import { createRealAccess } from './real-access.ts';
import {
  epochFixture,
  seedLegacyRoot,
  seedLegacyGroup,
  digest,
  globalResource,
  home,
  release,
} from './support/identity-epoch.ts';
import {
  afterSourceRelease,
  allChanges,
  approvedVerification,
  birthAt,
  crossHomeLegacy,
  cutoverFixture,
  expectAgentIdentityHandoffPending,
  ordinaryAdmission,
  withoutOwner,
} from './support/identity-epoch-cutover.ts';

type Fixture = Awaited<ReturnType<typeof cutoverFixture>>;

async function installLegacyTopology(f: Fixture) {
  expect((await installIdentityEpochBootstrap(f.pool)).mode).toBe('legacy');
  // Only the scheduler can take native closure custody, including homes with no sources.
  for (let batch = 0; batch < PARTITIONS; batch++) {
    if ((await readIdentityEpochCutover(f.pool)).state === 'ready') {
      expect(
        (await f.admin.query('SELECT count(*)::integer AS homes FROM semantic.identity_epoch_topology_custody')).rows,
      ).toEqual([{ homes: PARTITIONS }]);
      return;
    }
    try {
      await runIdentityEpochBootstrapBatch(f.pool);
    } catch (error) {
      if (!(error instanceof CommandUnavailableError) || error.reason !== 'contention') throw error;
    }
  }
  throw new Error('Native scheduler did not close the finite legacy topology');
}

async function bootstrapHomes(f: Pick<Fixture, 'pool'>, ids: readonly string[]) {
  const homes = [...new Set(ids.map(home))];
  // Each replay creates a new export. Preserve the actual native ACK, then
  // verify the entire cut after the last peer can still dirty a sealed home.
  const receipt = (partition: number) =>
    withReadTransaction(f.pool, async (tx) => {
      const owner = await readPartition(tx, partition);
      const sealed = (await tx.query(closureReceipt.sql, [partition])).rows[0];
      return owner?.writeState === 'active' &&
        sealed?.sealed_epoch === owner.epoch &&
        BigInt(sealed.sealed_position) <= owner.position
        ? sealed
        : null;
    });
  const sealed = new Map<number, NonNullable<Awaited<ReturnType<typeof receipt>>>>();
  for (let round = 0; round < 100; round++) {
    for (const partition of homes) {
      if (sealed.has(partition)) continue;
      try {
        const progress = await stepIdentityEpochBootstrap(f.pool, partition);
        expect(progress.native.partition).toBe(partition);
        expect(progress.work.rows).toBeLessThanOrEqual(100);
        if (progress.state !== 'caught-up') continue;
        const actual = await receipt(partition);
        if (actual && BigInt(actual.sealed_generation) === progress.generation) sealed.set(partition, actual);
      } catch (error) {
        if (!(error instanceof CommandUnavailableError) || error.reason !== 'contention') throw error;
      }
    }
    if (sealed.size !== homes.length) continue;
    for (const [partition, held] of sealed) {
      if (!isDeepStrictEqual(await receipt(partition), held)) sealed.delete(partition);
    }
    if (sealed.size === homes.length) return;
  }
  throw new Error('Native terminal directory or Source head did not settle');
}

// A newly created singleton is already captured. Enroll real sources under the
// requested control using the native writer, then drive both sides of closure.
async function nativeGroup(f: Fixture, control: string, originals: string[]) {
  for (const original of originals) {
    await appendEdge(f.deployment, original, control);
    await appendMember(f.deployment, control, original);
  }
  await bootstrapHomes(f, [control, ...originals]);
  for (const original of originals) {
    expect(await identityEpochStore().readMapping(f.pool, original)).toMatchObject({
      state: 'mapped',
      original,
      terminal: control,
    });
  }
}

async function enrollOriginals(f: Fixture, control: string, count: number) {
  expect((await installIdentityEpochBootstrap(f.pool)).mode).toBe('absence');
  const originals = [];
  for (let row = 0; row < count; row++) originals.push((await f.create('Affected original', routeOf(control)!)).id);
  await nativeGroup(f, control, originals);
  return originals;
}

const fixtures: Fixture[] = [];
async function freshCutover() {
  const fixture = await cutoverFixture();
  fixtures.push(fixture);
  return fixture;
}
afterAll(async () => {
  try {
    await coordinator?.worker.stop();
  } finally {
    for (const f of fixtures) await f.close();
  }
}, 30_000);

test('native identity cutover covers all homes and lower key births without fake readiness', async () => {
  const f = await freshCutover();
  const root = (await f.create('Selected endpoint', 0x5d10)).subject.id;
  const unselected = await crossHomeLegacy(f, root, 0xc710);
  const topology = await f.admin.query('SELECT partition_no FROM core.partition ORDER BY partition_no');
  expect(topology.rows.map((row) => row.partition_no)).toEqual(Array.from({ length: PARTITIONS }, (_, i) => i));
  // Use real writes before bootstrap across all homes.
  const high = (await f.create('Scanned high key', 0x5e10)).subject.id;
  const lower = newId(0x5e10).replace(/^.{8}/, '00000000');
  expect(lower < high).toBe(true);
  await birthAt(f, lower);
  const store = identityEpochStore();
  expect(await store.readMapping(f.pool, lower)).toMatchObject({ state: 'mapped', original: lower, terminal: lower });
  expect(await store.readEpoch(f.pool)).toEqual({ state: 'unavailable', reason: 'bootstrap' });
  await installLegacyTopology(f);
  expect(await store.readEpoch(f.pool)).toMatchObject({ state: 'published' });
  expect(await store.readMapping(f.pool, lower)).toMatchObject({ state: 'mapped', original: lower, terminal: lower });
  expect(await store.readMapping(f.pool, unselected)).toMatchObject({
    state: 'mapped',
    original: unselected,
    terminal: root,
  });
  // A registered owner cannot disappear and an enrolled source cannot move underneath its directory.
  await expect(f.admin.query('DELETE FROM core.partition WHERE partition_no=4095')).rejects.toMatchObject({
    code: '23503',
    constraint: 'live_copy_domain_partition_no_fkey',
  });
  await withoutOwner(f, 4095, async () => {
    expect(await store.readEpoch(f.pool, 4095)).toEqual({ state: 'unavailable', reason: 'moved-owner' });
    expect(await store.readMapping(f.pool, newId(0xfff0))).toEqual({ state: 'unavailable', reason: 'moved-owner' });
  });
  await expect(
    f.admin.query("UPDATE core.partition SET write_state='moved',moved_to='cutover-test-node' WHERE partition_no=$1", [
      home(unselected),
    ]),
  ).rejects.toThrow('identity_epoch_unavailable');
  expect(await store.readMapping(f.pool, unselected)).toMatchObject({ state: 'mapped', terminal: root });
});

test('retained immutable group inputs admit exact capped pending work before participant publication', async () => {
  const f = await freshCutover();
  const a = (await f.create()).subject.id;
  const b = (await f.create()).subject.id;
  const c = (await f.create()).subject.id;
  const left = await seedLegacyGroup(f, a, 2047);
  const right = await seedLegacyGroup(f, b, 2047);
  const overflow = await seedLegacyGroup(f, c, 2047);
  const remote = await crossHomeLegacy(f, c, 0xc810); // 2049 originals, outside the endpoint homes.
  const ids = [a, b, c, remote, ...left, ...right, ...overflow];
  await installLegacyTopology(f);
  await f.real.renew('editor');
  expect(await identityEpochStore().readMapping(f.pool, remote)).toMatchObject({ state: 'mapped', terminal: c });
  const store = identityEpochStore();
  const intent = { kind: 'merge' as const, survivor: a, redirected: b, release: release.digest };
  const tooLarge = await ordinaryAdmission(f, store, { ...intent, redirected: c });
  const before = await f.snapshot(ids);
  await expect(tooLarge.execute()).rejects.toMatchObject({ code: 'identity_group_overflow' });
  expect(await f.snapshot(ids), '4097 refusal precedes ALL legacy effects/receipts/outbox').toEqual(before);
  const input = await ordinaryAdmission(f, store, intent);
  const job = (await input.execute()).value;
  expect(await store.readEpoch(f.pool, identityJobPartition(job))).toMatchObject({ state: 'pending', job });
  expect((await input.execute()).value).toEqual(job);
  expect((await input.find(job))?.intent).toEqual(intent);
  await expect(input.execute({ ...intent, survivor: c })).rejects.toMatchObject({ name: 'IdempotencyConflictError' });
  await expect((await ordinaryAdmission(f, store, intent)).execute()).rejects.toMatchObject({
    code: 'identity_epoch_busy',
  });
  const changes = await allChanges(f, store, job);
  expect(changes.map((change) => change.original)).toEqual([a, b, ...left, ...right].sort());
  expect(new Set(changes.map((change) => change.original)).size).toBe(4096);
  expect(changes.every((change) => change.terminal === a)).toBe(true);
  expect(await store.pageChanges(f.pool, job, changes.at(-1)!.original)).toEqual({ changes: [], next: null });
  const afterAdmission = await f.snapshot(ids);
  for (const field of ['subjects', 'revisions', 'redirects', 'members'])
    expect(afterAdmission[field]).toEqual(before[field]);
  const saved = await store.readJob(f.pool, job);
  expect(saved?.mapping).toBeNull();
  expect(saved?.participants).toEqual({ 'search-canonical-index': null, 'library-private-follow-counts': null });
  await expect(
    runCommand(f.pool, { maintenance: true, partition: identityJobPartition(job) }, (tx) => store.publish(tx, job)),
  ).rejects.toMatchObject({ code: 'identity_participants_incomplete' });
});

test('released mapping observes pending once and coherently revalidates epoch', async () => {
  const f = await freshCutover();
  await installIdentityEpochBootstrap(f.pool);
  const original = (await f.create()).subject.id;
  const current = (await f.create('Foreign current control', 0x6c10)).id;
  await nativeGroup(f, current, [original]);
  const terminal = (await f.create('New terminal', 0x6d10)).subject.id;
  const unrelated = (await f.create('Unrelated self', 0x7d10)).subject.id;
  const store = identityEpochStore();
  expect(home(original)).not.toBe(home(current));
  const request = await ordinaryAdmission(f, store, {
    kind: 'merge',
    survivor: terminal,
    redirected: current,
    release: release.digest,
  });
  let job: import('../../src/semantic/identity-adapters/identity-epoch-contract.ts').IdentityJobRef | undefined;
  const observed = await afterSourceRelease(
    f,
    () => store.readMapping(f.pool, original),
    async () => {
      job = (await request.execute()).value;
    },
  );
  expect(job).toBeDefined();
  // Pending commits after source read and before the first actual home gate/control observation.
  expect(observed).toEqual({ state: 'pending', original, job: job! });
  expect(await store.readMapping(f.pool, unrelated)).toMatchObject({
    state: 'mapped',
    original: unrelated,
    terminal: unrelated,
  });
  const fresh = (await f.create('Search absent during pending', 0x8d10)).subject.id;
  expect(await store.readMapping(f.pool, fresh)).toMatchObject({ state: 'mapped', original: fresh, terminal: fresh });
  await withoutOwner(f, home(unrelated), async () => {
    expect(await store.readMapping(f.pool, unrelated)).toEqual({ state: 'unavailable', reason: 'moved-owner' });
  });
  // Lose the response after export changed the old generation but before
  // the Mapping step attested it. The released Follow entry must keep OLD.
  const dropped = new Error('Lost output export');
  const failure = await atBoundary(
    f.deployment,
    'output-export',
    'after-commit',
    async () => {
      throw dropped;
    },
    () => mapToCompletion(f, job!, 3),
    home(original),
    original,
  ).catch((error: unknown) => error);
  if (!isUnconfirmedCommandCommit(failure)) throw failure;
  expect(failure.cause).toBe(dropped);
  const mapped = await mapToCompletion(f, job!, 3);
  await store.reconcileStepReceipt(f.pool, mapped.receipt);
  expect((await store.readJob(f.pool, job!))?.mapping).toEqual(mapped);

  // A remapped enrolled original gets its final Mapping receipt only
  // after ACK. The unchanged singleton and both changed originals must
  // still appear exactly once in the stream consumed by Follow.
  const pending = job!;
  const scope = (
    await f.admin.query(
      'SELECT scope_digest FROM semantic.identity_epoch_job WHERE partition_no=$1 AND job_id=$2 AND epoch=$3',
      [identityJobPartition(pending), pending.jobId, pending.epoch.toString()],
    )
  ).rows[0]!.scope_digest;
  const expected = new Map([
    [original, current],
    [current, current],
    [terminal, terminal],
  ]);
  let afterUnit = 0;
  for (let index = 0; index < 3; index++) {
    const next = await withReadTransaction(f.pool, (tx) => readIdentityMappingFollowPageAt(tx, pending, afterUnit));
    if (next?.state !== 'original') throw new Error('Missing native Follow original');
    expect(next.unit).toBeGreaterThan(afterUnit);
    afterUnit = next.unit;
    const id = next.change.original;
    const previousTerminal = expected.get(id);
    if (previousTerminal === undefined) throw new Error('Unexpected or duplicate native Follow original');
    expect(next.change).toEqual({ original: id, previousTerminal, terminal });
    expect(expected.delete(id)).toBe(true);
    const currentPoint = await withReadTransaction(f.pool, (tx) =>
      tx.query(pendingLibraryMappingSQL.affected, [routeOf(id), id, pending.jobId, pending.epoch.toString(), scope]),
    );
    expect(currentPoint.rows).toHaveLength(1);
    expect(currentPoint.rows[0]).toMatchObject({
      terminal,
      unit: next.unit,
      ownerEpoch: next.mapping.epoch,
      transactionId: next.mapping.transactionId,
      position: next.mapping.position.toString(),
    });
  }
  expect(
    (await withReadTransaction(f.pool, (tx) => readIdentityMappingFollowPageAt(tx, pending, afterUnit)))?.state,
  ).toBe('exhausted');
  // Local work complete still supplies no fixed participant publication authority.
  expect(await store.readMapping(f.pool, original)).toEqual({ state: 'pending', original, job: job! });
  expect((await store.readJob(f.pool, job!))?.participants).toEqual({
    'search-canonical-index': null,
    'library-private-follow-counts': null,
  });
});

async function mapToCompletion(f: Fixture, job: IdentityJobRef, originals: number) {
  // No Links. Each changed input uses at most eleven original mapping
  // units and five output-closure units. Initialization, exhaustion, three
  // headers and completion spend the remaining six.
  let previous = -1;
  for (let page = 0; page < 16 * originals + 6; page++) {
    const progress = await stepIdentityEpochMapping(f.pool, job);
    expect(progress.frontier.segment).toBeGreaterThan(previous);
    previous = progress.frontier.segment;
    expect(progress.work.rows).toBeLessThanOrEqual(100);
    expect(progress.frontier.after.length).toBeLessThanOrEqual(8);
    expect(Buffer.byteLength(JSON.stringify(progress.frontier))).toBeLessThanOrEqual(2048);
    if (progress.state === 'complete') return progress;
  }
  throw new Error('Native mapping failed to reach complete custody');
}

async function startCutoverPublication(f: Awaited<ReturnType<typeof cutoverFixture>>) {
  const openSearchUrl = process.env.OPENSEARCH_URL;
  if (!openSearchUrl) throw new Error('Native account identity cutover requires OpenSearch');
  const searchPrefix = `cutover-${crypto.randomUUID()}-`;
  const runtime = await startAccountIdentityPublication({
    databaseUrl: f.pool.options.connectionString!,
    routeKey: workerTestEnv().KERNEL_ROUTE_KEY!,
    searchPrefix,
    openSearchUrl,
  });
  return { ...runtime, index: subjectIndexName(searchPrefix, 1) };
}

async function waitForOrdinaryWriter(
  f: Awaited<ReturnType<typeof cutoverFixture>>,
  index: string,
  subject: string,
  position: bigint,
) {
  const until = Date.now() + 15_000;
  for (;;) {
    const result = await f.admin.query(
      `SELECT 1 FROM search.identity_writer w
         JOIN search.identity_writer_gate g USING (partition_no, physical_target, incarnation, owner_epoch)
         JOIN core.consumer_checkpoint c ON c.partition_no=w.partition_no AND c.consumer=g.consumer
        WHERE w.partition_no=$1 AND w.physical_target=$2 AND w.original_id=$3
          AND w.writer_token IS NULL AND w.dispatch_state='settled' AND w.visible_position IS NOT NULL
          AND c.position >= $4 AND w.source_position >= $4`,
      [home(subject), index, subject, position.toString()],
    );
    if (result.rowCount === 1) return;
    if (Date.now() >= until) throw new Error(`Search writer did not settle before the handoff for ${subject}`);
    await Bun.sleep(50);
  }
}

async function finishCutoverWork(
  client: Awaited<ReturnType<typeof startCutoverPublication>>['workClient'],
  workflowId: string,
  completion: Promise<void>,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const finished = await Promise.race([
      completion.then(() => true),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), 90_000);
      }),
    ]);
    if (finished) return;
    try {
      const steps = await client.listWorkflowSteps(workflowId, { limit: 32 });
      const recent = steps?.findLast((step) => step.name.startsWith('accounts.agent-verification'));
      const problem = (recent?.output as { problem?: { type: string; detail: string } } | null)?.problem;
      const observed = [recent?.name, problem?.type, problem?.detail ?? recent?.error?.message]
        .filter(Boolean)
        .join(' ')
        .slice(0, 640);
      throw new Error(`Native account identity workflow did not complete within 90 seconds. ${observed}`);
    } finally {
      await client.cancelWorkflow(workflowId);
      await completion.catch(() => {});
    }
  } finally {
    clearTimeout(timer);
  }
}

async function readPublishedAgentIdentity(
  f: Awaited<ReturnType<typeof cutoverFixture>>,
  receipt: AccountIdentityPublicationReceipt,
) {
  const job = await probeAccountIdentityPublication(f.pool, receipt);
  const store = identityEpochStore();
  return (
    await runCommand(f.pool, { maintenance: true, partition: identityJobPartition(job) }, async (tx) =>
      noEffect(await store.readJob(tx, job)),
    )
  ).value;
}

test('account-agent publication retains the decision and Page origin through verification and reversal', async () => {
  const f = await freshCutover();
  const publication = await startCutoverPublication(f);
  try {
    const birth = await f.create('Reviewed person');
    const catalogue = birth.subject.id;
    await waitForOrdinaryWriter(f, publication.index, catalogue, birth.component.position);
    const approved = await approvedVerification(f, catalogue, { registerActors: true, ownBook: true });
    const { account, workflow } = approved;
    const agent = await ensureAccountAgent(f.pool, { account, kind: 'person', name: null });
    const agentKey = { route: routeOf(agent.subject.id)!, id: agent.subject.id };
    const pages = createSubjectPagePublicationStore({
      pool: f.pool,
      access: f.access,
      clock: () => new Date(),
      routeKey: Buffer.from(workerTestEnv().KERNEL_ROUTE_KEY!, 'base64url'),
    });
    const linked = { route: 0x5d70, id: newId(0x5d70) };
    const key = crypto.randomUUID();
    // Only the owning account may state facts about this still unverified agent.
    await approved.real.grant(globalResource, 'person', 'subject:create');
    const context = await approved.context('person');
    const authorization = await accessCommandAuthorization(
      approved.access,
      context.actor,
      'subject:create',
      globalResource,
      context,
      () => new Error('Missing native author permission'),
    );
    const authorBook = await createSubject(f.pool, {
      actor: context.actor,
      authorization,
      target: linked,
      idempotencyKey: key,
      digest: digest(key),
      release,
      item: {
        type: 'schema:Book',
        labels: { en: 'Moved relation' },
        statements: {
          'schema:author': [
            {
              property: { id: 'schema:author' },
              value: { type: 'value', content: agentKey.id },
              references: [
                {
                  parts: [
                    {
                      property: { id: 'schema:url' },
                      value: { type: 'value', content: 'https://example.test/import' },
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    });
    await waitForOrdinaryWriter(f, publication.index, linked.id, authorBook.component.position);
    const origin = async (kind: 'merge' | 'unverify', decision: string) => {
      const result = await f.admin.query(
        `SELECT p.change_id, p.effective_at
           FROM semantic.subject_page_continuation p JOIN semantic.revision r
             ON (r.route,r.subject_id,r.recorded_transaction_id)=(p.route,p.subject_id,p.change_id::uuid)
          WHERE p.route=$1 AND p.subject_id=$2 AND p.kind=$3
            AND (CASE WHEN p.kind='merge' THEN r.verification_receipt_id ELSE r.revocation_receipt_id END)=$4`,
        [agentKey.route, agentKey.id, kind, decision],
      );
      expect(result.rows).toHaveLength(1);
      return {
        changeId: result.rows[0].change_id,
        time: { effectiveAt: result.rows[0].effective_at.toISOString(), evidence: 'known' },
      };
    };
    const deliveries = async (changeId: string) =>
      (
        await f.admin.query(
          `SELECT event_id, effective_at FROM semantic.subject_page_delivery
       WHERE route=$1 AND subject_id=$2 AND change_id=$3 ORDER BY event_id`,
          [routeOf(catalogue), catalogue, changeId],
        )
      ).rows;
    const receipt = workflow.receiptId;
    const savedPending = await f.admin.query(
      'SELECT pending_agent_receipt_id, pending_agent_subject_id, agent_verified FROM access.account WHERE account_id=$1',
      [account],
    );
    expect(savedPending.rows).toEqual([
      { pending_agent_receipt_id: receipt, pending_agent_subject_id: catalogue, agent_verified: false },
    ]);
    await finishCutoverWork(
      publication.workClient,
      `accounts.agent-verification:${workflow.id}:${receipt}`,
      runAccountIdentityVerification(f.pool, publication.workClient, workflow.id, receipt),
    );
    await publishAccountIdentity(f.pool, { kind: 'account-agent.verify', account, receipt }, 15_000);
    const verified = await verifyAccountAgent(f.pool, { account, catalogue, receipt });
    expect(Object.keys(verified).sort()).toEqual(['component', 'redirected', 'revision', 'subject', 'survivor']);
    expect(verified.subject.id).toBe(catalogue);
    expect(verified.redirected).toBe(agent.subject.id);
    // The native mapping unit owns the move. A later replay of the approval
    // must reuse that unit's time even after the worker has released the home.
    const merged = await pages.read(agentKey);
    expect(await pages.readCurrent(agentKey)).toBeNull();
    expect(await pages.readCurrent(linked)).not.toBeNull();
    const mergeOrigin = await origin('merge', receipt);
    expect(mergeOrigin.time.effectiveAt).toBe(merged?.publicEffectiveAt);
    const member = await f.admin.query(
      'SELECT phase, publication_origin FROM semantic.merge_member WHERE route=$1 AND subject_id=$2 AND member_id=$3',
      [routeOf(catalogue), catalogue, agentKey.id],
    );
    expect(member.rows).toEqual([{ phase: 'done', publication_origin: mergeOrigin }]);
    const moved = await deliveries(mergeOrigin.changeId);
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.every((row) => row.effective_at.toISOString() === merged!.publicEffectiveAt)).toBe(true);
    const verificationReceipt = { kind: 'account-agent.verify', account, receipt } as const;
    const verification = await readPublishedAgentIdentity(f, verificationReceipt);
    if (!verification) throw new Error('Missing published verification job');
    expect(verification.state, 'unchanged successful DTO requires actual publication').toBe('published');
    expect(verification.mapping?.state).toBe('complete');
    for (const name of ['search-canonical-index', 'library-private-follow-counts'] as const)
      expect(verification.participants[name]?.state).toBe('complete');
    const replay = await verifyAccountAgent(f.pool, { account, catalogue, receipt });
    expect(replay.subject.id).toBe(catalogue);
    expect(await pages.read(agentKey)).toEqual(merged);
    expect(await deliveries(mergeOrigin.changeId)).toEqual(moved);
    expect(await probeAccountIdentityPublication(f.pool, verificationReceipt)).toEqual(verification.ref);
    const backlink = await f.admin.query(
      'SELECT route, subject_id, agent_id, verified, receipt_id FROM semantic.account_agent_subject WHERE account_id=$1',
      [account],
    );
    expect(backlink.rows).toEqual([
      {
        route: routeOf(catalogue),
        subject_id: catalogue,
        agent_id: agent.subject.id,
        verified: true,
        receipt_id: receipt,
      },
    ]);
    const reversedDecision = await approved.commands.release(await approved.context('person'), {
      accountId: account,
      key: crypto.randomUUID(),
    });
    expect(reversedDecision.value.verificationReceiptId).toBe(receipt);
    const reversalReceipt = reversedDecision.value.receiptId;
    expect(
      (await f.admin.query('SELECT pending_agent_receipt_id FROM access.account WHERE account_id=$1', [account])).rows,
    ).toEqual([{ pending_agent_receipt_id: reversalReceipt }]);
    await finishCutoverWork(
      publication.workClient,
      `accounts.agent-verification-reversal:${account}:${reversalReceipt}`,
      runAccountIdentityReversal(f.pool, publication.workClient, reversedDecision.value),
    );
    await publishAccountIdentity(f.pool, { kind: 'account-agent.unverify', account, receipt: reversalReceipt }, 15_000);
    const reversed = await unverifyAccountAgent(f.pool, { account, receipt: reversalReceipt });
    expect(reversed.subject.id).toBe(agent.subject.id);
    const restoredPage = await pages.read(agentKey);
    const reversalOrigin = await origin('unverify', reversalReceipt);
    expect(reversalOrigin.time.effectiveAt).toBe(restoredPage?.publicEffectiveAt);
    const removed = await deliveries(reversalOrigin.changeId);
    expect(removed.length).toBeGreaterThan(0);
    expect(removed.every((row) => row.effective_at.toISOString() === restoredPage!.publicEffectiveAt)).toBe(true);
    const restored = await f.admin.query(
      `SELECT a.subject_id, a.verified, a.receipt_id, r.verification_receipt_id, r.revoked_survivor_id
         FROM semantic.account_agent_subject a JOIN semantic.revision r USING (route,subject_id)
         WHERE a.account_id=$1 AND r.revocation_receipt_id=$2`,
      [account, reversalReceipt],
    );
    expect(restored.rows).toEqual([
      {
        subject_id: agent.subject.id,
        verified: false,
        receipt_id: null,
        verification_receipt_id: receipt,
        revoked_survivor_id: catalogue,
      },
    ]);
    const reversalSource = { kind: 'account-agent.unverify', account, receipt: reversalReceipt } as const;
    const reversal = await readPublishedAgentIdentity(f, reversalSource);
    if (!reversal) throw new Error('Missing published reversal job');
    expect(reversal.state).toBe('published');
    expect(reversal.mapping?.state).toBe('complete');
    for (const name of ['search-canonical-index', 'library-private-follow-counts'] as const)
      expect(reversal.participants[name]?.state).toBe('complete');
    expect(reversal.intent).toMatchObject({
      kind: 'unmerge',
      original: agent.subject.id,
      undoJob: verification.ref,
      verificationReceipt: receipt,
    });
    expect((await unverifyAccountAgent(f.pool, { account, receipt: reversalReceipt })).subject.id).toBe(
      agent.subject.id,
    );
    expect(await pages.read(agentKey)).toEqual(restoredPage);
    expect(await deliveries(reversalOrigin.changeId)).toEqual(removed);
    expect(await probeAccountIdentityPublication(f.pool, reversalSource)).toEqual(reversal.ref);
  } finally {
    await publication.stop();
  }
}, 240_000);

test('a moved control retains the pending approval and refuses a replacement SDK custody', async () => {
  await isolatedCutover(async (f) => {
    const publication = await startCutoverPublication(f);
    try {
      const birth = await f.create('Moved control');
      const catalogue = birth.subject.id;
      await waitForOrdinaryWriter(f, publication.index, catalogue, birth.component.position);
      const { account, workflow } = await approvedVerification(f, catalogue, { registerActors: true });
      await ensureAccountAgent(f.pool, { account, kind: 'person', name: null });
      const receipt = { kind: 'account-agent.verify', account, receipt: workflow.receiptId } as const;
      const original = await readAgentIdentitySourceHandoff(f.pool, receipt);
      if (!original) throw new Error('Missing original History source before control move');
      await expectAgentIdentityHandoffPending(
        f,
        publication.workClient,
        catalogue,
        'accounts.agent-verification.merge',
        (request, receiptId) => mergeVerifiedAgent(f.pool, { ...request, receiptId }),
        workflow,
        workflow.receiptId,
      );
      const saved = await f.admin.query(
        'SELECT pending_agent_receipt_id, pending_agent_subject_id, agent_verified FROM access.account WHERE account_id=$1',
        [account],
      );
      expect(saved.rows).toEqual([
        { pending_agent_receipt_id: workflow.receiptId, pending_agent_subject_id: catalogue, agent_verified: false },
      ]);
      // Restoring the route advances the History family generation again.
      await expect(
        enqueueAgentIdentityVerification(f.pool, publication.workClient, workflow.id, workflow.receiptId),
      ).rejects.toMatchObject({
        code: 'identity_epoch_unavailable',
        message: 'Accounts source: original SDK source association unavailable',
      });
      expect(await publication.workClient.getWorkflow(original.source.workflowId)).toBeFalsy();
    } finally {
      await publication.stop();
    }
  });
}, 240_000);

import { createPool } from '../../src/database/pool.ts';
import { startWorker } from '../../src/worker.ts';
import {
  assertIdentityGenerationCapacity,
  hasIdentityGenerationToReclaim,
  stepIdentityGenerationReclaim,
} from '../../src/semantic/identity-generation-reclaim.ts';
import { duringNativeSQL, libraryCutoverInput } from './support/identity-epoch-cutover.ts';

// One WorkModule registration per process. Keep the application and worker pools
// separate so a paused producer never holds the observer's only checkout.
let coordinator: Awaited<ReturnType<typeof startCoordinator>> | undefined;
async function startCoordinator() {
  const f = await freshCutover();
  await installIdentityEpochBootstrap(f.pool);
  const databaseUrl = f.deployment.url;
  const pool = createPool(databaseUrl);
  const worker = await startWorker(
    {
      databaseUrl,
      poolSize: pool.options.max!,
      handleSignals: false,
      effectsRelay: false, // Explicitly resume only after the pending assertion or schedule is armed.
      kernelPool: () => pool,
    },
    undefined,
    workerTestEnv({
      KERNEL_SEARCH_PREFIX: `cutover-${crypto.randomUUID()}-`,
      OPENSEARCH_URL: process.env.OPENSEARCH_URL,
    }),
  );
  async function publish(job: IdentityJobRef) {
    await resumeIdentityEpochJob(pool, job);
    await waitIdentityEpochPublished(pool, job);
    // Published control can precede release and reclamation of the pinned inputs.
    const deadline = Date.now() + 15_000;
    while (await hasIdentityGenerationToReclaim(f.pool, job)) {
      if (Date.now() >= deadline) throw new Error('Published inputs still await native reclamation');
      await Bun.sleep(25);
    }
    const saved = await identityEpochStore().readJob(f.pool, job);
    expect(saved?.state).toBe('published');
    for (const progress of [
      saved?.mapping,
      saved?.participants['search-canonical-index'],
      saved?.participants['library-private-follow-counts'],
    ]) {
      if (progress?.state !== 'complete') throw new Error('Missing native fixed receipt');
      expect(await identityEpochStore().reconcileStepReceipt(f.pool, progress.receipt)).toEqual(progress);
    }
  }
  return { f, pool, worker, publish };
}

async function withPublication(
  work: (fixture: Fixture, active: Awaited<ReturnType<typeof startCoordinator>>) => Promise<void>,
) {
  const active = (coordinator ??= await startCoordinator());
  await active.f.real.renew('editor');
  await work(active.f, active);
}

async function isolatedCutover(work: (f: Awaited<ReturnType<typeof cutoverFixture>>) => Promise<void>) {
  const f = await cutoverFixture();
  try {
    await work(f);
  } finally {
    await f.close();
  }
}

// A terminal-first retry can still see the retained Source page. Here the
// terminal arrives after transport ACK. Only the native locator can resume.
for (const boundary of ['install', 'promote', 'ack'] as const) {
  test(`released alias keeps its native closure through a lost ${boundary} reply`, async () => {
    await isolatedCutover(async (f) => {
      await installIdentityEpochBootstrap(f.pool);
      const original = (await f.create('Before terminal installation', 0x6610)).id;
      const terminal = (await f.create('Later terminal installation', 0x6710)).id;
      await appendEdge(f.deployment, original, terminal);
      await appendMember(f.deployment, terminal, original);
      const step = () => stepIdentityEpochBootstrap(f.pool, home(original));
      const exported = await step();
      const source = async () =>
        (
          await f.admin.query(
            `SELECT m.closure_state AS state,m.closure_source_reservation IS NOT NULL AS reserved,
          EXISTS(SELECT FROM semantic.identity_epoch_mapping_generation s WHERE s.partition_no=m.route/16) AS slot,
          m.closure_registration_transaction AS registration,m.closure_install_transaction AS install,
          m.closure_ack_transaction AS ack,m.closure_enrollment AS enrollment,
          d.revision=d.captured_revision AS captured
        FROM semantic.identity_epoch_mapping m JOIN semantic.identity_epoch_dirty d USING(route,original)
        JOIN semantic.identity_epoch_bootstrap_page p ON (p.partition_no,p.transaction_id)=(m.route/16,m.closure_export_transaction)
        WHERE (m.route,m.original,p.transaction_id)=($1,$2,$3) AND p.acknowledged
          AND NOT EXISTS(SELECT FROM semantic.identity_epoch_bootstrap_row b
            WHERE (b.partition_no,b.transaction_id,b.route,b.original)=(p.partition_no,p.transaction_id,m.route,m.original))`,
            [routeOf(original), original, exported.native.transactionId],
          )
        ).rows[0];
      const recipient = async () =>
        (
          await f.admin.query(
            `SELECT o.closure_state AS state,o.closure_reservation IS NOT NULL AS reserved,
          m.closure_successor_ticket IS NOT NULL AS ticket,
          EXISTS(SELECT FROM semantic.identity_epoch_mapping_generation s WHERE s.partition_no=g.partition_no) AS slot
        FROM semantic.identity_epoch_group g JOIN semantic.identity_epoch_original o USING(partition_no,terminal,generation)
        JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=($1,g.terminal)
        WHERE (g.partition_no,g.terminal,o.original)=($2,$3,$4)`,
            [routeOf(terminal), home(terminal), terminal, original],
          )
        ).rows;
      const first = await source();
      expect(first).toMatchObject({ state: 'exporting', reserved: true, captured: false });
      await bootstrapHomes(f, [terminal]);
      const lost = new Error('Committed closure response lost');
      const owner = boundary === 'promote' ? terminal : original;
      const failure = await atBoundary(
        f.deployment,
        boundary,
        'after-commit',
        async () => {
          throw lost;
        },
        step,
        home(owner),
        original,
      ).catch((error: unknown) => error);
      if (!isUnconfirmedCommandCommit(failure)) throw failure;
      expect(failure.cause).toBe(lost);
      const before = await source();
      expect(before).toMatchObject({
        state: boundary === 'ack' ? 'active' : 'installed',
        captured: boundary === 'ack',
        enrollment: first.enrollment,
        reserved: true,
        slot: true,
      });
      expect(await recipient()).toEqual([
        { state: boundary === 'install' ? 'preparing' : 'installed', reserved: true, ticket: false, slot: true },
      ]);
      expect(before.install).toBeTruthy();
      if (boundary === 'ack') {
        expect(before.ack).toBeTruthy();
        // Even an empty export cannot seal over the captured but still held head.
        const partition = home(original);
        await runCommand(f.pool, { maintenance: true, partition }, async (tx) => {
          const closed = await tx.query(sealHome.sql, [
            partition,
            exported.generation.toString(),
            partition * 16,
            partition * 16 + 15,
          ]);
          expect(closed.rowCount).toBe(0);
          return noEffect(null);
        });
        // A different key in this home still has independent native birth custody.
        const other = (await f.create('Unrelated singleton', routeOf(original)!)).id;
        expect(await identityEpochStore().readMapping(f.pool, other)).toMatchObject({
          state: 'mapped',
          terminal: other,
        });
        // Recovery cannot retire either hold before directory disposal, and
        // cannot forget the Source after the directory commits first.
        await interruptNativeStatement(f, /SET closure_reservation=NULL/, step);
        expect(await source()).toEqual(before);
        expect(await recipient()).toEqual([{ state: 'installed', reserved: true, ticket: false, slot: true }]);
        await interruptNativeStatement(f, /SET closure_source_reservation=NULL/, step);
        expect(await source()).toEqual(before);
        expect(await recipient()).toEqual([{ state: 'installed', reserved: false, ticket: false, slot: false }]);
      }
      await step();
      const after = await source();
      expect(await recipient()).toEqual([{ state: 'installed', reserved: false, ticket: false, slot: false }]);
      expect(after).toEqual({
        ...before,
        state: 'active',
        captured: true,
        reserved: false,
        slot: false,
        ack: before.ack ?? expect.any(String),
      });
      expect(await identityEpochStore().readMapping(f.pool, original)).toMatchObject({ state: 'mapped', terminal });
    });
  });
}

// The old INNER JOIN omitted invisible receipts before LIMIT. Charge its 100
// keys first, allow the next page through, and resume the same keys on wrap.
test('released alias recovery charges a hidden receipt page and wraps to retry its exact enrollments', async () => {
  const db = await isolatedDeployment();
  try {
    const terminal = await seedLegacyRoot(db, 0x7920);
    const ids: string[] = [];
    for (let index = 0; index < 101; index++) {
      const original = await seedLegacyRoot(db, 0x7910);
      await historicalEdge(db, original, terminal);
      ids.push(original);
    }
    ids.sort();
    await db.install();
    const partition = home(ids[0]!);
    const first = await stepIdentityEpochBootstrap(db.pool, partition);
    expect(first.work.rows).toBe(100);
    const held = async () =>
      (
        await db.admin.query(
          `SELECT m.original,m.closure_enrollment FROM semantic.identity_epoch_mapping m
      WHERE m.route=$1 AND m.closure_export_transaction=$2 AND m.closure_state='exporting'
        AND m.closure_source_reservation IS NOT NULL AND m.closure_ack_transaction IS NULL ORDER BY m.original`,
          [routeOf(ids[0]!), first.native.transactionId],
        )
      ).rows;
    const saved = await held();
    expect(saved.map((row) => row.original)).toEqual(ids.slice(0, 100));
    const cursor = async () =>
      (
        await db.admin.query(
          'SELECT closure_after_route,closure_after_original FROM semantic.identity_epoch_bootstrap_home WHERE partition_no=$1',
          [partition],
        )
      ).rows[0];
    // Hide only this real receipt from the non-bypass home role. No source,
    // directory, native receipt or generation count is rewritten.
    await db.admin.query(`CREATE POLICY cutover_missing_export ON semantic.identity_epoch_native_commit
         AS RESTRICTIVE FOR SELECT USING (transaction_id<>'${first.native.transactionId}'::uuid)`);
    try {
      const next = await stepIdentityEpochBootstrap(db.pool, partition);
      expect(next.work.rows).toBe(1);
      expect(await cursor()).toEqual({ closure_after_route: routeOf(ids[99]!), closure_after_original: ids[99] });
      await stepIdentityEpochBootstrap(db.pool, home(terminal));
      await advanceIdentityTerminalClosures(db.pool, partition);
      expect(await held()).toEqual(saved);
      expect(await identityEpochStore().readMapping(db.pool, ids[100]!)).toMatchObject({ state: 'mapped', terminal });
      expect(await cursor()).toEqual({
        closure_after_route: partition * 16 - 1,
        closure_after_original: '00000000-0000-0000-0000-000000000000',
      });
    } finally {
      await db.admin.query('DROP POLICY cutover_missing_export ON semantic.identity_epoch_native_commit');
    }
    // Stop before the second successor. The first must resolve under its
    // original enrollment and the other 99 must retain their exact holds.
    const stop = new Error('Stop after the first recovered Source');
    await expect(
      atBoundary(
        db,
        'hold',
        'before',
        async () => {
          throw stop;
        },
        () => advanceIdentityTerminalClosures(db.pool, partition),
        home(terminal),
        ids[1]!,
      ),
    ).rejects.toBe(stop);
    expect(await held()).toEqual(saved.slice(1));
    expect(await identityEpochStore().readMapping(db.pool, ids[0]!)).toMatchObject({ state: 'mapped', terminal });
    expect(
      (
        await db.admin.query(
          'SELECT closure_enrollment FROM semantic.identity_epoch_mapping WHERE route=$1 AND original=$2',
          [routeOf(ids[0]!), ids[0]],
        )
      ).rows,
    ).toEqual([{ closure_enrollment: saved[0]!.closure_enrollment }]);
  } finally {
    await db.close();
  }
});

for (const lost of [false, true]) {
  test(`released alias ignores a delayed predecessor${lost ? ' with a lost successor reply' : ''}`, async () => {
    const f = await isolatedDeployment();
    let setup: Awaited<ReturnType<typeof epochFixture>> | undefined;
    try {
      setup = await epochFixture(f.url, { pool: f.pool });
      const original = (await setup.create('Delayed alias', 0x6630)).id;
      const terminal = (await setup.create('Terminal with committed transfer', 0x6730)).id;
      await appendEdge(f, original, terminal);
      await appendMember(f, terminal, original);
      await f.install();
      await stepIdentityEpochBootstrap(f.pool, home(original));
      await bootstrapHomes(f, [terminal]);
      const peer = createPool(f.url);
      const snapshot = async () =>
        (
          await f.admin.query(
            `SELECT m.closure_state,m.closure_enrollment,m.closure_ack_transaction,m.closure_install_transaction,
        t.closure_successor_ticket,t.closure_successor_original,h.needs_work AS repair,
        s.closure_copies AS copies
      FROM semantic.identity_epoch_mapping m JOIN semantic.identity_epoch_mapping t ON (t.route,t.original)=($3,$4)
      JOIN semantic.identity_epoch_bootstrap_home h ON h.partition_no=t.route/16
      LEFT JOIN semantic.identity_epoch_mapping_generation s ON (s.partition_no,s.generation)=(t.route/16,t.closure_ticket_reservation)
      WHERE (m.route,m.original)=($1,$2)`,
            [routeOf(original), original, routeOf(terminal), terminal],
          )
        ).rows[0];
      let exported = false;
      let before: Awaited<ReturnType<typeof snapshot>>;
      try {
        const fault = new Error('Lost delayed successor reply');
        const resume = () => advanceIdentityTerminalClosures(f.pool, home(original));
        // The peer finishes the same registration after the old delivery read
        // exporting, before its successor BEGIN. Neither pool holds a transaction.
        const attempt = duringNativeSQL(
          f,
          /SELECT m\.\*,coalesce\(d\.revision,0\)::text AS revision|^\s*BEGIN ISOLATION LEVEL SERIALIZABLE\b/i,
          lost
            ? () =>
                atBoundary(
                  f,
                  'hold',
                  'after-commit',
                  async () => {
                    throw fault;
                  },
                  resume,
                  home(terminal),
                  original,
                )
            : resume,
          async () => {
            await advanceIdentityTerminalClosures(peer, home(original));
            await stepIdentityEpochBootstrap(peer, home(terminal));
            before = await snapshot();
            expect(before).toMatchObject({
              closure_state: 'active',
              closure_successor_ticket: null,
              copies: null,
              repair: false,
            });
            expect(before.closure_install_transaction).toBeTruthy();
            expect(before.closure_ack_transaction).toBeTruthy();
            expect(before.closure_enrollment).toBeTruthy();
            await assertIdentityGenerationCapacity(peer, home(terminal));
          },
          {
            values: (values) => {
              if (values[2] === original) exported = true;
              return exported && values.length === 0;
            },
          },
        );
        if (lost) {
          const failure = await attempt.catch((error: unknown) => error);
          if (!isUnconfirmedCommandCommit(failure)) throw failure;
          expect(failure.cause).toBe(fault);
        } else await attempt;
        const delayed = await snapshot();
        if (lost) {
          expect(delayed).toMatchObject({
            closure_successor_ticket: before.closure_enrollment,
            closure_successor_original: original,
            copies: 1,
            repair: true,
          });
          await expect(
            withReadTransaction(f.pool, (tx) => assertIdentityGenerationCapacity(tx, home(terminal))),
          ).rejects.toMatchObject({
            code: 'identity_epoch_unavailable',
          });
          // The same enrollment alone does not license disposal. Hide only
          // the parent's real installation until the next native recipient pass.
          const proofRows = () =>
            withReadTransaction(
              f.pool,
              async (tx) =>
                (
                  await tx.query(
                    "SELECT 1 FROM semantic.identity_epoch_native_commit WHERE partition_no=$1 AND transaction_id=$2 AND purpose='bootstrap'",
                    [home(original), before.closure_install_transaction],
                  )
                ).rowCount,
            );
          expect(await proofRows()).toBe(1);
          await f.admin.query(`CREATE POLICY cutover_missing_install ON semantic.identity_epoch_native_commit
            AS RESTRICTIVE FOR SELECT USING (transaction_id<>'${before.closure_install_transaction}'::uuid)`);
          try {
            expect(await proofRows()).toBe(0);
            const blocked = await stepIdentityEpochBootstrap(f.pool, home(terminal));
            expect(blocked.state).toBe('more');
            expect(await snapshot()).toMatchObject({
              closure_successor_ticket: before.closure_enrollment,
              closure_successor_original: original,
              copies: 1,
              repair: true,
            });
          } finally {
            await f.admin.query('DROP POLICY cutover_missing_install ON semantic.identity_epoch_native_commit');
          }
          expect(await proofRows()).toBe(1);
        } else await withReadTransaction(f.pool, (tx) => assertIdentityGenerationCapacity(tx, home(terminal)));
        await stepIdentityEpochBootstrap(f.pool, home(terminal));
        const after = await snapshot();
        expect(after).toEqual(before);
        await withReadTransaction(f.pool, (tx) => assertIdentityGenerationCapacity(tx, home(terminal)));
      } finally {
        await peer.end();
      }
    } finally {
      try {
        await setup?.close();
      } finally {
        await f.close();
      }
    }
  });
}

test('Library canonical directory effects are required before the fixed participant can publish and redrive completes all records', async () => {
  await withPublication(async (f, active) => {
    const original = (await f.create('Directory original', 0xac11)).subject.id;
    const terminal = (await f.create('Directory terminal', 0xac12)).subject.id;
    const input = await libraryCutoverInput(f, [original, terminal]);
    expect(home(original)).toBe(home(input.account));
    expect(home(terminal)).toBe(home(input.account));
    const stored = (
      await f.admin.query(
        'SELECT member_id,subject_id,note,ordinal_key FROM library.collection_member WHERE collection_id=$1 ORDER BY member_id',
        [input.collection.id],
      )
    ).rows;
    expect(stored).toHaveLength(2);
    const follows = (
      await f.admin.query('SELECT target_id,state,reason FROM library.follow WHERE account_id=$1 ORDER BY target_id', [
        input.account,
      ])
    ).rows;
    expect(follows).toHaveLength(2);
    const store = identityEpochStore();
    const job = (
      await (
        await ordinaryAdmission(f, store, {
          kind: 'merge',
          survivor: terminal,
          redirected: original,
          release: release.digest,
        })
      ).execute()
    ).value;
    await duringNativeSQL(
      active,
      /(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+library\.canonical_source_(?:fact|state)\b/i,
      () => active.publish(job),
      async () => {
        // A real canonical effect is still uncommitted: a follow-only observation cannot publish it.
        expect(await store.readEpoch(f.pool, identityJobPartition(job))).toMatchObject({ state: 'pending', job });
        await expect(
          runCommand(f.pool, { maintenance: true, partition: identityJobPartition(job) }, (tx) =>
            store.publish(tx, job),
          ),
        ).rejects.toMatchObject({ code: 'identity_participants_incomplete' });
      },
      { worker: true },
    );
    const published = await store.readJob(f.pool, job);
    expect(published?.state).toBe('published');
    expect(published?.participants['library-private-follow-counts']?.state).toBe('complete');
    expect(published?.participants['search-canonical-index']?.state).toBe('complete');
    await active.publish(job); // Lost coordinator result: no second job or repeated source write.
    expect((await store.readJob(f.pool, job))?.ref).toEqual(job);
    expect(
      (
        await f.admin.query(
          'SELECT member_id,subject_id,note,ordinal_key FROM library.collection_member WHERE collection_id=$1 ORDER BY member_id',
          [input.collection.id],
        )
      ).rows,
    ).toEqual(stored);
    expect(
      (
        await f.admin.query(
          'SELECT target_id,state,reason FROM library.follow WHERE account_id=$1 ORDER BY target_id',
          [input.account],
        )
      ).rows,
    ).toEqual(follows);
    const canonical = (
      await f.admin.query(
        `SELECT fact.canonical_subject_id,fact.stored_subject_id FROM library.canonical_source_fact fact
         JOIN library.canonical_source_state current ON
           (current.route,current.collection_id,current.ready_generation,current.ready_basis)=
           (fact.route,fact.collection_id,fact.generation,fact.basis_digest)
         WHERE fact.route=$1 AND fact.collection_id=$2 AND fact.driver='member' ORDER BY fact.stored_subject_id`,
        [routeOf(input.collection.id), input.collection.id],
      )
    ).rows;
    expect(canonical).toEqual(
      [original, terminal].sort().map((stored_subject_id) => ({ canonical_subject_id: terminal, stored_subject_id })),
    );
  });
});

test('Library canonical directory foreign ownership retains a pending handoff before either participant can publish', async () => {
  await withPublication(async (f, active) => {
    const original = (await f.create('Foreign directory original', 0xad10)).id;
    const terminal = (await f.create('Foreign directory terminal', 0xae10)).id;
    const input = await libraryCutoverInput(f, [original, terminal]);
    const store = identityEpochStore();
    const request = await ordinaryAdmission(f, store, {
      kind: 'merge',
      survivor: terminal,
      redirected: original,
      release: release.digest,
    });
    const job = (await request.execute()).value;
    const partition = identityJobPartition(job);
    expect(partition).not.toBe(home(input.account));
    // The installed receiver retains a foreign owner locator. Its existence
    // cannot establish completion or license a partial publication.
    await expect(active.publish(job)).rejects.toMatchObject({ code: 'identity_epoch_unavailable' });
    const handedOff = await f.admin.query(
      `SELECT 1 FROM library.identity_epoch_participant_handoff
        WHERE (partition_no,job_id,job_epoch,owner_id,owner_partition)=($1,$2,$3,$4,$5)
          AND reason='foreign-owner' AND NOT resolved AND role IN ('member','follow') LIMIT 1`,
      [partition, job.jobId, job.epoch.toString(), input.account, home(input.account)],
    );
    expect(handedOff.rowCount).toBe(1);
    expect((await store.readJob(f.pool, job))?.participants['library-private-follow-counts']).toBeNull();
    await expect(
      runCommand(f.pool, { maintenance: true, partition }, (tx) => store.publish(tx, job)),
    ).rejects.toMatchObject({
      code: 'identity_participants_incomplete',
    });
    expect(await store.readEpoch(f.pool, partition)).toMatchObject({ state: 'pending', job });
    expect((await request.execute()).value).toEqual(job);
  });
});

test('publication between released mapping reads and a newer pending job never reuse the old source basis', async () => {
  await withPublication(async (f, active) => {
    const original = (await f.create('Epoch source', 0xbd10)).subject.id;
    const control = (await f.create('Epoch foreign control', 0xbf90)).id;
    await nativeGroup(f, control, [original]);
    const terminal = (await f.create('First terminal', 0xbe10)).subject.id;
    const next = (await f.create('Next terminal', 0xbf10)).subject.id;
    const store = identityEpochStore();
    const first = (
      await (
        await ordinaryAdmission(f, store, {
          kind: 'merge',
          survivor: terminal,
          redirected: control,
          release: release.digest,
        })
      ).execute()
    ).value;
    // Hold the registered publisher at its actual control change. The mapping
    // request keeps its native deadline and spans only the publication commit.
    const publishing = Promise.withResolvers<void>();
    const released = Promise.withResolvers<void>();
    const finish = duringNativeSQL(
      active,
      /UPDATE semantic\.identity_epoch_control SET published_epoch=/i,
      () => active.publish(first),
      () => {
        publishing.resolve();
        return released.promise;
      },
      { worker: true, values: (values) => values[0] === identityJobPartition(first) },
    );
    await Promise.race([publishing.promise, finish]);
    const observed = await afterSourceRelease(
      f,
      () => store.readMapping(f.pool, original),
      async () => {
        released.resolve();
        await waitIdentityEpochPublished(active.pool, first);
      },
    ).finally(async () => {
      released.resolve();
      await finish;
    });
    expect(
      observed.state === 'unavailable' ||
        (observed.state === 'mapped' && observed.terminal === terminal && observed.epoch === first.epoch),
    ).toBe(true);
    expect(await store.readMapping(f.pool, original)).toMatchObject({ state: 'mapped', terminal, epoch: first.epoch });
    const second = await ordinaryAdmission(f, store, {
      kind: 'merge',
      survivor: next,
      redirected: terminal,
      release: release.digest,
    });
    let newer: import('../../src/semantic/identity-adapters/identity-epoch-contract.ts').IdentityJobRef | undefined;
    const afterNewer = await afterSourceRelease(
      f,
      () => store.readMapping(f.pool, original),
      async () => {
        newer = (await second.execute()).value;
      },
    );
    // Epochs are ordered only within the same native control partition.
    expect(identityJobPartition(first)).toBe(home(terminal));
    expect(identityJobPartition(newer!)).toBe(identityJobPartition(first));
    expect(newer!.epoch).toBeGreaterThan(first.epoch);
    expect(afterNewer).toEqual({ state: 'pending', original, job: newer! });
  });
}, 240_000);

test('native receipt reconciliation rejects same-position wrong transaction owner scope and unfinished prior mapping page', async () => {
  await isolatedCutover(async (f) => {
    const original = (await f.create('Receipt original', 0xcd10)).subject.id;
    const terminal = (await f.create('Receipt terminal', 0xce10)).subject.id;
    await enrollOriginals(f, original, 101);
    const store = identityEpochStore();
    const job = (
      await (
        await ordinaryAdmission(f, store, {
          kind: 'merge',
          survivor: terminal,
          redirected: original,
          release: release.digest,
        })
      ).execute()
    ).value;
    const first = await stepIdentityEpochMapping(f.pool, job);
    expect(first.state).toBe('more');
    // A real but unfinished record must not certify complete observation or prior-page custody.
    await expect(store.reconcileStepReceipt(f.pool, first.receipt)).rejects.toBeDefined();
    for (const receipt of [
      { ...first.receipt, native: { ...first.receipt.native, transactionId: crypto.randomUUID() } },
      {
        ...first.receipt,
        native: { ...first.receipt.native, partition: (first.receipt.native.partition + 1) % PARTITIONS },
      },
      { ...first.receipt, native: { ...first.receipt.native, epoch: first.receipt.native.epoch + 1 } },
      { ...first.receipt, job: { ...job, jobId: crypto.randomUUID() } },
      { ...first.receipt, step: 'library-private-follow-counts' as const },
    ])
      await expect(store.reconcileStepReceipt(f.pool, receipt)).rejects.toBeDefined();
    await expect(
      runCommand(f.pool, { maintenance: true, partition: identityJobPartition(job) }, (tx) => store.publish(tx, job)),
    ).rejects.toMatchObject({ code: 'identity_participants_incomplete' });
    expect(await store.readEpoch(f.pool, identityJobPartition(job))).toMatchObject({ state: 'pending', job });
    const last = await mapToCompletion(f, job, 103);
    expect(await store.reconcileStepReceipt(f.pool, last.receipt)).toEqual(last);
    expect(await store.reconcileStepReceipt(f.pool, last.receipt)).toEqual(last);
  });
});

test('enrolled terminal membership checks its pinned generation before and after the terminal Source', async () => {
  await isolatedCutover(async (f) => {
    await installIdentityEpochBootstrap(f.pool);
    const first = (await f.create('Earlier member', 0x6b10)).id;
    const control = (await f.create('Imported terminal', 0x6c10)).id;
    const last = (await f.create('Later member', 0x6b10)).id;
    const terminal = (await f.create('Destination', 0x6d10)).id;
    expect(first < control && control < last).toBe(true);
    await nativeGroup(f, control, [first, last]);
    const store = identityEpochStore();
    const job = (
      await (
        await ordinaryAdmission(f, store, {
          kind: 'merge',
          redirected: control,
          survivor: terminal,
          release: release.digest,
        })
      ).execute()
    ).value;
    // A stale terminal is rejected inside the same effect frame. Rollback must
    // restore the real generation, membership and pending-job evidence.
    const before = async (member: string) =>
      (
        await f.admin.query(
          `SELECT m.closure_state,m.closure_generation,m.terminal,m.closure_mutation_xid,g.pending_job,
         EXISTS(SELECT FROM semantic.merge_member WHERE route=m.route AND subject_id=m.original AND member_id=$3) AS retained
       FROM semantic.identity_epoch_mapping m JOIN semantic.identity_epoch_group g
        ON (g.partition_no,g.terminal)=(m.route/16,m.original)
       WHERE (m.route,m.original)=($1,$2)`,
          [routeOf(control), control, member],
        )
      ).rows;
    for (const member of [first, last]) {
      let reached = false;
      let previous = -1;
      for (let page = 0; page < 16 * 4 + 6; page++) {
        const progress = await stepIdentityEpochMapping(f.pool, job);
        expect(progress.frontier.segment).toBeGreaterThan(previous);
        previous = progress.frontier.segment;
        if (progress.frontier.after[0] === member && progress.frontier.after[1] === 'member-remove') {
          reached = true;
          break;
        }
        if (progress.state === 'complete') break;
      }
      expect(reached).toBe(true);
      const held = await before(member);
      expect(held).toHaveLength(1);
      expect(held[0]).toMatchObject({
        closure_state: member === first ? 'active' : 'withdrawn',
        terminal: member === first ? control : terminal,
        closure_mutation_xid: null,
        pending_job: job.jobId,
        retained: true,
      });
      await f.admin
        .query(`CREATE FUNCTION semantic.replace_member_generation_test() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          UPDATE semantic.identity_epoch_mapping SET closure_generation=gen_random_uuid()
          WHERE route=NEW.route AND original=NEW.destination;
          RETURN NEW;
        END $$;
        CREATE TRIGGER replace_member_generation_test AFTER INSERT OR UPDATE ON semantic.identity_epoch_home_gate
        FOR EACH ROW WHEN (NEW.original<>NEW.destination)
        EXECUTE FUNCTION semantic.replace_member_generation_test()`);
      try {
        await expect(stepIdentityEpochMapping(f.pool, job)).rejects.toMatchObject({
          code: 'identity_epoch_unavailable',
        });
      } finally {
        await f.admin.query(`DROP TRIGGER replace_member_generation_test ON semantic.identity_epoch_home_gate;
          DROP FUNCTION semantic.replace_member_generation_test()`);
      }
      expect(await before(member)).toEqual(held);
      const recovered = await stepIdentityEpochMapping(f.pool, job);
      expect(recovered.frontier.after).toEqual([member, 'member-add']);
      expect((await before(member))[0]).toMatchObject({ closure_mutation_xid: null, retained: false });
    }
    const completed = await mapToCompletion(f, job, 4);
    expect(await store.reconcileStepReceipt(f.pool, completed.receipt)).toEqual(completed);
    expect(await store.readEpoch(f.pool, identityJobPartition(job))).toMatchObject({ state: 'pending', job });
  });
});

test('same-effect home admission rolls back its caller effect and first absent gate insertion serializes', async () => {
  await isolatedCutover(async (f) => {
    await installIdentityEpochBootstrap(f.pool);
    const original = (await f.create('First apply original', 0xdd10)).subject.id;
    const terminal = (await f.create('First apply destination', 0xde10)).subject.id;
    const store = identityEpochStore();
    const basis = await store.readMapping(f.pool, original);
    expect(basis.state).toBe('mapped');
    if (basis.state !== 'mapped') throw new Error('Actual creation did not initialize mapping');
    const job = (
      await (
        await ordinaryAdmission(f, store, {
          kind: 'merge',
          survivor: terminal,
          redirected: original,
          release: release.digest,
        })
      ).execute()
    ).value;
    const before = await f.snapshot([original, terminal]);
    await expect(
      runCommand(f.pool, { maintenance: true, partition: home(terminal) }, async (tx) => {
        await store.admitHomeEffect(tx, { kind: 'structural', job, original });
        return noEffect(null);
      }),
    ).rejects.toMatchObject({ code: 'identity_effect_stale' }); // Wrong actual source home, regardless of matching job strings.
    expect(await f.snapshot([original, terminal])).toEqual(before);
    const stale = Promise.withResolvers<unknown>();
    let admitted = false;
    await duringNativeSQL(
      f,
      /INSERT\s+INTO\s+semantic\.identity_epoch_home_gate/i,
      () => mapToCompletion(f, job, 2),
      async () => {
        // The installer owns the local command gate before its first INSERT.
        // Queue the stale writer now and release the installer before awaiting it.
        stale.resolve(
          runCommand(f.pool, { maintenance: true, partition: home(terminal) }, async (tx) => {
            admitted = true;
            await store.admitHomeEffect(tx, { kind: 'follow-count', original, terminal, epoch: basis.epoch });
            return noEffect(null);
          }).catch((error: unknown) => error),
        );
        expect(admitted).toBe(false);
      },
      { values: (values) => values[1] === terminal && values[2] === original },
    );
    expect(await stale.promise).toMatchObject({ code: 'identity_effect_stale' });
    expect(admitted).toBe(true);
    expect(
      (
        await f.admin.query(
          `SELECT pending_job FROM semantic.identity_epoch_home_gate
       WHERE (route,destination,original)=($1,$2,$3)`,
          [routeOf(terminal), terminal, original],
        )
      ).rows,
    ).toEqual([{ pending_job: job.jobId }]);
    expect(await store.readEpoch(f.pool, identityJobPartition(job))).toMatchObject({ state: 'pending', job });
  });
});

test('all named and unlabeled person and organization births use their real source transaction without Search', async () => {
  await isolatedCutover(async (f) => {
    const accounts = {
      namedPerson: newId(0xed10),
      unlabeledPerson: newId(0xed10),
      namedOrganization: newId(0xed10),
      unlabeledOrganization: newId(0xed10),
    };
    await createRealAccess(f.admin, accounts, []);
    const originals = [];
    for (const input of [
      { account: accounts.namedPerson, kind: 'person', name: 'Named native agent' },
      { account: accounts.unlabeledPerson, kind: 'person', name: null },
      { account: accounts.namedOrganization, kind: 'organization', name: 'Named native organization' },
      { account: accounts.unlabeledOrganization, kind: 'organization', name: null },
    ] as const) {
      const agent = await ensureAccountAgent(f.pool, input);
      expect(agent.created).toBe(true);
      const id = agent.subject.id;
      const kinds = input.name === null ? ['create'] : ['create', 'identity'];
      expect(agent.subject.revision).toBe(kinds.length);
      const revisions = async () =>
        (
          await f.admin.query<{ revision: number; kind: string; recorded_transaction_id: string }>(
            `SELECT revision,kind,recorded_transaction_id FROM semantic.revision
             WHERE (route,subject_id)=($1,$2) ORDER BY revision`,
            [routeOf(id)!, id],
          )
        ).rows;
      const written = await revisions();
      expect(written.map(({ revision, kind }) => ({ revision, kind }))).toEqual(
        kinds.map((kind, index) => ({ revision: index + 1, kind })),
      );
      expect(new Set(written.map(({ recorded_transaction_id }) => recorded_transaction_id)).size).toBe(1);
      originals.push(id);
      const replay = await ensureAccountAgent(f.pool, input);
      expect(replay.created).toBe(false);
      expect(replay.subject.id).toBe(id);
      expect(await revisions()).toEqual(written);
    }
    const store = identityEpochStore();
    for (const original of originals)
      expect(await store.readMapping(f.pool, original)).toMatchObject({
        state: 'mapped',
        original,
        terminal: original,
      });
  });
});

import { observeCutoverSQL } from './support/identity-epoch-cutover.ts';

test('immutable affected input raw page boundary charges metadata lookahead and replay before returning unique originals', async () => {
  await isolatedCutover(async (f) => {
    const original = (await f.create('Boundary original', 0xfd10)).subject.id;
    const terminal = (await f.create('Boundary terminal', 0xfe10)).subject.id;
    const inherited = await enrollOriginals(f, original, 99); // 101 including BOTH self/terminal rows.
    const store = identityEpochStore();
    const job = (
      await (
        await ordinaryAdmission(f, store, {
          kind: 'merge',
          survivor: terminal,
          redirected: original,
          release: release.digest,
        })
      ).execute()
    ).value;
    const seen = [];
    let after: string | null = null;
    for (let pages = 0; pages < 100; pages++) {
      const observed = await observeCutoverSQL(f, () =>
        withReadTransaction(f.pool, (tx) => store.pageChanges(tx, job, after)),
      );
      expect(
        observed.queries.reduce((sum, q) => sum + q.rows, 0),
        'metadata/raw input/lookahead are not free',
      ).toBeLessThanOrEqual(100);
      expect(
        observed.queries.some((q) => /\bLIMIT\s+101\b/i.test(q.sql)),
        'no hidden row 101',
      ).toBe(false);
      expect(await store.pageChanges(f.pool, job, after)).toEqual(observed.value);
      seen.push(...observed.value.changes);
      if (observed.value.next === null) break;
      expect(observed.value.next > (after ?? '')).toBe(true);
      after = observed.value.next;
    }
    expect(seen.map((change) => change.original)).toEqual([original, terminal, ...inherited].sort());
    expect(new Set(seen.map((change) => change.original)).size).toBe(101);
    expect(seen.every((change) => change.terminal === terminal)).toBe(true);
  });
});

test('current generation reads stay independent of completed history while deep receipt replay retains native custody', async () => {
  await withPublication(async (f, active) => {
    const original = (await f.create('Retained original', 0x1d10)).subject.id;
    const other = (await f.create('Retained destination', 0x1e10)).subject.id;
    let terminal = original;
    const store = identityEpochStore();
    const receipts: Awaited<ReturnType<typeof ordinaryAdmission>>[] = [];
    const history: import('../../src/semantic/identity-adapters/identity-epoch-contract.ts').IdentityJobRef[] = [];
    const statements = new Map<number, number>();
    let undoJob: import('../../src/semantic/identity-adapters/identity-epoch-contract.ts').IdentityJobRef | undefined;
    for (let generation = 1; generation <= 64; generation++) {
      if (generation % 8 === 0) await f.real.renew('editor');
      // Fixed two-subject population: grow history independently of membership and owner data.
      const merging = generation % 2 === 1;
      const intent: import('../../src/semantic/identity-adapters/identity-epoch-contract.ts').IdentityIntent = merging
        ? { kind: 'merge', survivor: other, redirected: original, release: release.digest }
        : { kind: 'unmerge', original, undoJob: undoJob!, verificationReceipt: null, release: release.digest };
      const request = await ordinaryAdmission(f, store, intent);
      const job = (await request.execute()).value;
      if (merging) undoJob = job;
      receipts.push(request);
      history.push(job);
      await active.publish(job);
      expect((await store.readJob(f.pool, job))?.state).toBe('published');
      terminal = merging ? other : original;
      if (![1, 2, 7, 8, 63, 64].includes(generation)) continue;
      const observed = await observeCutoverSQL(f, () => store.readMapping(f.pool, original));
      expect(observed.value).toMatchObject({ state: 'mapped', terminal, epoch: job.epoch });
      expect(observed.queries.some((q) => /WITH\s+RECURSIVE|parent_generation|ancestor_generation/i.test(q.sql))).toBe(
        false,
      );
      // Compare equal placements. A remote control requires a second released collection.
      const control = (
        await f.admin.query(
          'SELECT control_partition FROM semantic.identity_epoch_mapping WHERE route=$1 AND original=$2',
          [routeOf(original), original],
        )
      ).rows[0].control_partition;
      const expected = statements.get(control);
      if (expected === undefined) statements.set(control, observed.queries.length);
      else expect(observed.queries.length).toBe(expected);
      // Current reads use the flat current basis. Receipt replay uses minimized retained custody instead of
      // resurrecting first/deep generations or advancing a saved empty reclamation frontier over a later job.
      for (const index of new Set([0, Math.floor((history.length - 1) / 2), history.length - 1])) {
        expect((await receipts[index]!.execute()).value).toEqual(history[index]!);
        expect((await receipts[index]!.find(history[index]!))?.state).toBe('published');
      }
      await active.publish(job);
      expect(await store.readMapping(f.pool, original)).toEqual(observed.value);
    }
  });
});

// Further additive schedules use the same native producers and leave all preceding acceptance unchanged.
import { interruptNativeStatement } from './support/identity-epoch-cutover.ts';
import { CREATE_SUBJECT, writeSubject } from '../../src/semantic/subject.ts';

test('same transaction birth initialization rolls back with the actual source command and retries at revision one', async () => {
  await isolatedCutover(async (f) => {
    const original = newId(0x2d10);
    const actor = await f.actor();
    const key = crypto.randomUUID();
    const rollback = new Error('native birth rollback after revision one');
    const create = async (abort: boolean) =>
      runCommand(
        f.pool,
        {
          partition: home(original),
          receipt: { kind: CREATE_SUBJECT, key, digest: digest(key) },
          principal: { kind: 'account', id: actor.accountId },
          basis: { clientId: actor.clientId, requestedBy: actor.requestedBy },
          authorization: await f.authorization('subject:create'),
        },
        async (tx, { transactionId }) => {
          const result = await writeSubject(tx, transactionId, {
            target: { route: 0x2d10, id: original },
            item: { type: 'schema:Person', labels: { en: 'Atomic source birth' } },
            release,
          });
          await declareCommandHistory(tx, CREATE_SUBJECT, {
            response: { artifactType: 'command-receipt/v1', accounts: [] },
            events: result.events.map(() => ({ artifactType: 'outbox-event/v1', accounts: [] })),
          });
          if (abort) throw rollback;
          return result;
        },
      );
    const before = await f.snapshot([original]);
    await expect(create(true)).rejects.toBe(rollback);
    expect(await f.snapshot([original])).toEqual(before);
    // No direct initializeSubject invocation: only the owning writeSubject path can supply creation proof.
    const created = await create(false);
    expect(created.value.revision).toBe(1);
    const store = identityEpochStore();
    expect(await store.readMapping(f.pool, original)).toMatchObject({ state: 'mapped', original, terminal: original });
    await expect(
      runCommand(f.pool, { maintenance: true, partition: home(original) }, (tx) =>
        store.initializeSubject(tx, original).then(() => noEffect(null)),
      ),
    ).rejects.toBeDefined();
    expect(
      (await f.admin.query('SELECT revision FROM semantic.revision WHERE subject_id=$1', [original])).rows,
    ).toEqual([{ revision: 1 }]);
  });
});

test('split repoint and overlapping input replay retain exact originals and explicit larger survivor', async () => {
  await withPublication(async (f, active) => {
    const original = (await f.create('Split original', 0x3d10)).subject.id;
    const destination = (await f.create('Split destination', 0x3e10)).subject.id;
    const [smaller, larger] = [original, destination].sort() as [string, string];
    const store = identityEpochStore();
    const merged = await ordinaryAdmission(f, store, {
      kind: 'merge',
      survivor: larger,
      redirected: smaller,
      release: release.digest,
    });
    const first = (await merged.execute()).value;
    expect((await allChanges(f, store, first)).map((row) => row.original)).toEqual([smaller, larger]);
    await active.publish(first);
    expect((await store.readJob(f.pool, first))?.state).toBe('published');
    // Both endpoints now resolve to ONE immutable group: overlap must not double its cardinality or originals.
    const overlapping = await ordinaryAdmission(f, store, {
      kind: 'merge',
      survivor: larger,
      redirected: smaller,
      release: release.digest,
    });
    const overlap = (await overlapping.execute()).value;
    expect((await allChanges(f, store, overlap)).map((row) => row.original)).toEqual([smaller, larger]);
    await active.publish(overlap);
    const undo = await ordinaryAdmission(f, store, {
      kind: 'unmerge',
      original: smaller,
      undoJob: first,
      verificationReceipt: null,
      release: release.digest,
    });
    const split = (await undo.execute()).value;
    const changes = await allChanges(f, store, split);
    expect(changes.find((row) => row.original === smaller)).toEqual({
      original: smaller,
      previousTerminal: larger,
      terminal: smaller,
    });
    await active.publish(split);
    expect(await store.readMapping(f.pool, smaller)).toMatchObject({ state: 'mapped', terminal: smaller });
    expect(await store.readMapping(f.pool, larger)).toMatchObject({ state: 'mapped', terminal: larger });
    const repoint = await ordinaryAdmission(f, store, {
      kind: 'repoint',
      original: smaller,
      terminal: larger,
      release: release.digest,
    });
    const pointed = (await repoint.execute()).value;
    await active.publish(pointed);
    expect(await store.readMapping(f.pool, smaller)).toMatchObject({ state: 'mapped', terminal: larger });
    expect((await undo.execute()).value).toEqual(split); // Deep undo replay never reopens the split.
    expect(await store.readMapping(f.pool, smaller)).toMatchObject({ state: 'mapped', terminal: larger });
  });
});

test('reversal independently remains in flight across unavailable handoff without clearing its durable intent', async () => {
  await isolatedCutover(async (f) => {
    const publication = await startCutoverPublication(f);
    try {
      const birth = await f.create('Independent reversal catalogue');
      const catalogue = birth.subject.id;
      await waitForOrdinaryWriter(f, publication.index, catalogue, birth.component.position);
      const approved = await approvedVerification(f, catalogue, { registerActors: true });
      const { account, workflow } = approved;
      const agent = await ensureAccountAgent(f.pool, { account, kind: 'person', name: null });
      await finishCutoverWork(
        publication.workClient,
        `accounts.agent-verification:${workflow.id}:${workflow.receiptId}`,
        runAccountIdentityVerification(f.pool, publication.workClient, workflow.id, workflow.receiptId),
      );
      const verification = await readPublishedAgentIdentity(f, {
        kind: 'account-agent.verify',
        account,
        receipt: workflow.receiptId,
      });
      expect(verification?.state).toBe('published');
      const decision = await approved.commands.release(await approved.context('person'), {
        accountId: account,
        key: crypto.randomUUID(),
      });
      await expectAgentIdentityHandoffPending(
        f,
        publication.workClient,
        agent.subject.id,
        'accounts.agent-verification-reversal.unmerge',
        (input) => unmergeVerifiedAgent(f.pool, input),
        decision.value,
      );
      expect(
        (await f.admin.query('SELECT pending_agent_receipt_id FROM access.account WHERE account_id=$1', [account]))
          .rows,
      ).toEqual([{ pending_agent_receipt_id: decision.value.receiptId }]);
      await expect(enqueueAgentIdentityReversal(f.pool, publication.workClient, decision.value)).rejects.toMatchObject({
        code: 'identity_epoch_unavailable',
        message: 'Accounts source: original reversal SDK source association unavailable',
      });
    } finally {
      await publication.stop();
    }
  });
}, 240_000);

// Subjects transfer custody through terminal enrollment. The older
// bootstrap_custody table now serves member pages, not Subject pages.
async function pendingExport(f: Fixture, original: string) {
  const exported = await f.admin.query<{
    generation: string;
    transaction_id: string;
    epoch: number;
    position: string;
    source_revision: string;
  }>(
    `SELECT p.generation,p.transaction_id,c.epoch,c.position,b.source_revision
     FROM semantic.identity_epoch_bootstrap_page p
     JOIN semantic.identity_epoch_bootstrap_row b USING(partition_no,transaction_id)
     JOIN semantic.identity_epoch_native_commit c USING(partition_no,transaction_id)
     WHERE p.partition_no=$1 AND b.route=$2 AND b.original=$3 AND NOT p.acknowledged
       AND c.purpose='bootstrap' AND p.xmin=c.xmin`,
    [home(original), routeOf(original), original],
  );
  expect(exported.rows).toHaveLength(1);
  return exported.rows[0]!;
}

async function receivedExport(f: Fixture, original: string, terminal: string, delivery: string) {
  return (
    await f.admin.query(
      `SELECT o.closure_state,o.closure_source_revision,o.closure_source_epoch,o.source_generation
     FROM semantic.identity_epoch_original o
     JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=
       (o.partition_no,o.closure_registration_transaction)
     JOIN core.partition p ON p.partition_no=o.partition_no AND n.epoch=p.epoch AND n.position<=p.position
     WHERE o.partition_no=$1 AND o.terminal=$2 AND o.original=$3 AND o.closure_export_transaction=$4
       AND o.source_partition=$5 AND p.write_state='active' AND n.purpose='bootstrap'
       AND n.xmin::text=o.closure_registration_xid`,
      [home(terminal), terminal, original, delivery, home(original)],
    )
  ).rows;
}

async function replayExport(f: Fixture, original: string, saved: Awaited<ReturnType<typeof pendingExport>>) {
  const replay = await stepIdentityEpochBootstrap(f.pool, home(original));
  expect(replay.generation).toBe(BigInt(saved.generation));
  expect(replay.native).toEqual({
    partition: home(original),
    transactionId: saved.transaction_id,
    epoch: saved.epoch,
    position: BigInt(saved.position),
  });
}

// Active terminal directories reject unregistered DML. Both old and new
// originals must drain before the native source mutation can advance either head.
async function changeMembership(f: Fixture, terminal: string, member: string, replacement?: string) {
  const partition = home(terminal);
  await runIdentityTerminalCommand(f.pool, { maintenance: true, partition }, async (tx) => {
    await admitIdentityTerminalCapture(tx, replacement ? [terminal, replacement] : [terminal]);
    const key = [routeOf(terminal), terminal, member];
    const result = replacement
      ? await tx.query(
          'UPDATE semantic.merge_member SET subject_id=$4 WHERE route=$1 AND subject_id=$2 AND member_id=$3',
          [...key, replacement],
        )
      : await tx.query('DELETE FROM semantic.merge_member WHERE route=$1 AND subject_id=$2 AND member_id=$3', key);
    expect(result.rowCount).toBe(1);
    return { value: null, events: [{ type: IDENTITY_EPOCH_PROGRESS, data: { partition, generation: '1' } }] };
  });
}

test('source export survives failed control custody and exact native redelivery leaves a newer lower key pending', async () => {
  await isolatedCutover(async (f) => {
    const terminal = (await f.create('Dirty destination', 0x4e10)).subject.id;
    const original = await crossHomeLegacy(f, terminal, 0x4d10);
    await installIdentityEpochBootstrap(f.pool);
    await bootstrapHomes(f, [terminal]);
    await interruptNativeStatement(
      f,
      /INSERT INTO semantic\.identity_epoch_original\(partition_no,generation,original,terminal,/i,
      () => stepIdentityEpochBootstrap(f.pool, home(original)),
    );
    const saved = await pendingExport(f, original);
    expect(await receivedExport(f, original, terminal, saved.transaction_id)).toEqual([]);
    const pending = await sourceHead(f.deployment, original);
    expect(BigInt(pending.revision)).toBeGreaterThan(BigInt(pending.captured_revision));
    await replayExport(f, original, saved);
    expect(await receivedExport(f, original, terminal, saved.transaction_id)).toMatchObject([
      { closure_state: 'installed', closure_source_revision: pending.revision },
    ]);
    const store = identityEpochStore();
    expect(await store.readMapping(f.pool, original)).toMatchObject({ state: 'mapped', original, terminal });
    const lower = newId(0x4d10).replace(/^.{8}/, '00000000');
    expect(lower < original).toBe(true);
    await birthAt(f, lower);
    // A native birth already has custody. Its next captured edit is a new
    // obligation below the previously committed source frontier.
    expect(await store.readMapping(f.pool, lower)).toMatchObject({ state: 'mapped', terminal: lower });
    const predecessor = (await f.create('Lower key predecessor', 0x4c10)).id;
    await appendEdge(f.deployment, predecessor, lower);
    await appendMember(f.deployment, lower, predecessor);
    const dirty = await sourceHead(f.deployment, lower);
    expect(BigInt(dirty.revision)).toBeGreaterThan(BigInt(dirty.captured_revision));
    await bootstrapHomes(f, [lower, predecessor]);
    expect(await sourceHead(f.deployment, lower)).toEqual({
      revision: dirty.revision,
      captured_revision: dirty.revision,
    });
    expect(await store.readMapping(f.pool, lower)).toMatchObject({ state: 'mapped', original: lower, terminal: lower });
    expect(await store.readMapping(f.pool, predecessor)).toMatchObject({ state: 'mapped', terminal: lower });
  });
});

test('native capture retains both old and new membership keys and deletion negatives after a saved empty source page', async () => {
  await isolatedCutover(async (f) => {
    const old = (await f.create('Capture terminal', 0x5e10)).id;
    const member = await crossHomeLegacy(f, old, 0x5f10);
    const replacement = (await f.create('Replacement terminal', 0x5e10)).id;
    const sourceHome = home(old);
    await installIdentityEpochBootstrap(f.pool);
    await bootstrapHomes(f, [old]);
    const empty = await stepIdentityEpochBootstrap(f.pool, sourceHome);
    expect(empty.state).toBe('caught-up');
    expect(empty.work.rows).toBe(0);
    const received = async () =>
      (
        await f.admin.query(
          'SELECT terminal FROM semantic.identity_epoch_legacy_member WHERE partition_no=$1 AND original=$2',
          [sourceHome, member],
        )
      ).rows;
    expect(await received()).toEqual([{ terminal: old }]);
    // Redirect history is immutable. Only an Accounts reversal can delete its
    // revoked redirect. Exercise OLD and NEW on the mutable membership source.
    await expect(
      f.admin.query('UPDATE semantic.redirect SET subject_id=$3 WHERE route=$1 AND subject_id=$2', [
        routeOf(member),
        member,
        newId(routeOf(member)!),
      ]),
    ).rejects.toMatchObject({ code: '23514', message: 'Semantic redirects are immutable' });
    await expect(
      f.admin.query('DELETE FROM semantic.redirect WHERE route=$1 AND subject_id=$2', [routeOf(member), member]),
    ).rejects.toMatchObject({ code: '23514', message: 'Semantic redirects are immutable' });
    await appendEdge(f.deployment, member, replacement);
    await changeMembership(f, old, member, replacement);
    const oldNew = (
      await f.admin.query(
        `SELECT original::text,revision,captured_revision FROM semantic.identity_epoch_dirty
       WHERE route=$1 AND original=ANY($2::uuid[]) ORDER BY original`,
        [0x5e10, [old, replacement]],
      )
    ).rows;
    expect(oldNew.map((row) => row.original)).toEqual([old, replacement].sort());
    for (const row of oldNew) expect(BigInt(row.revision)).toBeGreaterThan(BigInt(row.captured_revision));
    const pending = async () =>
      (
        await f.admin.query(
          `SELECT terminal,revision FROM semantic.identity_epoch_member_dirty
       WHERE route=$1 AND terminal=ANY($2::uuid[]) AND original=$3 AND pending ORDER BY terminal`,
          [routeOf(old), [old, replacement], member],
        )
      ).rows;
    const moved = await pending();
    expect(moved.map((row) => row.terminal)).toEqual([old, replacement].sort());
    await changeMembership(f, replacement, member);
    const deleted = await pending();
    expect(deleted.map((row) => row.terminal)).toEqual([old, replacement].sort());
    expect(BigInt(deleted.find((row) => row.terminal === replacement).revision)).toBeGreaterThan(
      BigInt(moved.find((row) => row.terminal === replacement).revision),
    );
    const next = await stepIdentityEpochBootstrap(f.pool, sourceHome);
    expect(next.generation).toBeGreaterThan(empty.generation);
    await bootstrapHomes(f, [old, member]);
    expect(await received()).toEqual([]);
    expect(await pending()).toEqual([]);
    const store = identityEpochStore();
    expect(await store.readMapping(f.pool, member)).toMatchObject({ state: 'mapped', terminal: replacement });
    for (const id of [old, replacement])
      expect(await store.readMapping(f.pool, id)).toMatchObject({ state: 'mapped', original: id, terminal: id });
  });
});

test('control custody precedes a failed source ack and newer dirty head survives exact page redelivery', async () => {
  await isolatedCutover(async (f) => {
    const terminal = (await f.create('ACK terminal', 0x6f10)).subject.id;
    const original = await crossHomeLegacy(f, terminal, 0x6e10);
    await installIdentityEpochBootstrap(f.pool);
    await bootstrapHomes(f, [terminal]);
    await interruptNativeStatement(f, /UPDATE semantic\.identity_epoch_dirty SET captured_revision=\$3/i, () =>
      stepIdentityEpochBootstrap(f.pool, home(original)),
    );
    const saved = await pendingExport(f, original);
    expect(await receivedExport(f, original, terminal, saved.transaction_id)).toEqual([
      {
        closure_state: 'installed',
        closure_source_revision: saved.source_revision,
        closure_source_epoch: saved.epoch,
        source_generation: saved.generation,
      },
    ]);
    const exportedHead = await sourceHead(f.deployment, original);
    expect(BigInt(exportedHead.revision)).toBeGreaterThan(BigInt(exportedHead.captured_revision));
    const replacement = (await f.create('Later ACK destination', 0x6f20)).id;
    await appendEdge(f.deployment, original, replacement);
    const newer = await sourceHead(f.deployment, original);
    expect(BigInt(newer.revision)).toBeGreaterThan(BigInt(exportedHead.revision));
    await replayExport(f, original, saved);
    const afterAck = await sourceHead(f.deployment, original);
    expect(afterAck.revision).toBe(newer.revision);
    expect(BigInt(afterAck.captured_revision)).toBeLessThan(BigInt(afterAck.revision));
    await bootstrapHomes(f, [terminal, replacement, original]);
    expect(await sourceHead(f.deployment, original)).toEqual({
      revision: newer.revision,
      captured_revision: newer.revision,
    });
    const store = identityEpochStore();
    expect(await store.readMapping(f.pool, original)).toMatchObject({ state: 'mapped', terminal: replacement });
  });
});

test('reclamation refuses active immutable inputs and crash replay reclaims first and deep generations before later admission', async () => {
  await withPublication(async (f, active) => {
    const original = (await f.create('Reclamation original', 0x7d10)).subject.id;
    const terminal = (await f.create('Reclamation terminal', 0x7e10)).subject.id;
    const store = identityEpochStore();
    // Match the owner's actual membership/generation DELETE, without choosing a new table or public port.
    const deletion = /DELETE\s+FROM\s+semantic\.identity_epoch_(?:original|mapping_generation)\b/i;
    let undoJob: import('../../src/semantic/identity-adapters/identity-epoch-contract.ts').IdentityJobRef | undefined;
    const saved: {
      request: Awaited<ReturnType<typeof ordinaryAdmission>>;
      job: import('../../src/semantic/identity-adapters/identity-epoch-contract.ts').IdentityJobRef;
    }[] = [];
    for (let history = 0; history < 3; history++) {
      const intent: import('../../src/semantic/identity-adapters/identity-epoch-contract.ts').IdentityIntent =
        history === 1
          ? { kind: 'unmerge', original, undoJob: undoJob!, verificationReceipt: null, release: release.digest }
          : { kind: 'merge', redirected: original, survivor: terminal, release: release.digest };
      const request = await ordinaryAdmission(f, store, intent);
      const job = (await request.execute()).value;
      if (intent.kind === 'merge') undoJob = job;
      saved.push({ request, job });
      const input = await allChanges(f, store, job);
      const initial = await observeCutoverSQL(f, () => stepIdentityEpochMapping(f.pool, job));
      expect(initial.queries.filter((q) => deletion.test(q.sql))).toHaveLength(0);
      await expect(stepIdentityGenerationReclaim(f.pool, job)).rejects.toMatchObject({
        code: 'identity_epoch_unavailable',
      });
      expect(await allChanges(f, store, job)).toEqual(input);
      // Stop the registered coordinator before its first reclamation lock. A
      // redelivery of the very same native worker step must resume committed state.
      await duringNativeSQL(
        active,
        /SELECT i\.control_partition,i\.terminal,i\.generation,i\.owner_epoch,i\.basis_version,j\.scope_digest/i,
        () => active.publish(job),
        async () => {
          expect((await store.readJob(f.pool, job))?.state).toBe('published');
          const mapped = await store.readMapping(f.pool, original);
          expect(mapped).toMatchObject({ state: 'mapped', terminal: history === 1 ? original : terminal });
          async function reclaim() {
            for (let page = 0; page < 100; page++) {
              if ((await stepIdentityGenerationReclaim(f.pool, job)) === 'complete') return;
            }
            throw new Error('Native reclamation did not exhaust the two retired inputs');
          }
          await interruptNativeStatement(f, deletion, reclaim);
          expect(await hasIdentityGenerationToReclaim(f.pool, job)).toBe(true);
          const reclaimed = await observeCutoverSQL(f, reclaim);
          const deletes = reclaimed.queries.filter((q) => deletion.test(q.sql));
          expect(deletes.length).toBeGreaterThan(0);
          for (const query of deletes) expect(query.rows).toBeLessThanOrEqual(100);
          const empty = await observeCutoverSQL(f, reclaim);
          expect(empty.queries.filter((q) => deletion.test(q.sql) && q.rows > 0)).toHaveLength(0);
          expect(await store.readMapping(f.pool, original)).toEqual(mapped);
        },
        { worker: true },
      );
      for (const retained of saved) {
        expect((await retained.request.execute()).value).toEqual(retained.job);
        expect((await store.readJob(f.pool, retained.job))?.state).toBe('published');
      }
      // The next iteration admits only after real reclamation; old empty replay must not close its work.
    }
  });
});

import { createLifecycleCommands, LIFECYCLE_ACTIONS } from '../../src/access/lifecycle.ts';
import { ERASURE_PARTICIPANTS, readErasureStatus } from '../../src/access/erasure.ts';

test('account bearing native identity custody remains one semantic erasure obligation when its control locator is unavailable', async () => {
  await isolatedCutover(async (f) => {
    const account = newId(0x8d10);
    const real = await createRealAccess(f.admin, { owner: account }, [...LIFECYCLE_ACTIONS.keys()]);
    const access = real.access({ actions: LIFECYCLE_ACTIONS });
    await real.grant({ route: 0x8d10, id: account }, 'owner', 'account:delete');
    const agent = await ensureAccountAgent(f.pool, { account, kind: 'person', name: null });
    const context = {
      actor: await access.authenticate(real.bearer('owner'), { pool: f.pool, deadline: Date.now() + 5000 }),
      deadline: Date.now() + 5000,
    };
    await createLifecycleCommands({ pool: f.pool, access }).tombstone(context, {
      accountId: account,
      key: crypto.randomUUID(),
    });
    const status = await readErasureStatus(f.pool, account);
    expect(Object.keys(status!.participants).sort()).toEqual([...ERASURE_PARTICIPANTS[1]].sort());
    expect(status?.participants.semantic?.outcome).toBe('pending');
    expect(status?.participants.access?.outcome).toBe('pending');
    const store = identityEpochStore();
    await withoutOwner(f, home(agent.subject.id), async () => {
      expect(await store.readMapping(f.pool, agent.subject.id)).toEqual({
        state: 'unavailable',
        reason: 'moved-owner',
      });
      const unavailable = await readErasureStatus(f.pool, account);
      expect(unavailable?.participants.semantic?.outcome).toBe('pending');
      expect(unavailable?.completedAt).toBeNull();
    });
    // Reading, owner absence and identity reclamation are never an erased/none ACK. The missing Semantic
    // cleanup producer must later obtain native per-owner/minimized shared custody; this test supplies none.
    expect((await readErasureStatus(f.pool, account))?.participants.semantic?.outcome).toBe('pending');
  });
});
