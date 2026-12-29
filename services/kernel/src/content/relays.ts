import { createReportAssignmentEffect } from './report-assignment-effect.ts';
import { jsonParameter } from '../database/json.ts';
import type { Pool, PoolClient } from 'pg';
import { Value } from 'typebox/value';
import { withConnection } from '../database/pool.ts';
import type { Effect, NativeEffect } from '../events/effects.ts';
import type { CloudEvent, Envelope } from '../events/log.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { enqueueWorkIntent, WORK_APPLICATION, type WorkClient } from '../work/client.ts';
import { createBoardEffect } from './board-projection.ts';
import { bindAuthorErasureWorkflow } from './erasure-workflow-identity.ts';
import { CONTENT_EVENTS } from './events.ts';
import {
  CANONICAL_GENERATION_COMMITTED,
  CANONICAL_GENERATION_REBUILD_CONTINUED,
  SEMANTIC_EVENTS,
  SUBJECT_MERGED,
} from '../semantic/events.ts';
import {
  deliverCanonicalGenerationEvent,
  type CanonicalGenerationReceiver,
} from '../semantic/canonical-generation-receiver.ts';
import type { RealmSubjectIdentityMapping } from './contract/index.ts';
import { createModerationDecisionEffect } from './moderation-decisions.ts';
import { createReportOutcomeEffect } from './report-outcomes.ts';
import { createReportEffect } from './report-effect.ts';
import { createMentionNoticeEffect } from './mention-notices.ts';
import { createReplyNoticeEffect } from './reply-notices.ts';
import { createThreadWatchNoticeEffect } from './watch-notices.ts';
import { createDiscussionNoticeEffect } from './discussion-notices.ts';
import { createBoardWatchNoticeEffect } from './board-watch-notices.ts';
import readOutboxEvent from './read-outbox-event-index.sql';
import {
  createRealmSubjectLifecycle,
  REALM_SUBJECT_IDENTITY_WORKFLOW,
  realmSubjectIdentityWorkflowId,
} from './realm-subject-lifecycle.ts';
import {
  CONTENT_QUEUES,
  CONTENT_WORKFLOWS,
  MEDIA_WORK_EVENTS,
  contentWorkQueueOptions,
  contentWorkSource,
  contentWorkWorkflowId,
  subjectReactionMergeWorkflowId,
  type ImportFromUrlWorkInput,
} from './work-contract.ts';
import { admitWorkEventEnvelope } from './core/index.ts';

const authorRequested = 'com.rezics.content.author-erasure.requested.v1';
const importRequested = 'com.rezics.content.media.import-requested.v1';
type EnqueueKind = 'image' | 'purge' | 'authorErase';
type Source = { partition: number; epoch: number; position: bigint };

function sourceIdentity(event: CloudEvent, objectId: string): Source {
  const admitted = admitWorkEventEnvelope({
    source: event.source,
    id: event.id,
    sequence: event.sequence,
    specversion: event.specversion,
    datacontenttype: event.datacontenttype,
  });
  const route = routeOf(objectId);
  if (!admitted || route === null || admitted.partition !== partitionOf(route))
    throw new TypeError('Invalid native content work source identity');
  return { partition: admitted.partition, epoch: admitted.epoch, position: admitted.position };
}

/** CloudEvent.sequence is a position, not an event index. Recover the real index
 * by identity within that one bounded native envelope (the outbox PK prefix).
 * The shared effects relay alone validates envelopes and owns checkpoints. */
async function eventIndex(client: Pick<PoolClient, 'query'>, source: Source, event: CloudEvent): Promise<number> {
  const rows = await readOutboxEvent.run(client, {
    partition_no: source.partition,
    position: source.position,
    epoch: source.epoch,
    id: event.id,
    type: event.type,
    subject: event.subject ?? null,
    data: jsonParameter(event.data),
  });
  const row = rows[0];
  if (
    rows.length !== 1 ||
    !row ||
    !Number.isInteger(row.event_seq) ||
    row.event_seq < 0 ||
    row.event_seq >= row.event_count ||
    row.event_count > 1000
  )
    throw new TypeError('Content work event has no unique native source index');
  return row.event_seq;
}

