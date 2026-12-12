import { ProblemError } from '../http/problem-error.ts';
import type { ReadDecisions } from '../request/access.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { createConversationActivityBatch, type ConversationActivitySelection } from './conversation-activity.ts';
import type { AnchoredPosition, BoardView, ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  contentSourceWitness,
  discloseBoardPageThreads,
  prepareBoardPageDecisions,
  type ContentReadDependencies,
  type ThreadView,
} from './reads.ts';

export type PublicReplyObservation = Readonly<{
  threadId: string;
  status: 'none' | 'present' | 'unavailable';
}>;

function eligible(thread: ThreadView, board: BoardView) {
  return (
    board.visibility === 'published' &&
    board.availability === 'available' &&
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
  board: BoardView,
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

/** One selection over the returned window. Candidate keys and the lookahead have no reply observation. */
export async function selectBoardPublicReplies(
  dependencies: ContentReadDependencies,
  board: BoardView,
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
        observations.push({
          threadId: thread.id,
          status:
            disclosed && disclosed.anchor.epoch === row.anchor.epoch && contentSourceWitness(disclosed.value) === witness
              ? statusFor(board, thread, byThread.get(thread.id), row.anchor.epoch)
              : 'unavailable',
        });
      }
      return { observations, decisions: current.decisions };
    },
  };
}
