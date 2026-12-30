import { GrantDeniedError } from '../access/contract/index.ts';
import type { TrashAdapter, TrashContext, TrashItem } from '../command/trash.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionReadClient } from '../database/pool.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { query } from './benchmark-shared/model.ts';
import { restoreBenchmark } from './benchmarks/restore.ts';
import { ContentForbiddenError, RevisionPreconditionError } from './command-errors.ts';
import { changeKnowledgeLifecycle, readKnowledgeLifecycle } from './knowledge-lifecycle.ts';
import { KnowledgeNotFoundError } from './knowledge-model.ts';
import { changeMemo } from './memos/commands.ts';
import { ContentNotFoundError } from './reads.ts';
import { requireHostedMedia } from './video/authority.ts';
import { restoreSubmission } from './video/restore.ts';
import conversation from './conversation-restore.sql';
import lookup from './other-trash-preview.sql';
import table from './tables/restore.sql';

type Row = { title: string; detail: string | null; exposed: boolean };
const preview: TrashAdapter['preview'] = async (tx, item, ctx) => {
  const { route, ownerId: owner_id, kind, id, parentId: parent, deletionId: episode } = item;
  if (ctx.actor.accountId !== owner_id) return null;
  if (route !== routeOf(owner_id)) await partitionReadClient(tx, partitionOf(route));
  const row = (await query<Row>(tx)(lookup, { route, owner_id, kind, id, parent, episode })).rows[0];
  return row ? { title: row.title, ...(row.detail ? { text: row.detail } : {}), public: row.exposed } : null;
};

const prepareHostedPreview: NonNullable<TrashAdapter['preparePreview']> = async (item, ctx) => {
  await requireHostedMedia(
    ctx,
    ctx.actor,
    item.kind === 'music_submission' ? 'music:upload' : 'video:upload',
    ctx.deadline,
  );
  return async (tx) => {
    if (ctx.actor.accountId !== item.ownerId) throw new ProblemError('not_found');
    await partitionReadClient(tx, partitionOf(item.route));
  };
};

async function restoreNative(item: TrashItem, ctx: TrashContext) {
  const { ownerId: owner, id, parentId, deletionId } = item;
  try {
    switch (item.kind) {
      case 'knowledge_document': {
        if (!parentId) throw new KnowledgeNotFoundError();
        const { value } = await readKnowledgeLifecycle(ctx, owner, parentId, id, ctx);
        return await changeKnowledgeLifecycle(
          ctx,
          ctx.actor,
          id,
          'restore',
          {
            expectedStructureRevisionId: value.structureRevisionId,
            expectedGeneration: value.generation,
          },
          ctx,
          deletionId,
        );
      }
      case 'knowledge_memo':
        return await changeMemo(
          ctx,
          ctx.actor,
          owner,
          { kind: 'restore', memoId: id, expectedVersionId: deletionId },
          ctx,
        );
      case 'music_submission':
      case 'video_submission':
        return await restoreSubmission(item, ctx);
      default:
        return await restoreBenchmark(item, ctx);
    }
  } catch (error) {
    if (error instanceof KnowledgeNotFoundError || error instanceof ContentNotFoundError)
      throw new ProblemError('not_found');
    if (error instanceof RevisionPreconditionError) throw new ProblemError('conflict');
    if (error instanceof ContentForbiddenError || error instanceof GrantDeniedError)
      throw new ProblemError('forbidden');
    throw error;
  }
}

export const otherContentTrash: readonly TrashAdapter[] = [
  {
    kinds: ['music_submission', 'video_submission'],
    preparePreview: prepareHostedPreview,
    preview,
    restoreNative,
  },
  {
    kinds: ['knowledge_document', 'knowledge_memo', 'benchmark_entry', 'benchmark_report', 'benchmark_version'],
    preview,
    restoreNative,
  },
  {
    kinds: ['conversation', 'knowledge_table'],
    preview,
    async restore(tx, { ownerId: owner, id, kind, route }) {
      const statement = kind === 'conversation' ? conversation : table;
      if ((await query(tx)(statement, { owner, id, route, version: newId(route) })).rowCount !== 1)
        throw new ProblemError('conflict');
    },
  },
];
