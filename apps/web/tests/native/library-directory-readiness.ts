import { Pool } from 'pg';
import type { OwnerIndexWorkFrontier } from '../../../../services/kernel/src/library/owner-index.ts';
import { routeOf } from '../../../../services/kernel/src/route/route.ts';
import { createWorkClient } from '../../../../services/kernel/src/work/client.ts';
import { settledWithin } from './lifecycle.ts';
import type { NativeWebStack } from './stack.ts';

function libraryFixturePool(stack: NativeWebStack) {
  return new Pool({
    connectionString: stack.databaseUrl,
    max: 1,
    connectionTimeoutMillis: 1_500,
    query_timeout: 5_000,
  });
}

/** Bring the isolated owner's real index and accepted profile metadata to directory readiness. */
export async function prepareLibraryDirectory(
  stack: NativeWebStack,
  accountId: string,
  signal: AbortSignal,
  { requireContinueSource = false } = {},
) {
  const pool = libraryFixturePool(stack);
  const deadline = Date.now() + 60_000;
  // Use the same registered owner-index work as the periodic sweep and released-discovery fixture.
  const workflowName = 'library.ownerIndex';
  try {
    const work = await createWorkClient(stack.databaseUrl);
    try {
      while (Date.now() < deadline) {
        signal.throwIfAborted();
        const { rows } = await pool.query<{
          phase: OwnerIndexWorkFrontier['phase'] | null;
          subject: string | null;
          fact: string | null;
          chronologyReady: boolean | null;
          activityAfter: string | null;
          pendingPin: boolean;
          collectionId: string | null;
        }>(
          // Match readOwnerIndexWorkFrontier without loading the Kernel's named SQL in the test process.
          `SELECT CASE WHEN repair.label_id IS NOT NULL THEN 'label-repair'
                       WHEN phase='ready' AND NOT personal_coverage_ready THEN 'personal' ELSE phase END AS phase,
                  CASE WHEN repair.label_id IS NOT NULL THEN repair.after_subject
                       WHEN phase='ready' THEN personal_coverage_after ELSE control.after_subject END AS subject,
                  CASE WHEN repair.label_id IS NOT NULL THEN repair.label_id
                       WHEN phase='ready' THEN personal_coverage_after ELSE after_fact END AS fact,
                  chronology_ready AS "chronologyReady", activity_after_subject AS "activityAfter",
                  EXISTS (SELECT 1 FROM library.owner_index_pin
                    WHERE route=$1 AND account_id=$2 AND NOT meaning_ready) AS "pendingPin",
                  source.collection_id AS "collectionId"
           FROM (SELECT $1::integer AS route,$2::uuid AS account_id) owner
           LEFT JOIN library.owner_index_control control USING (route,account_id)
           LEFT JOIN LATERAL (
             SELECT label_id,after_subject FROM library.owner_index_label_repair
             WHERE route=control.route AND account_id=control.account_id ORDER BY label_id LIMIT 1
           ) repair ON true
           LEFT JOIN library.logical_everything_source source
             ON (source.route,source.account_id)=(owner.route,owner.account_id)`,
          [routeOf(accountId), accountId],
        );
        const { phase, subject, fact, chronologyReady, activityAfter, pendingPin, collectionId } = rows[0]!;
        const frontier = phase && { phase, subject, fact };
        const metadata = phase === 'ready' && (!requireContinueSource || chronologyReady === true);
        if (metadata && !pendingPin) return collectionId;

        // A racing sweep can advance the observed frontier. The worker fences the exact owner and frontier.
        const stage = metadata
          ? 'accepted profile metadata'
          : phase === 'ready'
            ? `Continue chronology after ${activityAfter ?? 'start'}`
            : `owner index ${phase ?? 'start'}`;
        // This setup waits for each page. Dispatch it on the worker's general queue so scheduled
        // partition sweeps on maintenance cannot hold its turn. The owner workflow still enqueues its own successors.
        const handle = await work.enqueue(
          { workflowName, queueName: 'workflows', workflowID: `${workflowName}:native-web:${crypto.randomUUID()}` },
          { accounts: [accountId], frontier, metadata },
        );
        const completed = await settledWithin(
          handle.getResult().then(() => true),
          Math.max(0, deadline - Date.now()),
        );
        if (!completed) throw new Error(`Collections setup timed out in ${workflowName} at ${stage}`);
      }
      throw new Error(`Collections setup timed out checking ${workflowName} readiness`);
    } finally {
      await work.close();
    }
  } finally {
    await pool.end();
  }
}

/** Complete the owner's native chronology and prepare the exact logical Source used by Continue. */
export async function prepareLibraryContinue(stack: NativeWebStack, accountId: string, signal: AbortSignal) {
  const collectionId = await prepareLibraryDirectory(stack, accountId, signal, { requireContinueSource: true });
  if (collectionId === null) throw new Error('Continue owner is ready but has no logical Everything Source');
  await prepareEverythingSource(stack, accountId, collectionId, signal);
}

async function observeSource(pool: Pool, collectionId: string) {
  const { rows } = await pool.query(
    `SELECT (SELECT generation::text FROM library.logical_everything_source
               WHERE route=$1 AND collection_id=$2) AS "logicalGeneration",
            (SELECT generation FROM library.canonical_source_head
               WHERE route=$1 AND collection_id=$2) AS head,
            (SELECT jsonb_agg(jsonb_build_array(source_fence,frontier->>'driver',frontier->>'version',
                capture_id,committed_revision::text) ORDER BY source_fence)
               FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2) AS scopes,
            (SELECT jsonb_agg(jsonb_build_array(generation,state,driver,version::text) ORDER BY generation)
               FROM library.canonical_source_generation
               WHERE route=$1 AND collection_id=$2 AND state='working') AS working`,
    [routeOf(collectionId), collectionId],
  );
  return JSON.stringify(rows[0]);
}

/** Drive the installed Source worker until the exact fixture Source is published. */
export async function prepareEverythingSource(
  stack: NativeWebStack,
  accountId: string,
  collectionId: string,
  signal: AbortSignal,
  onReady?: (receipt: { workflowId: string; result: 'ready'; source: string | null }) => void,
) {
  const pool = libraryFixturePool(stack);
  const workflowName = 'library.canonicalSource';
  const deadline = performance.now() + 90_000;
  try {
    const work = await createWorkClient(stack.databaseUrl);
    try {
      let observed = await observeSource(pool, collectionId);
      while (performance.now() < deadline) {
        signal.throwIfAborted();
        const workflowId = `${workflowName}:native-web:${crypto.randomUUID()}`;
        const handle = await work.enqueue(
          { workflowName, queueName: 'workflows', workflowID: workflowId },
          { accounts: [accountId], collectionId },
        );
        const result = await settledWithin(handle.getResult(), Math.max(0, deadline - performance.now()));
        if (result === 'ready') {
          if (onReady)
            onReady({ workflowId, result, source: await observeSource(pool, collectionId).catch(() => null) });
          return;
        }
        await Bun.sleep(250);
        const next = await observeSource(pool, collectionId);
        // A maintenance turn can win the same native Source version fence.
        if (result !== 'more' && (result !== 'unavailable' || next === observed))
          throw new Error(`Everything fixture Source returned ${result ?? 'no result'} at ${next}`);
        observed = next;
      }
      throw new Error(`Everything fixture Source did not settle before the setup deadline at ${observed}`);
    } finally {
      await work.close();
    }
  } finally {
    await pool.end();
  }
}
