import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { recordAchievementEvidence } from '../../src/achievement/award.ts';
import { createAchievementDraft, publishAchievementDefinition } from '../../src/achievement/definitions.ts';
import { EFFECTS_CONSUMER } from '../../src/events/effects.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { LOCATOR_EFFECTS_QUEUE } from '../../src/work/queues.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { testReceiptKeysEnv } from '../support/receipt-keys.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';
import { workerTestEnv } from '../support/worker-env.ts';

const effect = 'achievement_erasure';
const tombstoned = 'com.rezics.access.account-tombstoned.v1';
const version = { key: 'erasure-proof', version: 1 };

async function waitFor<T>(label: string, observe: () => T | null | Promise<T | null>, timeout = 30_000): Promise<T> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await observe();
    if (value !== null) return value;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
    await Bun.sleep(30);
  }
}

async function withKernelWorker(env: NodeJS.ProcessEnv, run: () => Promise<void>) {
  const child = Bun.spawn(
    [
      process.execPath,
      '--no-env-file',
      fileURLToPath(new URL('./support/achievement-erasure-locator-worker-child.ts', import.meta.url)),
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
      'the Kernel erasure worker to start',
      () => {
        if (child.exitCode !== null) throw new Error(`Kernel Worker exited with code ${child.exitCode}`);
        return output.includes('ACHIEVEMENT_ERASURE_LOCATOR_WORKER_READY') ? true : null;
      },
      90_000,
    );
    await run();
    await child.stdin.end();
    expect(await waitFor('the Kernel erasure worker to stop', () => child.exitCode, 15_000)).toBe(0);
    await stdout;
    await stderr;
  } catch (cause) {
    if (child.exitCode === null) child.kill('SIGKILL');
    await child.exited;
    await stdout;
    throw new Error(`Kernel erasure worker failed\n${output.slice(-12_000)}\n${(await stderr).slice(-12_000)}`, {
      cause,
    });
  }
}

async function holdAccountAnchor(pool: Pool, accountId: string) {
  const lock = await pool.connect();
  let released = false;
  try {
    await lock.query('BEGIN');
    await lock.query("SET LOCAL idle_in_transaction_session_timeout = '0'");
    expect(
      (await lock.query('SELECT account_id FROM achievement.account WHERE account_id=$1 FOR UPDATE', [accountId])).rows,
    ).toEqual([{ account_id: accountId }]);
    const { rows } = await lock.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
    return {
      pid: rows[0]!.pid,
      async release() {
        if (released) return;
        released = true;
        try {
          await lock.query('ROLLBACK');
        } finally {
          lock.release();
        }
      },
    };
  } catch (error) {
    await lock.query('ROLLBACK').catch(() => {});
    lock.release();
    throw error;
  }
}

