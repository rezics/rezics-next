import { expect, setDefaultTimeout, test } from 'bun:test';
import type { Pool, PoolClient } from 'pg';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { lockNativeContributionAdmission } from '../../src/access/gates/contribution-admission.ts';
import { findAchievementEvidenceResult, recordAchievementEvidence } from '../../src/achievement/award.ts';
import type {
  AchievementDefinition,
  AchievementEvidence,
  AchievementEvidenceResult,
} from '../../src/achievement/contract.ts';
import { createNativeEconomyLedger, createNativeEconomyWallet } from '../../src/composition/economy.ts';
import { createNativeRewardCreditIssuePort } from '../../src/composition/economy-reward-credit.ts';
import {
  createFirstPostClaimReader,
  createFirstPostTrialComposition,
} from '../../src/composition/incentive-first-post.ts';
import {
  readOpeningPublicationTakedown,
  readPublicOpeningPublication,
} from '../../src/content/public-opening-publication.ts';
import type { RewardCreditReceipt } from '../../src/economy/reward-programme/issue.ts';
import { projectBatch, type CloudEvent } from '../../src/events/log.ts';
import { createKernel, realmAwareContentAccess } from '../../src/http/kernel.ts';
import {
  createFirstPostBinding,
  openingPublicationLocator,
  openingTakedownEvent,
  openingTakedownLocator,
} from '../../src/incentive/first-post-binding.ts';
import { correctFirstPostProgression } from '../../src/incentive/first-post-correction.ts';
import type { FirstPostActionInput, FirstPostReceipt } from '../../src/incentive/first-post.ts';
import { bindFirstPostRewardOwners } from '../../src/incentive/owner-ports.ts';
import { contributionProgressGate } from '../../src/incentive/routes.ts';
import { readPartition } from '../../src/partition/partition.ts';
import { findFirstPostXpGrant, readContributionTrack } from '../../src/progression/track.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { nativeOperator } from '../content/support/native-system.ts';
import { postPublicationFixture, publicationType } from '../content/support/post-publication-fixture.ts';
import { checkGrowth, openGrowthDatabase, settle, type GrowthDatabase } from '../support/growth.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

setDefaultTimeout(180_000);

const definition = {
  key: 'first-approved-post',
  version: 1,
  title: 'First approved post',
  description: 'Publish your first post.',
  hidden: false,
  profileEligible: false,
  inboxEligible: false,
  approvedPosts: 1,
  adoptedCorrections: 0,
} satisfies AchievementDefinition;
const achievementVersion = { key: definition.key, version: definition.version };

async function publications(
  pool: Pool,
  postId: string,
  consumer: string,
  type: string = publicationType,
): Promise<CloudEvent[]> {
  const events: CloudEvent[] = [];
  for (let step = 0; step < 8; step++) {
    const batch = await projectBatch(pool, {
      consumer,
      partition: partitionOf(routeOf(postId)!),
      async apply(envelopes) {
        for (const envelope of envelopes)
          for (const event of envelope.events)
            if (
              event.type === type &&
              (event.subject === postId || (event.data as { targetId?: string }).targetId === postId)
            )
              events.push(event);
      },
    });
    if (batch.status !== 'read') throw new Error(`Publication log unavailable: ${batch.status}`);
    if (batch.envelopes === 0) return events;
  }
  throw new Error('Publication log did not drain within the fixture bound');
}

function achievementEvidence(input: FirstPostActionInput): AchievementEvidence {
  return {
    accountId: input.accountId,
    source: 'approved-post',
    sourceId: input.postId,
    eventId: input.sourceEventId,
    occurredAt: input.occurredAt,
    profileSafe: false,
  };
}

function exactAward(input: FirstPostActionInput, result: AchievementEvidenceResult | null) {
  if (!result) return null;
  expect(result.receipt).toEqual({
    accountId: input.accountId,
    source: 'approved-post',
    sourceId: input.postId,
    eventId: input.sourceEventId,
  });
  expect(result.unlocks).toEqual([achievementVersion]);
  return {
    status: 'succeeded' as const,
    ownerReceiptId: `urn:rezics:achievement:${input.accountId}:${definition.key}:${definition.version}`,
  };
}

