import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readContentAnchors } from './partition-anchors.ts';
import { watchReadOptions } from './watch-authority.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { ReadDecisions } from '../request/access.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { createConversationActivityBatch, type ConversationActivitySelection } from './conversation-activity.ts';
import type { AnchoredPosition, BoardRecord, ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  contentSourceWitness,
  discloseBoardPageThreads,
  prepareBoardPageDecisions,
  readThreadPositionTargets,
  type ContentReadDependencies,
  type ThreadView,
} from './reads.ts';

export type PublicReplyObservation = Readonly<{
  threadId: string;
  status: 'none' | 'present' | 'unavailable';
}>;

function eligible(thread: ThreadView, board: BoardRecord) {
  return (
    board.visibility === 'published' &&
    board.availability === 'available' &&
    !thread.interactivePilot &&
    thread.boardId === board.id &&
    thread.placeId === (board.realmId ?? GLOBAL_CONTEXT) &&
    thread.kind === 'discussion' &&
    thread.visibility === 'published' &&
    thread.availability === 'available' &&
    thread.firstPost.availability === 'available' &&
    thread.firstPost.visibility === 'published'
  );
}

function statusFor(
  board: BoardRecord,
  thread: ThreadView,
  activity: ConversationActivitySelection | undefined,
  epoch: number,
): PublicReplyObservation['status'] {
  if (
    activity?.status !== 'current' ||
    activity.cohort !== 'public' ||
    activity.threadId !== thread.id ||
    activity.witness.threadId !== thread.id ||
    activity.witness.source.epoch !== epoch ||
    activity.witness.boardId !== board.id ||
    activity.witness.realmId !== board.realmId ||
    activity.witness.threadSecurityRevision !== thread.securityRevision ||
    activity.witness.boardSecurityRevision !== board.securityRevision
  )
    return 'unavailable';
  const { kind, value } = activity.replyCount;
  if (!Number.isSafeInteger(value) || value < 0 || (kind !== 'exact' && kind !== 'lower-bound')) return 'unavailable';
  if (value > 0) return 'present';
  return kind === 'exact' ? 'none' : 'unavailable';
}

/** Coverage may lag a reply restriction or a change to its parent. Check real public reply
 * identities in a bounded window. A miss must never turn a positive count into zero. */
async function publicReplyWitnesses(
  dependencies: ContentReadDependencies,
  selected: readonly ConversationActivitySelection[],
  deadline: number,
  anchors: AnchoredPosition[],
) {
  const keys = selected.flatMap((item) => {
    if (item.status !== 'current') return [];
    const route = routeOf(item.threadId);
    if (route === null) throw new ProblemError('dependency_unavailable');
    return [{ route, thread_id: item.threadId }];
  });
  if (!keys.length) return new Set<string>();
  const positions = await withBoundedReadOnlyTransaction(
    dependencies.pool,
    deadline,
    async (client) => {
      const partitions = await readContentAnchors(client, [...new Set(keys.map((key) => partitionOf(key.route)))]);
      for (const partition of partitions.values())
        anchors.push({ partition, epoch: partition.epoch, position: partition.position });
      const result = await client.query<{ threadId: string; postId: string }>(
        `SELECT t.thread_id AS "threadId", p.post_id AS "postId"
           FROM jsonb_to_recordset($1::jsonb) AS k(route int, thread_id uuid)
           JOIN content.thread t USING (route, thread_id)
           CROSS JOIN LATERAL (
             SELECT reply.post_id FROM content.post reply
              WHERE reply.route=k.route AND reply.thread_id=k.thread_id AND reply.post_id<>t.first_post_id
                AND reply.visibility='published' AND reply.availability='available' AND NOT reply.author_erased
              ORDER BY reply.created_at DESC, reply.post_id DESC LIMIT 2
           ) p`,
        [JSON.stringify(keys)],
      );
      return result.rows;
    },
    watchReadOptions,
  );
  if (!positions.length) return new Set<string>();
  const disclosed = await readThreadPositionTargets(dependencies, positions, {
    actor: { kind: 'anonymous' },
    deadline,
  });
  for (const result of disclosed) anchors.push(result.anchor);
  return new Set(disclosed.flatMap(({ item }) => (item.position.state === 'saved' ? [item.threadId] : [])));
}