test('the default Kernel Work erasure locator stays open after relay delivery until the Achievement account is clean', async () => {
  const fixture = await postPublicationFixture();
  let accountFence: Awaited<ReturnType<typeof holdAccountAnchor>> | undefined;
  try {
    const { pool, system } = fixture;
    const runtime = accountDeletionRuntime(system);
    const persona = await runtime.person();
    const { accountId } = persona;
    const route = routeOf(accountId)!;
    const partition = partitionOf(route);
    await installIdentityGrants(pool, PLATFORM_RESOURCE.id, accountId, ['gate:achievements']);
    await createAchievementDraft(pool, {
      ...version,
      title: 'Contribution',
      description: 'Publish a contribution.',
      hidden: false,
      profileEligible: false,
      inboxEligible: false,
      approvedPosts: 1,
      adoptedCorrections: 0,
    });
    await publishAchievementDefinition(pool, version);
    expect(
      (
        await recordAchievementEvidence(pool, {
          accountId,
          source: 'approved-post',
          sourceId: newId(route),
          eventId: newId(route),
          occurredAt: new Date().toISOString(),
          profileSafe: false,
        })
      ).unlocks,
    ).toEqual([version]);

    const fence = (accountFence = await holdAccountAnchor(pool, accountId));
    await deletePersona({ pool, auth: runtime.auth }, persona);
    const source = await pool.query<{ epoch: number; position: string; event_seq: number }>(
      `SELECT epoch, position::text, event_seq FROM core.outbox
       WHERE partition_no=$1 AND type=$2 AND subject=$3 LIMIT 2`,
      [partition, tombstoned, accountId],
    );
    expect(source.rows).toHaveLength(1);
    const { epoch, position, event_seq: eventSeq } = source.rows[0]!;
    const sourcePosition = BigInt(position);
    const workflowId = effectWorkflowId({ partition, epoch, position: sourcePosition, events: [] }, eventSeq, effect);
    const env = workerTestEnv({
      DATABASE_URL: pool.options.connectionString!,
      REYLO_CONFIG: process.env.REYLO_CONFIG,
      KERNEL_POOL_ACQUIRE_TIMEOUT_MS: process.env.KERNEL_POOL_ACQUIRE_TIMEOUT_MS,
      KERNEL_EXECUTOR_ID: 'achievement-erasure-locator-proof',
      KERNEL_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
      KERNEL_SESSION_KEYS: `1:${Buffer.from(system.tokenKeys.keys.get(1)!).toString('base64url')}`,
      ...testReceiptKeysEnv(),
    });

    async function observeLocator() {
      const { rows } = await pool.query<{
        workflow_id: string;
        effect: string;
        state: 'open' | 'done' | 'resolved';
        opened_at: string;
        workflow_name: string | null;
        workflow_status: string | null;
        queue_name: string | null;
        queue_partition_key: string | null;
        checkpoint: string | null;
        source_state: 'open' | 'completed' | null;
        remaining: boolean;
      }>(
        `SELECT l.workflow_id, l.effect, l.state, l.opened_at::text, w.name AS workflow_name,
                w.status AS workflow_status, w.queue_name, w.queue_partition_key,
                p.position::text AS checkpoint,
                (
                  SELECT state FROM core.history_event_consumer
                  WHERE partition_no=$2 AND position=$3::bigint AND event_seq=$4
                    AND consumer=$5 AND workflow_id=l.workflow_id
                ) AS source_state,
                EXISTS (
                  SELECT 1 FROM achievement.account WHERE account_id=$6
                  UNION ALL SELECT 1 FROM achievement.evidence WHERE account_id=$6
                  UNION ALL SELECT 1 FROM achievement.award WHERE account_id=$6
                  UNION ALL SELECT 1 FROM achievement.proof WHERE account_id=$6
                  UNION ALL SELECT 1 FROM achievement.correction WHERE account_id=$6 OR operator_id=$6
                  UNION ALL SELECT 1 FROM achievement.erasure_progress WHERE account_id=$6
                ) AS remaining
         FROM access.erasure_locator_work l
         LEFT JOIN dbos.workflow_status w ON w.workflow_uuid=l.workflow_id
         LEFT JOIN core.consumer_checkpoint p ON p.partition_no=$2 AND p.consumer=$7
         WHERE l.workflow_id=$1`,
        [workflowId, partition, position, eventSeq, effect, accountId, EFFECTS_CONSUMER],
      );
      const current = rows[0];
      if (['ERROR', 'CANCELLED', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED'].includes(current?.workflow_status ?? ''))
        throw new Error(`Achievement erasure workflow settled as ${current?.workflow_status}`);
      return current ?? null;
    }

    await withKernelWorker(env, async () => {
      const opened = await waitFor('the exact delivered locator and a blocked native purge', async () => {
        const current = await observeLocator();
        if (!current) return null;
        if (current.state !== 'open') throw new Error('The locator closed while the Achievement account was locked');
        if (current.checkpoint === null || BigInt(current.checkpoint) < sourcePosition) return null;
        const blocked = await pool.query<{ blocked: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
               AND $1::integer=ANY(pg_blocking_pids(pid)) AND query LIKE '%achievement.purge_account_page%'
           ) AS blocked`,
          [fence.pid],
        );
        return blocked.rows[0]?.blocked ? current : null;
      });
      expect(opened).toMatchObject({
        workflow_id: workflowId,
        effect,
        state: 'open',
        workflow_name: 'effect',
        queue_name: LOCATOR_EFFECTS_QUEUE,
        queue_partition_key: `${effect}:${partition}`,
        source_state: 'open',
        remaining: true,
      });
      const coordinator = await waitFor('the real Accounts erasure coordinator', async () => {
        const { rows } = await pool.query<{ name: string }>(
          `SELECT w.name FROM access.erasure_native_progress p JOIN dbos.workflow_status w
           ON w.workflow_uuid='erasure:'||p.progress_id::text WHERE p.route=$1 AND p.account_id=$2`,
          [routeOf(accountId), accountId],
        );
        return rows[0] ?? null;
      });
      expect(coordinator).toEqual({ name: 'access.erasure' });

      await fence.release();
      const done = await waitFor('the owner cleanup and locator workflow to settle', async () => {
        const current = await observeLocator();
        if (current?.state === 'resolved') throw new Error('Achievement erasure needed manual locator resolution');
        if (current?.state !== 'done') return null;
        if (current.remaining) throw new Error('The locator closed before Achievement account data was removed');
        return current.workflow_status === 'SUCCESS' ? current : null;
      });
      expect(done).toMatchObject({
        workflow_id: workflowId,
        effect,
        state: 'done',
        opened_at: opened.opened_at,
        source_state: 'completed',
        remaining: false,
      });
    });
  } finally {
    await accountFence?.release();
    await fixture.close();
  }
}, 180_000);
