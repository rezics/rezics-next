import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { findAchievementEvidenceResult } from '../../src/achievement/award.ts';
import { createAchievementDraft, publishAchievementDefinition } from '../../src/achievement/definitions.ts';
import { createNativeEconomyLedger, createNativeEconomyWallet } from '../../src/composition/economy.ts';
import { createNativeRewardCreditIssuePort } from '../../src/composition/economy-reward-credit.ts';
import { openingTakedownEvent } from '../../src/incentive/first-post-binding.ts';
import { readFirstPostReceipt } from '../../src/incentive/first-post.ts';
import { contributionProgressGate } from '../../src/incentive/routes.ts';
import { readPartition } from '../../src/partition/partition.ts';
import { findFirstPostXpGrant, readContributionTrack } from '../../src/progression/track.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { WORK_APPLICATION } from '../../src/work/client.ts';
import { postPublicationFixture, publicationType } from '../content/support/post-publication-fixture.ts';
import { testReceiptKeysEnv } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';
import { workerTestEnv } from '../support/worker-env.ts';

async function waitFor(label: string, check: () => boolean | Promise<boolean>, timeout = 40_000): Promise<void> {
  const deadline = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
    await Bun.sleep(40);
  }
}

async function withTrialWorker(env: Record<string, string | undefined>, run: () => Promise<void>): Promise<void> {
  const child = Bun.spawn(
    [
      process.execPath,
      '--no-env-file',
      fileURLToPath(new URL('./support/first-post-worker-child.ts', import.meta.url)),
    ],
    { env, cwd: fileURLToPath(new URL('../../', import.meta.url)), stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' },
  );
  let output = '';
  const stdout = (async () => {
    for await (const chunk of child.stdout) output += new TextDecoder().decode(chunk);
  })();
  const stderr = new Response(child.stderr).text();
  const untilExit = () => waitFor('trial Worker shutdown', () => child.exitCode !== null, 10_000);

  try {
    await waitFor(
      'trial Worker startup',
      () => {
        if (child.exitCode !== null) throw new Error(`Trial Worker exited with code ${child.exitCode}`);
        return output.includes('FIRST_POST_WORKER_READY');
      },
      60_000,
    );
    await run();
    await child.stdin.end();
    await untilExit();
    expect(await child.exited).toBe(0);
  } catch (cause) {
    if (child.exitCode === null) child.kill('SIGKILL');
    await child.exited;
    await stdout;
    throw new Error(`Trial Worker check failed\n${output}\n${await stderr}`, { cause });
  }
}

async function originalFor(pool: Pool, postId: string, type = publicationType) {
  const partition = partitionOf(routeOf(postId)!);
  const { rows } = await pool.query<{ eventId: string; epoch: number; position: string }>(
    `SELECT id::text AS "eventId", epoch, position::text
       FROM core.outbox
      WHERE partition_no = $1 AND type = $2 AND (subject = $3 OR data->>'targetId' = $3)`,
    [partition, type, postId],
  );
  expect(rows).toHaveLength(1);
  return { ...rows[0]!, partition };
}

async function waitForNativeEffect(pool: Pool, workflowName: string, eventId: string) {
  const workflowId = `${WORK_APPLICATION}:${workflowName}:${eventId}`;
  await waitFor(workflowId, async () => {
    const {
      rows: [row],
    } = await pool.query<{ status: string; name: string; queue_name: string }>(
      'SELECT status, name, queue_name FROM dbos.workflow_status WHERE workflow_uuid = $1',
      [workflowId],
    );
    if (!row) return false;
    expect(row.name).toBe(workflowName);
    expect(row.queue_name).toBe('effects');
    if (['ERROR', 'CANCELLED', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED'].includes(row.status)) {
      throw new Error(`${workflowId} settled as ${row.status}`);
    }
    return row.status === 'SUCCESS';
  });
}

test('the configured Kernel Worker dispatches a public opening and its exact takedown through native Work', async () => {
  const fixture = await postPublicationFixture();
  try {
    const { author, pool, system } = fixture;
    const { accountId } = author.actor;
    const home = await readPartition(pool, partitionOf(GLOBAL_CONTEXT.route));
    const accountHome = await readPartition(pool, partitionOf(routeOf(accountId)!));
    if (!home || home.node !== accountHome?.node) throw new Error('Native trial authorities must share one node');

    const programme = {
      mode: 'test',
      bookId: `test:${crypto.randomUUID()}`,
      programId: 'first-post-test',
      assetId: 'test-credit-1',
      issuanceSource: 'first-post-test',
      amount: '1',
      node: home.node,
    } as const;
    const achievement = { key: 'first-approved-post', version: 1 } as const;
    await createAchievementDraft(pool, {
      ...achievement,
      title: 'First approved post',
      description: 'Publish your first post.',
      hidden: false,
      profileEligible: false,
      inboxEligible: false,
      approvedPosts: 1,
      adoptedCorrections: 0,
    });
    await publishAchievementDefinition(pool, achievement);
    const ledger = createNativeEconomyLedger(pool, programme.bookId);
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
    expect(
      await ledger.enrollAssetProgramRecipient({
        accountId,
        assetId: programme.assetId,
        issuanceSource: programme.issuanceSource,
      }),
    ).toMatchObject({ kind: 'ok' });

    const env = workerTestEnv({
      DATABASE_URL: pool.options.connectionString!,
      REYLO_CONFIG: process.env.REYLO_CONFIG,
      KERNEL_POOL_ACQUIRE_TIMEOUT_MS: process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS,
      KERNEL_EXECUTOR_ID: 'first-post-trial-worker',
      KERNEL_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
      KERNEL_SESSION_KEYS: `1:${Buffer.from(system.tokenKeys.keys.get(1)!).toString('base64url')}`,
      ...testReceiptKeysEnv(),
      KERNEL_ECONOMY_BOOK_ID: programme.bookId,
      KERNEL_ECONOMY_NODE: programme.node,
      KERNEL_FIRST_POST_TRIAL: JSON.stringify({
        accountId,
        startsAt: new Date().toISOString(),
        programId: programme.programId,
        assetId: programme.assetId,
        issuanceSource: programme.issuanceSource,
        amount: programme.amount,
      }),
    });
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, ['gate:achievements', 'gate:economy']);

    await withTrialWorker(env, async () => {
      const beforeGrant = await fixture.thread('published');
      const unfunded = await originalFor(pool, beforeGrant.firstPost.id);
      await waitForNativeEffect(pool, 'incentive.firstPost', unfunded.eventId);
      expect(await readFirstPostReceipt(pool, accountId)).toBeNull();
      expect(
        await findAchievementEvidenceResult(pool, {
          accountId,
          source: 'approved-post',
          sourceId: beforeGrant.firstPost.id,
        }),
      ).toBeNull();

      await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, [`gate:${contributionProgressGate}`]);
      const draft = await fixture.thread('draft');
      expect((await fixture.revise(draft.firstPost, { visibility: 'published' })).status).toBe(200);
      const original = await originalFor(pool, draft.firstPost.id);
      await waitForNativeEffect(pool, 'incentive.firstPost', original.eventId);
      const receipt = await readFirstPostReceipt(pool, accountId);
      if (!receipt) throw new Error('The admitted opening did not preserve its Incentive receipt');
      expect(receipt).toMatchObject({ accountId, postId: draft.firstPost.id, original, policyVersion: 1 });
      const { xp, achievement: awarded, test_credit: credit } = receipt.actions;
      expect(new Set([xp.actionId, awarded.actionId, credit.actionId]).size).toBe(3);

      const grant = await findFirstPostXpGrant(pool, {
        accountId,
        actionId: xp.actionId,
        sourceEventId: original.eventId,
      });
      if (!grant) throw new Error('Progression did not preserve the exact XP grant');
      expect(xp.result).toEqual({ status: 'succeeded', ownerReceiptId: grant.entryId });
      expect(await readContributionTrack(pool, accountId)).toMatchObject({
        progress: { version: 1, totalXp: 100, level: 2 },
        activity: [{ kind: 'first_post', xpDelta: 100 }],
      });
      expect(
        await findAchievementEvidenceResult(pool, {
          accountId,
          source: 'approved-post',
          sourceId: draft.firstPost.id,
        }),
      ).toEqual({
        receipt: { accountId, source: 'approved-post', sourceId: draft.firstPost.id, eventId: original.eventId },
        unlocks: [achievement],
      });
      expect(awarded.result).toEqual({
        status: 'succeeded',
        ownerReceiptId: `urn:rezics:achievement:${accountId}:${achievement.key}:${achievement.version}`,
      });

      const issue = await createNativeRewardCreditIssuePort(pool, programme).reconcile({
        accountId,
        actionId: credit.actionId,
        sourceEventId: original.eventId,
      });
      if (issue.kind !== 'ok' || !issue.value) throw new Error('Economy did not preserve the exact credit receipt');
      expect(credit.result).toEqual({ status: 'succeeded', ownerReceiptId: issue.value.operationId });

      await fixture.command(`/v1/posts/${draft.firstPost.id}:takeDown`, { reason: 'Withdraw the trial opening' }, 200);
      const takedown = await originalFor(pool, draft.firstPost.id, openingTakedownEvent);
      await waitForNativeEffect(pool, 'incentive.firstPostCorrection', takedown.eventId);
      expect(await readContributionTrack(pool, accountId)).toMatchObject({
        progress: { version: 1, totalXp: 0, level: 1 },
        activity: [
          { kind: 'first_post', xpDelta: 100 },
          { kind: 'correction', xpDelta: -100, reason: 'source_withdrawn' },
        ],
      });
      expect(await readFirstPostReceipt(pool, accountId)).toEqual(receipt);
      expect(
        await createNativeEconomyWallet(pool, programme).readStatement({
          accountId,
          assetId: programme.assetId,
          limit: 2,
        }),
      ).toEqual({
        kind: 'ok',
        value: {
          entries: [
            expect.objectContaining({
              operationId: issue.value.statementOperationId,
              kind: 'issue',
              postedDelta: '1',
            }),
          ],
          next: null,
        },
      });
    });
  } finally {
    await fixture.close();
  }
}, 180_000);