test('a public opening earns three exact owner results and recovery records only the absent result', async () => {
  const fixture = await postPublicationFixture();
  let growth: GrowthDatabase | undefined;
  try {
    const { author, pool, system } = fixture;
    const { accountId } = author.actor;
    const trialGrant = `gate:${contributionProgressGate}`;
    const operator = nativeOperator(system);
    expect((await fixture.call('GET', '/v1/achievements')).status).toBe(403);
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, [trialGrant, 'gate:achievements', 'gate:economy']);
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, operator.actor.accountId, ['gate:achievements']);
    async function useDefinition(operation: 'draft' | 'publish', body: object): Promise<void> {
      const response = await system.kernel.handle(
        new Request(`https://content.test/v1/platform/achievements/${operation}`, {
          method: 'POST',
          headers: { authorization: `Bearer ${operator.bearer}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      );
      const payload = await response.text();
      expect(response.status, payload).toBe(200);
      expect(JSON.parse(payload)).toEqual({ ok: true });
    }
    await useDefinition('draft', definition);
    await useDefinition('publish', achievementVersion);

    const home = await readPartition(pool, partitionOf(GLOBAL_CONTEXT.route));
    const recipientHome = await readPartition(pool, partitionOf(routeOf(accountId)!));
    if (!home || !recipientHome || home.node !== recipientHome.node)
      throw new Error('Native Economy requires co-located Global and account authority');
    const programme = {
      mode: 'test',
      bookId: `test:${crypto.randomUUID()}`,
      programId: 'first-post-test',
      assetId: 'test-credit-1',
      issuanceSource: 'first-post-test',
      amount: '1',
      node: home.node,
    } as const;
    const startsAt = new Date().toISOString();
    const trial = createFirstPostTrialComposition({ accountId, startsAt, credit: programme });
    const trialClaim = createFirstPostClaimReader(pool, { accountId, startsAt });
    const claimContext = () => ({ deadline: Date.now() + 2_000 });
    expect(await trialClaim({ accountId, occurredAt: '2020-01-01T00:00:00Z' }, claimContext())).toEqual({
      kind: 'outside-policy',
    });
    expect(await trialClaim({ accountId, occurredAt: startsAt }, claimContext())).toEqual({ kind: 'unclaimed' });
    const reader = createKernel({
      pool,
      routeKey: system.routeKey,
      tokens: system.tokenKeys,
      access: () => system.access,
      receiptKeys: testReceiptKeys(),
      contributionTrialView: trial.view(pool),
    });
    const readProgress = (bearer: string) =>
      reader.handle(
        new Request('https://content.test/v1/contributionProgress', {
          headers: { authorization: 'Bearer ' + bearer },
        }),
      );
    const initialProgress = await readProgress(author.bearer);
    expect(initialProgress.status).toBe(200);
    expect(initialProgress.headers.get('cache-control')).toBe('private, no-store');
    expect(await initialProgress.json()).toMatchObject({
      admission: 'admitted',
      progress: { level: 1, totalXp: 0 },
      explanation: null,
    });
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, system.actors.other.actor.accountId, ['gate:any']);
    const broadOnlyAccount = system.actors.other.actor.accountId;
    const broadOnlyClaim = createFirstPostClaimReader(pool, { accountId: broadOnlyAccount, startsAt });
    expect(await broadOnlyClaim({ accountId: broadOnlyAccount, occurredAt: startsAt }, claimContext())).toEqual({
      kind: 'outside-policy',
    });
    const outsideTrial = await readProgress(system.actors.other.bearer);
    expect(outsideTrial.status).toBe(403);
    expect(outsideTrial.headers.get('cache-control')).toBe('private, no-store');
    const ledger = createNativeEconomyLedger(pool, programme.bookId);
    const walletPort = createNativeEconomyWallet(pool, programme);
    const wallet = { accountId, assetId: programme.assetId };
    expect(
      await ledger.provisionAssetProgram({
        id: programme.assetId,
        programId: programme.programId,
        issuanceSource: programme.issuanceSource,
        version: '1',
        scale: 0,
        transferable: false,
        supplyCap: '10',
        redeemable: true,
        expiresAt: null,
      }),
    ).toMatchObject({ kind: 'ok' });
    expect(await ledger.enrollAssetProgramRecipient({ ...wallet, issuanceSource: programme.issuanceSource })).toEqual({
      kind: 'ok',
      value: null,
    });

    const draft = await fixture.thread('draft');
    expect(await publications(pool, draft.firstPost.id, 'combined_first_post_draft')).toEqual([]);
    expect(await readContributionTrack(pool, accountId)).toMatchObject({
      progress: { version: 1, level: 1, totalXp: 0, nextLevelXp: 100 },
      activity: [],
    });
    const beforeAward = await fixture.call('GET', '/v1/achievements');
    expect(beforeAward.status).toBe(200);
    expect(beforeAward.value).toMatchObject({ rows: [{ ...achievementVersion, state: 'in-progress' }] });
    const published = await fixture.revise(draft.firstPost, { visibility: 'published' });
    expect(published.status).toBe(200);
    const publicRead = await fixture.call('GET', `/v1/threads/${draft.id}`, undefined, { anonymous: true });
    expect(publicRead.status).toBe(200);
    expect(publicRead.value.thread.firstPost.id).toBe(draft.firstPost.id);
    const [publication, ...duplicates] = await publications(pool, draft.firstPost.id, 'combined_first_post_public');
    if (!publication) throw new Error('The native log lacks the public opening');
    expect(duplicates).toEqual([]);
    expect(publication.data).toMatchObject({
      threadId: draft.id,
      itemId: draft.firstPost.id,
      revisionId: published.value.post.revisionId,
      actorId: accountId,
    });
    const opening = openingPublicationLocator(publication);
    const sourceDependencies = {
      pool,
      access: realmAwareContentAccess(system.access),
      tokens: system.tokenKeys,
      clock: () => new Date(),
    };
    const readApprovedOpening = (locator: typeof opening, targetPool = pool) =>
      readPublicOpeningPublication({ ...sourceDependencies, pool: targetPool }, locator, {
        deadline: Date.now() + 30_000,
      });
    const source = await readApprovedOpening(opening);
    if (!source) throw new Error('Content did not attest the public opening');
    expect(source).toMatchObject({ accountId, sourceEventId: publication.id, postId: draft.firstPost.id });

    // Admission is specific to one fixture account and locks the live grant in the XP transaction.
    async function recipientAllowed(connection: Pool | PoolClient, recipient: string): Promise<boolean> {
      if (recipient !== accountId) return false;
      const outcome = await connection.query(
        `SELECT 1 FROM access.account AS account
         JOIN access.resource_grant AS grant_row ON grant_row.subject_id = account.account_id
         WHERE account.route = $1 AND account.account_id = $2 AND account.state = 'active' AND NOT account.authn_fenced
           AND grant_row.route = 0 AND grant_row.resource_id = $3 AND grant_row.subject_kind = 'identity'
           AND grant_row.subject_role = '' AND grant_row.action = $4 AND grant_row.valid @> clock_timestamp()
         FOR SHARE OF account, grant_row`,
        [routeOf(accountId), accountId, GLOBAL_CONTEXT.id, trialGrant],
      );
      return outcome.rowCount === 1;
    }
    const readAward = async (input: FirstPostActionInput, targetPool = pool) =>
      exactAward(input, await findAchievementEvidenceResult(targetPool, achievementEvidence(input)));
    const interruption = new Error('Economy committed before the coordinator received its result');
    const attempts = { xp: [] as string[], achievement: [] as string[], credit: [] as string[] };
    const creditIssues: string[] = [];
    let committedCredit: RewardCreditReceipt | undefined;
    function coordinator(interruptCredit: boolean, targetPool = pool) {
      const credit = createNativeRewardCreditIssuePort(targetPool, programme);
      const ports = bindFirstPostRewardOwners(targetPool, {
        readApprovedOpening: (locator) => readApprovedOpening(locator, targetPool),
        authorizeRecipient: (candidate) => recipientAllowed(targetPool, candidate.accountId),
        lockAdmission: (client, candidate) =>
          lockNativeContributionAdmission(client, { accountId: candidate.accountId, node: programme.node }),
        lockXpRecipient: (client, candidate) =>
          lockNativeContributionAdmission(client, { accountId: candidate.accountId, node: programme.node }),
        achievement: {
          reconcile: (input) => readAward(input, targetPool),
          async issue(input) {
            const award = exactAward(input, await recordAchievementEvidence(targetPool, achievementEvidence(input)));
            if (!award) throw new Error('Achievement did not record an unlock');
            return award;
          },
        },
        testCredit: {
          async reconcile(input) {
            const result = await credit.reconcile(input);
            if (result.kind !== 'ok') throw new Error(`Credit reconciliation failed: ${result.kind}`);
            return result.value && { status: 'succeeded', ownerReceiptId: result.value.operationId };
          },
          async issue(input) {
            creditIssues.push(input.actionId);
            const result = await credit.issue(input);
            if (result.kind !== 'ok') throw new Error(`Credit issuance failed: ${result.kind}`);
            if (interruptCredit) {
              committedCredit = result.value;
              throw interruption;
            }
            return { status: 'succeeded', ownerReceiptId: result.value.operationId };
          },
        },
      });
      return createFirstPostBinding(targetPool, {
        ...ports,
        xp(input) {
          attempts.xp.push(input.actionId);
          return ports.xp(input);
        },
        achievement(input) {
          attempts.achievement.push(input.actionId);
          return ports.achievement(input);
        },
        test_credit(input) {
          attempts.credit.push(input.actionId);
          return ports.test_credit(input);
        },
      });
    }

    const first = coordinator(true);
    await expect(first.run(opening)).rejects.toHaveProperty('errors', [interruption]);
    const partial = await first.read(accountId);
    if (!partial || !committedCredit)
      throw new Error('Interruption preceded Economy commit or retained Incentive work');
    expect(partial).toMatchObject({
      ...source,
      original: opening,
      actions: {
        xp: { result: { status: 'succeeded' } },
        achievement: { result: { status: 'succeeded' } },
        test_credit: { result: null },
      },
    });
    expect(await trialClaim(source, claimContext())).toEqual({ kind: 'claimed', sourceEventId: publication.id });
    expect(await createFirstPostClaimReader(pool)(source, claimContext())).toEqual({
      kind: 'claimed',
      sourceEventId: publication.id,
    });
    const xp = await findFirstPostXpGrant(pool, { ...partial, actionId: partial.actions.xp.actionId });
    if (!xp) throw new Error('The recorded XP result has no owner entry');
    expect(partial.actions.xp.result).toEqual({ status: 'succeeded', ownerReceiptId: xp.entryId });
    expect(partial.actions.achievement.result).toEqual(
      await readAward({ ...partial, actionId: partial.actions.achievement.actionId }),
    );
    const awardPage = await fixture.call('GET', '/v1/achievements');
    expect(awardPage.status).toBe(200);
    expect(awardPage.value).toMatchObject({
      rows: [
        {
          ...achievementVersion,
          state: 'earned',
          evidence: [{ source: 'approved-post', reference: draft.firstPost.id }],
        },
      ],
    });
    expect((await fixture.call('GET', '/v1/achievements', undefined, { other: true })).status).toBe(403);
    expect(await readContributionTrack(pool, accountId)).toMatchObject({
      progress: { version: 1, level: 2, totalXp: 100, nextLevelXp: null },
      activity: [{ kind: 'first_post', xpDelta: 100 }],
    });
    expect(await walletPort.readBalance(wallet)).toMatchObject({ kind: 'ok', value: { posted: '1', available: '1' } });

    const unsettledView = await readProgress(author.bearer);
    expect(unsettledView.status).toBe(200);
    expect(await unsettledView.json()).toMatchObject({
      admission: 'admitted',
      progress: { level: 2, totalXp: 100 },
      explanation: { kind: 'approved_opening_post', deltaXp: 100 },
      achievement: { status: 'complete', name: definition.title },
      testCredit: { status: 'pending' },
    });

    // Recovery can reconcile a committed result after current source disclosure is gone.
    await fixture.command(`/v1/posts/${draft.firstPost.id}:takeDown`, { reason: 'Withdraw the current opening' }, 200);
    expect(await readApprovedOpening(opening)).toBeNull();
    const restarted = coordinator(false);
    await restarted.run(opening);
    const complete: FirstPostReceipt = {
      ...partial,
      actions: {
        ...partial.actions,
        test_credit: {
          actionId: partial.actions.test_credit.actionId,
          result: { status: 'succeeded', ownerReceiptId: committedCredit.operationId },
        },
      },
    };
    expect(await restarted.read(accountId)).toEqual(complete);
    const settledView = await readProgress(author.bearer);
    expect(settledView.status).toBe(200);
    expect(await settledView.json()).toMatchObject({
      admission: 'admitted',
      testCredit: { status: 'complete', issued: '1' },
    });
    const [takedown] = await publications(
      pool,
      draft.firstPost.id,
      'combined_first_post_takedown',
      openingTakedownEvent,
    );
    if (!takedown) throw new Error('The native log lacks the post takedown');
    const withdraw = (targetPool = pool) =>
      correctFirstPostProgression(
        targetPool,
        (locator) =>
          readOpeningPublicationTakedown(
            { pool: targetPool },
            { publication: opening, takedown: locator },
            { deadline: Date.now() + 30_000 },
          ),
        openingTakedownLocator(takedown),
      );
    const correction = await withdraw();
    expect(correction).toEqual({ entryId: expect.any(String) });
    expect(await withdraw()).toEqual(correction);
    const correctedView = await readProgress(author.bearer);
    expect(correctedView.status).toBe(200);
    expect(await correctedView.json()).toMatchObject({
      admission: 'admitted',
      progress: { level: 1, totalXp: 0 },
      explanation: { kind: 'source_correction', deltaXp: -100 },
      testCredit: { status: 'complete', issued: '1' },
    });
    await restarted.run(opening);
    const laterOpening = await fixture.thread();
    const [laterPublication] = await publications(pool, laterOpening.firstPost.id, 'combined_first_post_repost');
    if (!laterPublication) throw new Error('The later opening did not publish');
    await restarted.run(openingPublicationLocator(laterPublication));
    expect(await restarted.read(accountId)).toEqual(complete);
    expect(attempts.xp).toEqual([partial.actions.xp.actionId]);
    expect(attempts.achievement).toEqual([partial.actions.achievement.actionId]);
    expect(attempts.credit).toEqual([partial.actions.test_credit.actionId, partial.actions.test_credit.actionId]);
    expect(creditIssues).toEqual([partial.actions.test_credit.actionId]);
    expect(new Set(Object.values(complete.actions).map((receipt) => receipt.result?.ownerReceiptId)).size).toBe(3);
    expect(await walletPort.readStatement({ ...wallet, limit: 2 })).toEqual({
      kind: 'ok',
      value: {
        entries: [
          expect.objectContaining({
            operationId: committedCredit.statementOperationId,
            kind: 'issue',
            postedDelta: '1',
          }),
        ],
        next: null,
      },
    });

    growth = await openGrowthDatabase(pool.options.connectionString!);
    // Record initial estimates for the fixed Content and Economy relations before scoped growth.
    await settle(growth, { analyze: true });
    const recovering = coordinator(false, growth.pool);
    const otherAuthor = system.actors.other.actor.accountId;
    const postRoute = routeOf(laterOpening.id)!;
    const prepare = async ({ admin }: GrowthDatabase) => {
      // Restore the isolated fixture's lost-result boundary. The actual owner credit,
      // original publication and takedown, and original award and XP grant stay in place.
      await admin.query(
        `UPDATE incentive.first_post_action SET status = NULL, owner_receipt_id = NULL
         WHERE account_id = $1 AND kind = 'test_credit'`,
        [accountId],
      );
      await admin.query('UPDATE incentive.first_post SET withdrawal_event_id = NULL WHERE account_id = $1', [
        accountId,
      ]);
      await admin.query('DELETE FROM progression.xp_entry WHERE account_id = $1 AND kind = $2', [
        accountId,
        'correction',
      ]);
    };
    const exercise = async (db: GrowthDatabase) => {
      const before = { xp: attempts.xp.length, award: attempts.achievement.length, credit: attempts.credit.length };
      await recovering.run(opening);
      expect(await recovering.read(accountId)).toEqual(complete);
      await recovering.run(opening);
      const corrected = await withdraw(db.pool);
      expect(corrected).toEqual({ entryId: expect.any(String) });
      expect(await withdraw(db.pool)).toEqual(corrected);
      expect(await readContributionTrack(db.pool, accountId)).toMatchObject({
        progress: { level: 1, totalXp: 0 },
        activity: [
          { kind: 'first_post', xpDelta: 100 },
          { kind: 'correction', xpDelta: -100 },
        ],
      });
      expect(attempts.xp.length).toBe(before.xp);
      expect(attempts.achievement.length).toBe(before.award);
      expect(attempts.credit.length).toBe(before.credit + 1);
      expect(creditIssues).toEqual([partial.actions.test_credit.actionId]);
    };
    const report = await checkGrowth(growth, {
      name: 'Incentive native first-post owner recovery correction and replay',
      scales: [256, 1024, 4096],
      repetitions: 2,
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      seededRelations: [
        'content.post',
        'content.revision',
        'incentive.first_post',
        'incentive.first_post_action',
        'progression.xp_entry',
      ],
      async grow(db, scale, previous) {
        const posts = Array.from({ length: scale - previous }, () => newId(postRoute));
        const revisions = posts.map(() => newId(postRoute));
        await db.admin.query(
          `WITH posts AS (
             INSERT INTO content.post
               (route, thread_id, post_id, author_account_id, head_revision_id, visibility,
                security_revision, recorded_transaction_id, created_at)
             SELECT $1, $2, post_id, $3, revision_id, 'published', 1, gen_random_uuid(), now()
             FROM unnest($4::uuid[], $5::uuid[]) AS population(post_id, revision_id)
             RETURNING route, thread_id, post_id, head_revision_id, recorded_transaction_id
           )
           INSERT INTO content.revision
             (route, thread_id, post_id, revision_id, body, body_sha256, search_text, licence, subject_ids,
              board_id, availability, recorded_transaction_id)
           SELECT p.route, p.thread_id, p.post_id, p.head_revision_id, r.body, r.body_sha256, r.search_text,
                  r.licence, r.subject_ids, r.board_id, 'available', p.recorded_transaction_id
           FROM posts p CROSS JOIN content.revision r WHERE r.route = $1 AND r.revision_id = $6`,
          [postRoute, laterOpening.id, otherAuthor, posts, revisions, laterOpening.firstPost.revisionId],
        );
        await db.admin.query(
          `WITH receipts AS (
             INSERT INTO incentive.first_post
               (account_id, source_event_id, post_id, occurred_at, policy_version,
                source_partition, source_epoch, source_position)
             SELECT gen_random_uuid(), gen_random_uuid(), post_id, now(), 1, $2, 1, ordinal
             FROM unnest($1::uuid[]) WITH ORDINALITY AS population(post_id, ordinal)
             RETURNING account_id, source_event_id
           ), actions AS (
             INSERT INTO incentive.first_post_action (account_id, kind, action_id, status, owner_receipt_id)
             SELECT account_id, kind, gen_random_uuid(), 'succeeded', gen_random_uuid()::text
             FROM receipts CROSS JOIN (VALUES ('xp'), ('achievement'), ('test_credit')) kinds(kind)
             RETURNING account_id, kind, action_id
           )
           INSERT INTO progression.xp_entry
             (account_id, track, version, kind, entry_id, action_id, source_event_id, xp_delta)
           SELECT r.account_id, 'contribution', 1, 'first_post', gen_random_uuid(), a.action_id, r.source_event_id::text, 100
           FROM receipts r JOIN actions a USING (account_id) WHERE a.kind = 'xp'`,
          [posts, partitionOf(postRoute)],
        );
      },
      prepare,
      async warmup(db) {
        await prepare(db);
        await exercise(db);
      },
      operation: exercise,
    });
    console.info(
      'Incentive native first-post growth',
      report.samples.map(({ scale, cost }) => ({
        scale,
        rows: cost.rows,
        blocks: cost.blocks,
        statements: cost.statements,
      })),
    );
  } finally {
    try {
      await growth?.close();
    } finally {
      await fixture.close();
    }
  }
}, 240_000);
