import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { findAchievementEvidenceResult } from '../../src/achievement/award.ts';
import { createAchievementDraft, publishAchievementDefinition } from '../../src/achievement/definitions.ts';
import type { AchievementPostPublicationLocator } from '../../src/achievement/post-observation.ts';
import { createNativeEconomyLedger } from '../../src/composition/economy.ts';
import { readFirstPostReceipt } from '../../src/incentive/first-post.ts';
import { contributionProgressGate } from '../../src/incentive/routes.ts';
import { readPartition } from '../../src/partition/partition.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { WORK_APPLICATION } from '../../src/work/client.ts';
import { postPublicationFixture, publicationType } from '../content/support/post-publication-fixture.ts';
import { testReceiptKeysEnv } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';
import { workerTestEnv } from '../support/worker-env.ts';

const workflowName = 'achievement.observePostPublication';
const firstAward = { key: 'first-approved-post', version: 1 } as const;
const cumulativeAward = { key: 'two-approved-posts', version: 1 } as const;

async function waitFor<T>(label: string, read: () => T | null | Promise<T | null>, timeout = 30_000): Promise<T> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const current = await read();
    if (current !== null) return current;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
    await Bun.sleep(40);
  }
}

async function withWorker(env: NodeJS.ProcessEnv, run: () => Promise<void>) {
  const child = Bun.spawn(
    [
      process.execPath,
      '--no-env-file',
      fileURLToPath(new URL('./support/post-observation-worker-child.ts', import.meta.url)),
    ],
    { cwd: fileURLToPath(new URL('../../', import.meta.url)), env, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' },
  );
  let output = '';
  const stdout = (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of child.stdout) output += decoder.decode(chunk, { stream: true });
  })();
  const stderr = new Response(child.stderr).text();
  try {
    await waitFor(
      'Achievement Worker startup',
      () => {
        if (child.exitCode !== null) throw new Error(`Achievement Worker exited with code ${child.exitCode}`);
        return output.includes('ACHIEVEMENT_POST_WORKER_READY') ? true : null;
      },
      90_000,
    );
    await run();
    await child.stdin.end();
    expect(await waitFor('Achievement Worker shutdown', () => child.exitCode, 10_000)).toBe(0);
  } catch (cause) {
    if (child.exitCode === null) child.kill('SIGKILL');
    await child.exited;
    await stdout;
    const failures = (await stderr).slice(-12_000);
    throw new Error(`Achievement Worker check failed\n${output.slice(-12_000)}\n${failures}`, { cause });
  }
}

async function originalFor(pool: Pool, postId: string): Promise<AchievementPostPublicationLocator> {
  const partition = partitionOf(routeOf(postId)!);
  const { rows } = await pool.query<{ eventId: string; epoch: number; position: string }>(
    `SELECT id::text AS "eventId", epoch, position::text
       FROM core.outbox
      WHERE partition_no=$1 AND type=$2 AND subject=$3
      LIMIT 2`,
    [partition, publicationType, postId],
  );
  expect(rows).toHaveLength(1);
  return { ...rows[0]!, partition };
}

