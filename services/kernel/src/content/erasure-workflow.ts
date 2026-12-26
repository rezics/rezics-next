import { nativeReceiptKeyCandidates } from '../command/receipt-key.ts';
import { createHash } from 'node:crypto';
import { DBOS } from '@dbos-inc/dbos-sdk';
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
  read(operationId: string): Promise<OperationProgress | null>;
  write(operationId: string, progress: OperationProgress): Promise<void>;
}

export type AuthorErasureWorkflowDependencies = Readonly<{
  pool: Pool;
  access: Access;
  readConsent: CurrentConsentReader;
  currentTime: () => Date;
  durableStep: NativeDurableStep;
  checkpoint: ErasureCheckpointAdapter;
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

function add(value: number, increment = 1): number {
  const next = value + increment;
  if (!Number.isSafeInteger(next) || next < 0) throw new RangeError('Operation counter overflow');
  return next;
}

// One checkpoint covers a bounded sequence of independently committed mechanical
// commands. The cursor is private to the workflow. It never supplies permission.
const CLEANUP_COMMANDS = 32;
type CleanupCursor = Readonly<{
  post: number;
  after: { at: string; id: string } | null;
  pending: readonly string[];
}>;
type CleanupBlock = Readonly<{
  next: CleanupCursor;
  purge: { postId: string; revisionId: string; mediaIds: string[] } | null;
}>;

function cleanupName(postId: string, cursor: CleanupCursor) {
  const revision = cursor.pending[0];
  if (revision !== undefined) return `media:${postId}:${revision}`;
  return `revisions:${postId}:${cursor.after?.at ?? '-infinity'}:${cursor.after?.id ?? postId}`;
}

async function requireCleanupExecution() {
  // Inside a registered step this is an exact SDK read, with no new checkpoint.
  // Preserve the cancellation check between successive native commands.
  const id = DBOS.workflowID;
  const active = DBOS.stepStatus;
  if (!id || !active) throw new Error('Author cleanup requires a live native step');
  active.cancelSignal.throwIfAborted();
  active.timeoutSignal?.throwIfAborted();
  const status = await DBOS.getWorkflowStatus(id);
  if (status?.workflowID !== id || status.status !== 'PENDING')
    throw new Error('Author cleanup execution is no longer active');
  active.cancelSignal.throwIfAborted();
  active.timeoutSignal?.throwIfAborted();
}

/** Native DBOS orchestration only. Each checkpoint covers one logical page action,
 * a bounded block of receipt-backed commands, or one prefix purge.
 * DBOS restores the cursor and counters. Source command receipts cover a
 * crash after native commit and before the SDK checkpoint.
 * Registration owns the sole worker launch and runs this on governance.
 */
export async function runAuthorErasure(
  deps: AuthorErasureWorkflowDependencies,
  operationId: string,
): Promise<AuthorErasureWorkflowResult> {
  const route = routeOf(operationId);
  if (route === null) throw new ErasurePermissionDenied();
  const partition = partitionOf(route);
  const prefix = `wf:${operationId}:`;
  let progress: OperationProgress = { processedPosts: 0, erasedRevisions: 0, steps: 0 };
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
    read(async (client) => {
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
    }),
  );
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
  const cleanup = <T>(name: string, action: (client: AccessClient) => Promise<{ value: T; mediaIds: string[] }>) =>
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

  let denied = false;
  let committedPages = 0;
  const start = { at: '-infinity', id: operationId };
  let after = start;
  if (!source.empty && source.upperAt && source.upperId) {
    for (;;) {
      const posts = await step(`posts:${after.at}:${after.id}`, () =>
        read((client) => pageAuthorErasurePosts(client, { ...pageInput, after_at: after.at, after_id: after.id })),
      );
      if (!posts.length) break;
      // Native completed steps are prior decisions. An executing retry restores
      // the initiator and checks every point at its own T before receipt lookup.
      const name = `erase:${after.at}:${after.id}`;
      const logical = await step(name, async () => {
        try {
          const outcome = await erasePostLogicalPageAsInitiator(
            commandDependencies,
            initiator,
            { postIds: posts.map((post) => post.post_id), threadId: source.threadId, reason: 'Author erasure' },
            { deadline: Date.now() + 10_000, idempotencyKey: prefix + name, requestId: operationId },
          );
          return { committed: true, erasedRevisions: outcome.value.erasedRevisions };
        } catch (error) {
          if (!(error instanceof GrantDeniedError || error instanceof DurableInitiatorUnavailableError)) throw error;
          // Exact page identity + own receipt + every tombstone fence a commit
          // before DBOS checkpointing. This completes the old decision without
          // admitting any new erasure under a now-revoked identity.
          const rows = await read((client) =>
            pageAuthorErasurePosts(client, { ...pageInput, after_at: after.at, after_id: after.id }),
          );
          const committed =
            rows.length === posts.length &&
            rows.every((row, index) => row.post_id === posts[index]!.post_id && row.committed);
          return { committed, erasedRevisions: committed ? Number(rows[0]!.erased_revisions) : 0 };
        }
      });
      progress = { ...progress, steps: add(progress.steps) };
      if (logical.committed) {
        committedPages++;
        progress = {
          ...progress,
          processedPosts: add(progress.processedPosts, posts.length),
          erasedRevisions: add(progress.erasedRevisions, logical.erasedRevisions),
        };
      } else denied = true;
      await deps.checkpoint.write(operationId, progress);
      if (denied || posts.length < 100) break;
      const last = posts.at(-1)!;
      after = { at: last.at, id: last.post_id };
    }
  }

  // A resumed workflow with old checkpoints must still consume each recorded
  // revision/media result at its original function ID. New steps journal only
  // the continuation. The underlying command names and receipts never change.
  const grouped = committedPages > 0 && (await DBOS.patch('content.authorErase.cleanupCommands'));
  const inline: NativeDurableStep = (_name, action) => action();
  const checkpoint = grouped ? step : inline;
  const command = grouped ? inline : step;

  const cleanupBlock = async (
    postIds: readonly string[],
    start: CleanupCursor,
    attempt: { limit: number },
  ): Promise<CleanupBlock> => {
    let next: CleanupCursor = start;
    const limit = attempt.limit;
    for (let used = 0; used < limit && next.post < postIds.length; used++) {
      // A transient failure retries only the attempted prefix. Publish its
      // cursor first so later commands get a fresh SDK retry allowance.
      // A restarted executor can always reconstruct the block from receipts.
      attempt.limit = used + 1;
      if (grouped && used > 0) await requireCleanupExecution();
      const current: CleanupCursor = next;
      const postId = postIds[current.post]!;
      const name = cleanupName(postId, current);
      const revisionId = current.pending[0];
      const following = { post: current.post + 1, after: null, pending: [] };
      if (revisionId === undefined) {
        const revisions = await command(name, () =>
          cleanup(name, async (client) => ({
            value: await nullErasedRevisionPage(client, {
              route,
              post_id: postId,
              after_at: current.after?.at ?? '-infinity',
              after_id: current.after?.id ?? postId,
            }),
            mediaIds: [],
          })),
        );
        const last = revisions.at(-1);
        next = last
          ? {
              post: current.post,
              after: revisions.length === 100 ? { at: last.at, id: last.revision_id } : null,
              pending: revisions.map((revision) => revision.revision_id),
            }
          : following;
        continue;
      }

      const media = await command(name, () =>
        cleanup(name, async (client) => {
          const value = await eraseRevisionMedia(client, { route, post_id: postId, revision_id: revisionId });
          return { value, mediaIds: value.map((row) => row.media_id) };
        }),
      );
      const pending = current.pending.slice(1);
      next = pending.length || current.after ? { ...current, pending } : following;
      // Persist the exact purge identities before any storage I/O. A purge
      // failure replays that one prefix, never the preceding block.
      if (media.length) return { next, purge: { postId, revisionId, mediaIds: media.map((item) => item.media_id) } };
    }
    return { next, purge: null };
  };

  // Re-seek the committed prefix in bounded pages. All logical decisions finish
  // before the first body is nulled. Cleanup does not affect logical counters.
  after = start;
  for (let index = 0; index < committedPages; index++) {
    const posts = await step(`cleanup-posts:${after.at}:${after.id}`, () =>
      read((client) => pageAuthorErasurePosts(client, { ...pageInput, after_at: after.at, after_id: after.id })),
    );
    const postIds = posts.map((post) => post.post_id);
    let cursor: CleanupCursor = { post: 0, after: null, pending: [] };
    while (cursor.post < postIds.length) {
      const seed: CleanupCursor = cursor;
      const attempt = { limit: CLEANUP_COMMANDS };
      const { next, purge } = await checkpoint(cleanupName(postIds[seed.post]!, seed), () =>
        cleanupBlock(postIds, seed, attempt),
      );
      if (purge) {
        for (const mediaId of purge.mediaIds)
          await step(`purge:${purge.postId}:${purge.revisionId}:${mediaId}`, async () => {
            if (!deps.erasureJob) throw new Error('Content erasure job is not composed');
            const result = await deps.erasureJob.purgeObject(mediaId);
            if (result.outcome === 'fenced') throw new Error('Committed media purge is fenced');
            return result;
          });
      }
      cursor = next;
    }
    const last = posts.at(-1);
    if (!last) throw new Error('Committed erasure page is missing');
    after = { at: last.at, id: last.post_id };
  }
  await deps.checkpoint.write(operationId, progress);
  if (denied) throw new ErasurePermissionDenied();
  return { processedPosts: progress.processedPosts, erasedRevisions: progress.erasedRevisions };
}
