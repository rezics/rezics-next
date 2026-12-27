import { nativeReceiptKeyCandidates } from '../command/receipt-key.ts';
import { createHash } from 'node:crypto';
import { DBOS, DBOSWorkflowConflictError } from '@dbos-inc/dbos-sdk';
import { setTimeout as delay } from 'node:timers/promises';
import { erasureCheckpoints, type Checkpoint } from './author-erasure-checkpoint.ts';
import {
  acknowledgePurge,
  cleanupTurn,
  decideErasurePage,
  initialErasureCursor,
  type Boundary,
} from './author-erasure-turn.ts';
import type { Pool } from 'pg';
import type { CurrentConsentReader } from '../access/auth-consent.ts';
import { createInitiatorRestorer } from './access-port.ts';
import { DurableInitiatorUnavailableError, GrantDeniedError } from '../access/contract/index.ts';
import { CommandUnavailableError, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access, AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { erasePostLogicalPageAsInitiator, type ErasureInitiator } from './erase-post.ts';
import type { ErasureJob } from './erasure-job.ts';
import { readErasureInitiator, readWorkflowErasureOperation } from './erasure-initiator.ts';
import type { OperationProgress, Status } from './operation-contract.ts';
import pagePosts from './page-erasure-posts.sql';
import pageReceipt from './read-erasure-page-receipt.sql';
import nullRevisions from './null-erased-revisions.sql';
import eraseMedia from './page-erasure-media.sql';

export type NativeDurableStep = <T>(name: string, action: () => Promise<T>) => Promise<T>;

export interface ErasureCheckpointAdapter {
  write(operationId: string, progress: OperationProgress): Promise<void>;
}

export type AuthorErasureWorkflowDependencies = Readonly<{
  pool: Pool;
  access: Access;
  readConsent: CurrentConsentReader;
  currentTime: () => Date;
  durableStep: NativeDurableStep;
  checkpoint: ErasureCheckpointAdapter;
  retry: { maxAttempts: number; intervalSeconds: number; backoffRate: number };
  /** The existing erasure job, composed by the governance workflow registration.
   * A missing job fails closed if a post actually has owned media to purge.
   */
  erasureJob?: ErasureJob;
}>;

export type AuthorErasureWorkflowResult = Readonly<{
  processedPosts: number;
  erasedRevisions: number;
}>;

/** Native failure is the operation's google.rpc.Status; adapters preserve code 7
 * from DBOS's stored error, alongside its native progress event.
 */
class ErasurePermissionDenied extends Error implements Status {
  readonly code = 7;
  constructor() {
    super('Author erasure permission is no longer available');
    this.name = 'ErasurePermissionDenied';
  }
}

type Statement = { sql: string; params: readonly string[]; '~reylo': { input: object; element: object } };
async function query<S extends Statement>(client: AccessClient, statement: S, input: S['~reylo']['input']) {
  const values = input as Record<string, unknown>;
  return (
    await client.query<S['~reylo']['element']>(
      statement.sql,
      statement.params.map((name) => values[name]),
    )
  ).rows;
}

/** Shared by native read steps and cost tests. The supplied client has one
 * independently anchored content partition. No authority is derived here.
 */
export async function pageAuthorErasurePosts(
  client: AccessClient,
  input: (typeof pagePosts)['~reylo']['input'] & {
    partition_no: number;
    initiator_id: string;
    operation_id: string;
  },
) {
  const posts = await pagePosts.run(client, input);
  if (!posts.length) return [];
  const receipt = await pageReceipt.run(client, {
    partition_no: input.partition_no,
    initiator_id: input.initiator_id,
    idempotency_keys: nativeReceiptKeyCandidates(
      client,
      'content.author-erasure.page',
      input.initiator_id,
      `wf:${input.operation_id}:erase:${input.after_at}:${input.after_id}`,
    ),
    post_ids: posts.map((post) => post.post_id),
  });
  return posts.map((row) => {
    if (row.post_id === null || row.at === null) throw new Error('Invalid erasure page identity');
    return {
      post_id: row.post_id,
      at: row.at,
      committed: row.availability === 'erased' && (receipt?.present ?? false),
      erased_revisions: receipt?.erased_revisions ?? '0',
    };
  });
}

export async function nullErasedRevisionPage(client: AccessClient, input: (typeof nullRevisions)['~reylo']['input']) {
  return (await query(client, nullRevisions, input)).map((row) => {
    if (row.revision_id === null || row.at === null || row.changed === null)
      throw new Error('Invalid retained revision identity');
    return { revision_id: row.revision_id, at: row.at, changed: row.changed };
  });
}

export async function eraseRevisionMedia(client: AccessClient, input: (typeof eraseMedia)['~reylo']['input']) {
  return (await query(client, eraseMedia, input)).map((row) => {
    if (row.media_id === null || row.container_id === null || row.changed === null)
      throw new Error('Invalid owned media identity');
    return { media_id: row.media_id, container_id: row.container_id, changed: row.changed };
  });
}

// DBOS owns cancellation and execution. Only transient failures at a stalled
// owner boundary spend this retry allowance. Never nest SDK retry loops.
async function retryTurn<T>(
  retry: AuthorErasureWorkflowDependencies['retry'],
  action: (attempt: number) => Promise<T>,
) {
  for (let attempt = 1; ; attempt++) {
    const step = DBOS.stepStatus;
    if (!step) throw new Error('Expected a registered erasure step');
    step.cancelSignal.throwIfAborted();
    step.timeoutSignal?.throwIfAborted();
    try {
      return await action(attempt);
    } catch (error) {
      if (
        error instanceof ErasurePermissionDenied ||
        error instanceof DBOSWorkflowConflictError ||
        step.cancelSignal.aborted ||
        step.timeoutSignal?.aborted ||
        attempt >= retry.maxAttempts
      )
        throw error;
      const wait = 1000 * retry.intervalSeconds * retry.backoffRate ** (attempt - 1);
      await delay(wait, undefined, { signal: step.cancelSignal });
    }
  }
}

/** Four fixed driver calls and one barrier event. Content owns only the
 * committed continuation inside the original, immutable workflow binding. */
export async function runAuthorErasure(
  deps: AuthorErasureWorkflowDependencies,
  operationId: string,
): Promise<AuthorErasureWorkflowResult> {
  const route = routeOf(operationId);
  if (route === null) throw new ErasurePermissionDenied();
  const partition = partitionOf(route);
  const prefix = `wf:${operationId}:`;
  const workflowId = DBOS.workflowID;
  if (!workflowId) throw new ErasurePermissionDenied();
  const checkpoints = erasureCheckpoints(deps.pool, route, operationId, workflowId);
  const step: NativeDurableStep = (name, action) => deps.durableStep(prefix + name, action);
  const read = <T>(action: (client: AccessClient) => Promise<T>) =>
    withConnection(deps.pool, async (client) => {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      try {
        const anchor = await readPartition(client, partition);
        if (!anchor) throw new CommandUnavailableError('deadline', partition);
        if (anchor.writeState === 'moved') throw new CommandUnavailableError('moved', partition, anchor.movedTo);
        const value = await action(client);
        await client.query('COMMIT');
        return value;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    });
  const source = await step('source', () =>
    retryTurn(deps.retry, async () => {
      const identity = await read(async (client) => {
        const row = await readWorkflowErasureOperation(client, {
          partition_no: partition,
          route,
          operation_id: operationId,
        });
        if (!row || !row.native_workflow_id || row.native_workflow_id !== DBOS.workflowID)
          throw new ErasurePermissionDenied();
        return {
          threadId: row.thread_id,
          authorId: row.author_account_id,
          accountId: row.initiator_account_id,
          clientId: row.actor_client_id,
          requestedBy: row.actor_requested_by,
          upperAt: row.upper_created_at,
          upperId: row.upper_post_id,
          empty: row.empty_scope,
        };
      });
      const domain = await checkpoints.start(initialErasureCursor(operationId, identity.empty));
      return { ...identity, domain };
    }),
  );
  const journal = checkpoints.bind(source.domain);
  const restorer = createInitiatorRestorer({
    pool: deps.pool,
    access: deps.access,
    // The restorer supplies a fresh connection. Both point reads must share
    // one snapshot, just as the original source/receipt join did.
    readOperation: async (client, operation, time) => {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      try {
        const record = await readErasureInitiator(client, operation, time);
        await client.query('COMMIT');
        return record;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    },
    readConsent: deps.readConsent,
  });
  const initiator: ErasureInitiator = {
    kind: 'durable-initiator',
    restorer,
    operation: { route, id: operationId, kind: 'content.author-erasure', sourceId: operationId },
    accountId: source.accountId,
    clientId: source.clientId,
    requestedBy: source.requestedBy,
  };
  const commandDependencies = {
    pool: deps.pool,
    access: deps.access,
    clock: deps.currentTime,
  };
  const pageInput = {
    partition_no: partition,
    route,
    operation_id: operationId,
    initiator_id: source.accountId,
    thread_id: source.threadId,
    author_id: source.authorId,
    upper_at: source.upperAt!,
    upper_id: source.upperId!,
  };
  // Mechanical receipts retain the actual initiating person's receipt namespace,
  // with NULL command basis (platform attribution). No worker identity or grant
  // is invented; only already committed post tombstones authorize this work.
  const cleanup = <T>(
    current: Checkpoint,
    name: string,
    action: (client: AccessClient) => Promise<{ value: T; mediaIds: string[] }>,
  ) =>
    runCommand(
      deps.pool,
      {
        maintenance: true,
        principal: { kind: 'account', id: source.accountId },
        partition,
        clock: deps.currentTime,
        receipt: {
          kind: 'content.author-erasure.cleanup',
          key: prefix + name,
          digest: createHash('sha256')
            .update(prefix + name)
            .digest(),
        },
      },
      async (tx) => {
        await journal.guard(tx, current);
        const { value, mediaIds } = await action(tx);
        return {
          value,
          events: [
            {
              type: 'com.rezics.content.moderation.erasure.v1',
              data: { threadId: source.threadId, postIds: [], mediaIds },
            },
          ],
        };
      },
    ).then((outcome) => outcome.value);

  const logicalTurn = async (current: Checkpoint) => {
    const { cursor } = current;
    const after = cursor.committed;
    const input = { ...pageInput, after_at: after.at, after_id: after.id };
    const posts = await read((client) => pageAuthorErasurePosts(client, input));
    if (!posts.length) throw new Error('Frozen erasure endpoint unavailable');
    const name = `erase:${after.at}:${after.id}`;
    let denied = false;
    try {
      const outcome = await erasePostLogicalPageAsInitiator(
        commandDependencies,
        initiator,
        { postIds: posts.map((post) => post.post_id), threadId: source.threadId, reason: 'Author erasure' },
        { deadline: Date.now() + 10_000, idempotencyKey: prefix + name, requestId: operationId },
        (tx, revisions) =>
          journal.commitPage(tx, current, decideErasurePage(cursor, posts, revisions, pageInput.upper_id)),
      );
      if (!outcome.replayed) return;
    } catch (error) {
      if (!(error instanceof GrantDeniedError || error instanceof DurableInitiatorUnavailableError)) throw error;
      denied = true;
    }
    // A concurrently committed page wins the version race. A receipt replay
    // skips the command body, so reconcile even when Access still permits it.
    await journal.reconcile(current, async (tx) => {
      const rows = await pageAuthorErasurePosts(tx, input);
      if (rows.length !== posts.length || rows.some((row, i) => row.post_id !== posts[i]!.post_id))
        throw new Error('Frozen erasure page changed');
      const committed = rows.every((row) => row.committed);
      if (!committed && (!denied || rows.some((row) => row.committed))) throw new Error('Incomplete erasure decision');
      return decideErasurePage(cursor, posts, committed ? Number(rows[0]!.erased_revisions) : null, pageInput.upper_id);
    });
  };

  // Checkpoint the first decision separately so the initial page has an
  // independent recovery boundary. Every further decision uses the same driver.
  await step(`erase:-infinity:${operationId}`, () =>
    retryTurn(deps.retry, async () => {
      const current = await journal.load();
      if (current.cursor.phase === 'logical' && current.cursor.progress.steps === 0) await logicalTurn(current);
      return null;
    }),
  );
  const decision = await step('logical', async () => {
    for (;;) {
      const final = await retryTurn(deps.retry, async () => {
        const current = await journal.load();
        const { phase, progress, denied } = current.cursor;
        if (phase !== 'logical') return { progress, denied };
        await logicalTurn(current);
        return null;
      });
      if (final) return final;
    }
  });
  await deps.checkpoint.write(operationId, decision.progress);

  await step('cleanup', async () => {
    let page: { after: Boundary; posts: Awaited<ReturnType<typeof pageAuthorErasurePosts>> } | undefined;
    for (;;) {
      const done = await retryTurn(deps.retry, async (attempt) => {
        const current = await journal.load();
        const { cursor } = current;
        if (cursor.phase === 'complete') return true;
        if (cursor.phase !== 'cleanup') throw new Error('Logical decisions are incomplete');
        const mediaId = cursor.purge[0];
        if (mediaId) {
          if (!deps.erasureJob) throw new Error('Content erasure job is not composed');
          // No transaction spans storage. A lost response can repeat only this
          // prefix. An obsolete owner can never acknowledge a replacement.
          const result = await deps.erasureJob.purgeObject(mediaId);
          await journal.save(current, acknowledgePurge(cursor, result));
          return false;
        }
        if (!page || page.after.at !== cursor.page.at || page.after.id !== cursor.page.id) {
          const posts = await read((client) =>
            pageAuthorErasurePosts(client, {
              ...pageInput,
              upper_at: cursor.committed.at,
              upper_id: cursor.committed.id,
              after_at: cursor.page.at,
              after_id: cursor.page.id,
            }),
          );
          if (!posts.length || posts.some((post) => !post.committed))
            throw new Error('Committed erasure page unavailable');
          page = { after: cursor.page, posts };
        }
        const next = await cleanupTurn(
          cursor,
          page.posts,
          {
            revisions: (postId, after) =>
              cleanup(
                current,
                `revisions:${postId}:${after?.at ?? '-infinity'}:${after?.id ?? postId}`,
                async (client) => ({
                  value: await nullErasedRevisionPage(client, {
                    route,
                    post_id: postId,
                    after_at: after?.at ?? '-infinity',
                    after_id: after?.id ?? postId,
                  }),
                  mediaIds: [],
                }),
              ),
            media: (postId, revisionId) =>
              cleanup(current, `media:${postId}:${revisionId}`, async (client) => {
                const value = await eraseRevisionMedia(client, { route, post_id: postId, revision_id: revisionId });
                return { value, mediaIds: value.map((item) => item.media_id) };
              }),
            savePrefix: (next) => journal.save(current, next),
          },
          attempt > 1,
        );
        await journal.save(current, next);
        return false;
      });
      if (done) return null;
    }
  });
  if (decision.denied) throw new ErasurePermissionDenied();
  const { processedPosts, erasedRevisions } = decision.progress;
  return { processedPosts, erasedRevisions };
}