/** One selection over the returned window. Candidate keys and the lookahead have no reply observation. */
export async function selectBoardPublicReplies(
  dependencies: ContentReadDependencies,
  board: BoardRecord,
  threads: readonly ThreadView[],
  context: ReadContext,
  anchors: AnchoredPosition[],
): Promise<{ confirm(): Promise<{ observations: PublicReplyObservation[]; decisions: ReadDecisions }> }> {
  const ids = threads.map((thread) => thread.id);
  if (ids.length > 25 || new Set(ids).size !== ids.length) throw new ProblemError('dependency_unavailable');
  const selectedIds = threads.filter((thread) => eligible(thread, board)).map((thread) => thread.id);
  const activity = createConversationActivityBatch(dependencies.pool);
  const selected = await activity.select(selectedIds, context.deadline);
  for (const item of selected) if (item.status === 'current') anchors.push(item.witness.source);

  async function disclose(reader: ReadContext, keys: readonly string[]) {
    const decisions = await prepareBoardPageDecisions(dependencies, reader);
    const page = await discloseBoardPageThreads(dependencies, board.id, board, keys, new Map(), reader, decisions);
    anchors.push(page.boardAnchor, ...page.items.map((row) => row.anchor));
    return { ...page, decisions };
  }

  return {
    async confirm() {
      const replies = await publicReplyWitnesses(dependencies, selected, context.deadline, anchors);
      const confirmed = await activity.confirm(selected, context.deadline);
      const observations: PublicReplyObservation[] = [];
      const byThread = new Map(confirmed.map((item) => [item.threadId, item]));
      for (const item of confirmed) if (item.status === 'current') anchors.push(item.witness.source);

      // A member's access to a protected Realm cannot establish anonymous disclosure.
      const anonymous =
        context.actor.kind !== 'anonymous' && selectedIds.length
          ? await disclose({ actor: { kind: 'anonymous' }, deadline: context.deadline }, selectedIds)
          : undefined;
      const current = await disclose(context, ids);
      if (!current.parentAllowed) throw new ContentNotFoundError();
      const epochs = new Map<number, number>();
      for (const { partition, epoch } of anchors) {
        const before = epochs.get(partition.partitionNo);
        if (before !== undefined && before !== epoch) throw new ProblemError('dependency_unavailable');
        epochs.set(partition.partitionNo, epoch);
      }
      const publicPage = anonymous ?? current;
      const visible = new Map(
        publicPage.items.flatMap(({ value, anchor }) =>
          publicPage.parentAllowed && value && eligible(value, board) ? [[value.id, { value, anchor }] as const] : [],
        ),
      );
      for (const [index, thread] of threads.entries()) {
        const row = current.items[index];
        const witness = contentSourceWitness(thread);
        if (
          !row?.value ||
          row.value.id !== thread.id ||
          !witness ||
          contentSourceWitness(row.value) !== witness ||
          row.value.availability !== thread.availability ||
          row.value.firstPost.availability !== thread.firstPost.availability
        )
          throw new ProblemError('dependency_unavailable');
        const disclosed = visible.get(thread.id);
        const status =
          disclosed && disclosed.anchor.epoch === row.anchor.epoch && contentSourceWitness(disclosed.value) === witness
            ? statusFor(board, thread, byThread.get(thread.id), row.anchor.epoch)
            : 'unavailable';
        observations.push({
          threadId: thread.id,
          status: (status === 'present') === replies.has(thread.id) ? status : 'unavailable',
        });
      }
      return { observations, decisions: current.decisions };
    },
  };
}