async function observeAchievementWorkflow(pool: Pool, locator: AchievementPostPublicationLocator) {
  const workflowId = `${WORK_APPLICATION}:${workflowName}:${locator.eventId}`;
  const workflow = await waitFor(workflowId, async () => {
    const { rows } = await pool.query<{
      status: string;
      name: string;
      queue_name: string;
      queue_partition_key: string;
      inputs: string;
    }>(
      `SELECT status, name, queue_name, queue_partition_key, durable.inputs
         FROM dbos.workflow_status JOIN dbos.workflow_input AS durable USING (workflow_uuid)
        WHERE workflow_uuid=$1`,
      [workflowId],
    );
    const current = rows[0];
    if (!current) return null;
    if (['ERROR', 'CANCELLED', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED'].includes(current.status))
      throw new Error(`${workflowId} settled as ${current.status}`);
    return current.status === 'SUCCESS' ? current : null;
  });
  expect(workflow).toMatchObject({
    name: workflowName,
    queue_name: 'effects',
    queue_partition_key: `achievement-post:${locator.partition}`,
  });
  expect(JSON.parse(workflow.inputs).json).toEqual([locator]);
}

async function holdCreditReconciliation(pool: Pool) {
  const client = await pool.connect();
  let released = false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '0'");
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query('LOCK TABLE economy.reward_credit_issue IN ACCESS EXCLUSIVE MODE');
    const { rows } = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
    const pid = rows[0]?.pid;
    if (pid === undefined) throw new Error('The credit test lock has no native backend PID');
    return {
      async waitForAttempt() {
        await waitFor('Incentive credit reconciliation blocked on its native table', async () => {
          const { rows } = await pool.query<{ waiting: boolean }>(
            `SELECT EXISTS (
               SELECT 1 FROM pg_locks
                WHERE relation='economy.reward_credit_issue'::regclass AND NOT granted
                  AND $1::integer = ANY(pg_blocking_pids(pid))
             ) AS waiting`,
            [pid],
          );
          return rows[0]?.waiting ? true : null;
        });
      },
      async release() {
        if (released) return;
        released = true;
        try {
          await client.query('ROLLBACK');
        } finally {
          client.release();
        }
      },
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
    throw error;
  }
}

test('Achievement observes a current reply through native Work while the claimed opening credit is pending', async () => {
  const fixture = await postPublicationFixture();
  let creditFence: Awaited<ReturnType<typeof holdCreditReconciliation>> | undefined;
  try {
    const { author, pool, system } = fixture;
    const { accountId } = author.actor;
    const home = await readPartition(pool, partitionOf(GLOBAL_CONTEXT.route));
    const recipientHome = await readPartition(pool, partitionOf(routeOf(accountId)!));
    if (!home || home.node !== recipientHome?.node) throw new Error('The native trial requires co-located authority');
    const programme = {
      bookId: `test:${crypto.randomUUID()}`,
      programId: 'first-post-test',
      assetId: 'test-credit-1',
      issuanceSource: 'first-post-test',
      amount: '1',
    };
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
    ).toEqual({ kind: 'ok', value: null });

    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, [
      'gate:achievements',
      'gate:economy',
      `gate:${contributionProgressGate}`,
    ]);
    for (const [version, title, approvedPosts] of [
      [firstAward, 'First approved post', 1],
      [cumulativeAward, 'Two approved posts', 2],
    ] as const) {
      await createAchievementDraft(pool, {
        ...version,
        title,
        description: 'Publish approved posts.',
        hidden: false,
        profileEligible: false,
        inboxEligible: false,
        approvedPosts,
        adoptedCorrections: 0,
      });
      await publishAchievementDefinition(pool, version);
    }

    const startsAt = new Date().toISOString();
    const env = workerTestEnv({
      DATABASE_URL: pool.options.connectionString!,
      REYLO_CONFIG: process.env.REYLO_CONFIG,
      KERNEL_POOL_ACQUIRE_TIMEOUT_MS: process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS,
      KERNEL_EXECUTOR_ID: 'achievement-post-proof',
      KERNEL_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
      KERNEL_SESSION_KEYS: `1:${Buffer.from(system.tokenKeys.keys.get(1)!).toString('base64url')}`,
      ...testReceiptKeysEnv(),
      KERNEL_ECONOMY_BOOK_ID: programme.bookId,
      KERNEL_ECONOMY_NODE: home.node,
      KERNEL_FIRST_POST_TRIAL: JSON.stringify({
        accountId,
        startsAt,
        programId: programme.programId,
        assetId: programme.assetId,
        issuanceSource: programme.issuanceSource,
        amount: programme.amount,
      }),
    });
    const opening = await fixture.thread('published');
    const openingLocator = await originalFor(pool, opening.firstPost.id);
    const withdrawn = await fixture.reply(opening.id, 'published');
    const withdrawnLocator = await originalFor(pool, withdrawn.id);
    await fixture.command(`/v1/posts/${withdrawn.id}:takeDown`, { reason: 'Withdraw before the Worker reads it' }, 200);

    function evidenceFor(postId: string) {
      return { accountId, source: 'approved-post', sourceId: postId } as const;
    }

    const fence = (creditFence = await holdCreditReconciliation(pool));
    await withWorker(env, async () => {
      try {
        const pending = await waitFor('settled opening XP and Achievement actions', async () => {
          const receipt = await readFirstPostReceipt(pool, accountId);
          return receipt?.actions.xp.result?.status === 'succeeded' &&
            receipt.actions.achievement.result?.status === 'succeeded'
            ? receipt
            : null;
        });
        expect(pending).toMatchObject({
          original: openingLocator,
          postId: opening.firstPost.id,
          actions: { test_credit: { result: null } },
        });
        await fence.waitForAttempt();

        const reply = await fixture.reply(opening.id, 'published');
        const replyLocator = await originalFor(pool, reply.id);
        expect(replyLocator.partition).toBe(openingLocator.partition);
        await observeAchievementWorkflow(pool, withdrawnLocator);
        await observeAchievementWorkflow(pool, replyLocator);
        expect(await findAchievementEvidenceResult(pool, evidenceFor(withdrawn.id))).toBeNull();
        expect(await findAchievementEvidenceResult(pool, evidenceFor(reply.id))).toEqual({
          receipt: { ...evidenceFor(reply.id), eventId: replyLocator.eventId },
          unlocks: [cumulativeAward],
        });
        expect(await findAchievementEvidenceResult(pool, evidenceFor(opening.firstPost.id))).toEqual({
          receipt: { ...evidenceFor(opening.firstPost.id), eventId: openingLocator.eventId },
          unlocks: [firstAward],
        });
        expect(await readFirstPostReceipt(pool, accountId)).toEqual(pending);
      } finally {
        await fence.release();
      }
      await waitFor('credit issuance after the lock releases', async () => {
        const receipt = await readFirstPostReceipt(pool, accountId);
        return receipt?.actions.test_credit.result?.status === 'succeeded' ? true : null;
      });
    });
  } finally {
    await creditFence?.release();
    await fixture.close();
  }
}, 240_000);
