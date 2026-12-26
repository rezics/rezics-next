import { discussionOpening } from '../../features/pages/document-excerpt';
import type { KernelClient } from '@rezics/client';
import type { BoardOpeningCard } from '../../threads/board-opening';
import { validBoardPinId, validBoardPinRevision } from '../../threads/board-pins/contract';

type NativeBoardRecent = NonNullable<
  Awaited<ReturnType<ReturnType<KernelClient['realms']>['home']['get']>>['data']
>['discussions'];

export type RealmBoardRecentThread = {
  id: string;
  title: string | null;
  createdAt?: string;
  preview?: string;
  continuation?: { postId: string; revisionId: string };
  pinned?: true;
  sourceRevisionId?: string;
  comments: { state: 'current'; kind: 'exact' | 'lower-bound'; value: number } | { state: 'unavailable' };
  engagement?: Pick<BoardOpeningCard, 'interaction' | 'actions'>;
};

export type RealmBoardRecent =
  | { state: 'current'; threads: readonly RealmBoardRecentThread[]; complete: boolean; pinRevision?: string }
  | { state: 'unavailable' };

function publicComments(
  comments: Extract<NativeBoardRecent, { state: 'current' }>['threads'][number]['comments'],
): RealmBoardRecentThread['comments'] {
  // Viewer-cohort activity is not a public count. Relabelling it as exact/lower-bound would invent a public figure.
  if (comments.state !== 'current' || comments.cohort !== 'public') return { state: 'unavailable' };
  return { state: 'current', kind: comments.count.kind, value: comments.count.value };
}

/** Installed Home/shelf `recent`. A missing older callable, overflow, or mismatched target stays unavailable. */
export function presentRealmBoardRecent(
  value: NativeBoardRecent | null | undefined,
  placeId: string,
): RealmBoardRecent {
  if (value == null || value.state === 'unavailable') return { state: 'unavailable' };
  if (value.threads.length > 3) return { state: 'unavailable' };
  const threads: RealmBoardRecentThread[] = [];
  for (const item of value.threads) {
    if (
      item.thread.placeId !== placeId ||
      item.thread.kind !== 'discussion' ||
      item.target.kind !== 'thread' ||
      item.target.id !== item.thread.id ||
      item.target.boardId !== item.thread.boardId ||
      item.thread.firstPost?.threadId !== item.thread.id ||
      threads.some((thread) => thread.id === item.thread.id)
    )
      return { state: 'unavailable' };
    const { firstPost, createdAt } = item.thread;
    const engagement =
      item.interaction?.target.kind === 'thread' && item.interaction.target.id === item.thread.id && item.actions
        ? { interaction: item.interaction, actions: item.actions }
        : undefined;
    const opening =
      firstPost?.availability === 'available' && firstPost.body ? discussionOpening(firstPost.body) : undefined;
    const revision =
      firstPost?.availability === 'available' && 'revisionId' in firstPost && validBoardPinId(firstPost.revisionId)
        ? firstPost.revisionId
        : undefined;
    threads.push({
      id: item.thread.id,
      title: item.thread.title,
      ...(createdAt ? { createdAt } : {}),
      ...(opening?.text && { preview: opening.text }),
      ...(opening &&
        !opening.complete &&
        revision &&
        validBoardPinId(firstPost.id) && {
          continuation: { postId: firstPost.id, revisionId: revision },
        }),
      ...('pinned' in item && item.pinned === true ? { pinned: true as const } : {}),
      ...(revision ? { sourceRevisionId: revision } : {}),
      comments: publicComments(item.comments),
      ...(engagement ? { engagement } : {}),
    });
  }
  return {
    state: 'current',
    threads,
    complete: value.complete,
    ...('pinRevision' in value && validBoardPinRevision(value.pinRevision) ? { pinRevision: value.pinRevision } : {}),
  };
}