async function bindErasure(pool: Pool, source: Source, event: CloudEvent, operationId: string) {
  return withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      const anchor = await readPartition(client, source.partition);
      if (
        !anchor ||
        anchor.writeState === 'moved' ||
        source.epoch > anchor.epoch ||
        (source.epoch === anchor.epoch && source.position > anchor.position)
      )
        throw new Error('Author-erasure source partition is unavailable');
      const index = await eventIndex(client, source, event);
      // Only the actual indexed requested event is needed by the binder. No event
      // ordering is inferred, and no unrelated authored payload is loaded.
      const events: CloudEvent[] = [];
      events[index] = event;
      const envelope: Envelope = { ...source, events };
      const workflowID = await bindAuthorErasureWorkflow(client, operationId, envelope, index);
      await client.query('COMMIT');
      return { index, workflowID };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

function workEventObjectId(event: CloudEvent, types: string[], key: 'mediaId' | 'operationId'): string {
  if (!types.includes(event.type) || !Object.hasOwn(CONTENT_EVENTS(), event.type))
    throw new TypeError('Unsupported content work event');
  const schema = CONTENT_EVENTS()[event.type as keyof ReturnType<typeof CONTENT_EVENTS>];
  if (!Value.Check(schema, event.data)) throw new TypeError('Invalid content work event data');
  return (event.data as Record<typeof key, string>)[key];
}

function enqueueEffect(pool: Pool, client: WorkClient, name: string, types: string[], kind: EnqueueKind): Effect {
  return {
    name,
    types,
    ...(kind === 'image' ? { queue: CONTENT_QUEUES.image } : {}),
    async run(event) {
      const objectId = workEventObjectId(event, types, kind === 'authorErase' ? 'operationId' : 'mediaId');
      const source = sourceIdentity(event, objectId);
      // Release the source connection/transaction before native durable enqueue.
      // Binding may commit before enqueue fails; replay binds the same identity.
      const { index, workflowID } =
        kind === 'authorErase'
          ? await bindErasure(pool, source, event, objectId)
          : await withConnection(pool, async (connection) => {
              const index = await eventIndex(connection, source, event);
              return {
                index,
                workflowID: contentWorkWorkflowId(source, index, kind, kind === 'image' ? undefined : objectId),
              };
            });
      if (workflowID === null) return;
      await client.enqueue(
        {
          applicationName: WORK_APPLICATION,
          workflowName: CONTENT_WORKFLOWS[kind],
          queueName: CONTENT_QUEUES[kind],
          workflowID,
          workflowIDReusePolicy: 'return-existing',
          ...(kind === 'image' ? contentWorkQueueOptions(source) : {}),
        },
        {
          ...(kind === 'authorErase' ? { operationId: objectId } : { mediaId: objectId }),
          source: contentWorkSource(source, index),
        },
      );
    },
  };
}

export function createUrlImportEffect(pool: Pool, client: WorkClient): NativeEffect & Pick<Effect, 'run'> {
  const types = [importRequested];
  const queue = CONTENT_QUEUES.importFromUrl;
  const workflowName = CONTENT_WORKFLOWS.importFromUrl;

  async function resolve(connection: PoolClient, event: CloudEvent) {
    const mediaId = workEventObjectId(event, types, 'mediaId');
    const source = sourceIdentity(event, mediaId);
    const index = await eventIndex(connection, source, event);
    const input: ImportFromUrlWorkInput = { mediaId, source: contentWorkSource(source, index) };
    return {
      workflowId: contentWorkWorkflowId(source, index, 'importFromUrl', mediaId),
      input,
      ...contentWorkQueueOptions(source),
    };
  }

  return {
    name: 'content_url_import',
    types,
    delivery: 'native',
    async admit(tx, event) {
      const { workflowId, input, queuePartitionKey } = await resolve(tx, event);
      await enqueueWorkIntent(client, tx, {
        queue,
        workflowName,
        workflowId,
        queuePartitionKey,
        input: { accounts: [] },
        arguments: [input],
      });
    },
    // Previously queued effect.run deliveries still resolve the same import workflow.
    async run(event) {
      const { workflowId, input, queuePartitionKey } = await withConnection(pool, (tx) => resolve(tx, event));
      await client.enqueue(
        {
          applicationName: WORK_APPLICATION,
          workflowName,
          queueName: queue,
          workflowID: workflowId,
          workflowIDReusePolicy: 'return-existing',
          queuePartitionKey,
        },
        input,
      );
    },
  };
}

function enqueueSubjectReactionMergeEffect(pool: Pool, client: WorkClient): Effect {
  return {
    name: 'content_subject_reaction_merge',
    types: [SUBJECT_MERGED],
    async run(event) {
      if (event.type !== SUBJECT_MERGED || !Value.Check(SEMANTIC_EVENTS[SUBJECT_MERGED], event.data))
        throw new TypeError('Invalid subject merge work event');
      const data = event.data as { id: string; survivor: string };
      if (event.subject !== data.id) throw new TypeError('Subject merge event identity does not match its subject');
      const source = sourceIdentity(event, data.id);
      const { index, workflowID } = await withConnection(pool, async (connection) => {
        const index = await eventIndex(connection, source, event);
        return {
          index,
          workflowID: subjectReactionMergeWorkflowId({ ...source, position: source.position }, index, data.id),
        };
      });
      await client.enqueue(
        {
          applicationName: WORK_APPLICATION,
          workflowName: CONTENT_WORKFLOWS.subjectReactionMerge,
          queueName: CONTENT_QUEUES.subjectReactionMerge,
          workflowID,
          workflowIDReusePolicy: 'return-existing',
          queuePartitionKey: String(source.partition),
        },
        { id: data.id, survivor: data.survivor, source: contentWorkSource(source, index) },
      );
    },
  };
}

function createCanonicalWorkEffect(pool: Pool, receive: CanonicalGenerationReceiver): Effect {
  return {
    name: 'content_canonical_work',
    types: [CANONICAL_GENERATION_COMMITTED, CANONICAL_GENERATION_REBUILD_CONTINUED],
    run: (event) => deliverCanonicalGenerationEvent(pool, event, receive),
  };
}

/** Add once through WorkContext.addEffects before the sole worker is launched.
 * This static list owns no runner, workflow registration or checkpoint. */
export function contentEffects(
  pool: Pool,
  client: WorkClient,
  readIdentityMappings: (pool: Pool, originals: readonly string[]) => Promise<readonly RealmSubjectIdentityMapping[]>,
  receiveCanonicalGeneration?: CanonicalGenerationReceiver,
): Effect[] {
  const realmSubject = createRealmSubjectLifecycle({
    pool,
    readIdentityMappings,
    enqueueIdentity: async (work) => {
      await client.enqueue(
        {
          applicationName: WORK_APPLICATION,
          workflowName: REALM_SUBJECT_IDENTITY_WORKFLOW,
          queueName: 'maintenance',
          workflowID: realmSubjectIdentityWorkflowId(work),
          workflowIDReusePolicy: 'return-existing',
        },
        work,
      );
    },
  });
  return [
    createBoardEffect(pool),
    createReportEffect(pool),
    createReportAssignmentEffect(pool),
    createReportOutcomeEffect(pool),
    createModerationDecisionEffect(pool),
    enqueueEffect(pool, client, 'content_media_image', [MEDIA_WORK_EVENTS.image], 'image'),
    enqueueEffect(pool, client, 'content_media_purge', [...MEDIA_WORK_EVENTS.purge], 'purge'),
    enqueueEffect(pool, client, 'content_author_erasure', [authorRequested], 'authorErase'),
    enqueueSubjectReactionMergeEffect(pool, client),
    realmSubject.effect,
    ...(receiveCanonicalGeneration ? [createCanonicalWorkEffect(pool, receiveCanonicalGeneration)] : []),
  ];
}

/** Default registration supplies the same fully mounted worker Access as Content work. */
export function contentNoticeEffects(pool: Pool, access: Access, routeKey: Uint8Array): Effect[] {
  return [
    createMentionNoticeEffect(pool, access),
    createReplyNoticeEffect(pool, access),
    createThreadWatchNoticeEffect(pool, access),
    createBoardWatchNoticeEffect(pool, access, routeKey),
    createDiscussionNoticeEffect(pool, access, routeKey),
  ];
}
