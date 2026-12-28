import type { KernelClient } from '@rezics/client';
import type { DocumentSnapshot } from '@rezics/document';
import { answerText } from './answer-text';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { readWithin } from '../kernel/read-deadline';
import { compareIndexedBlocks } from '../knowledge/block-comparison';
import type { ExactRevision } from './exact-revision';
import { isPublicationScopeId } from './publication-scope';

type Decision = 'selected' | 'current' | 'replaced' | 'cleared' | 'concealed' | 'unknown';
type Opening = { revisionId: string; securityRevision: string };
type Passage = { position: number; block: string };
export type AnswerChange = {
  decision: Decision;
  revisionId: string;
  licence: string;
  date: string;
  shared: { left: number; right: number }[];
  changes: { left?: Passage; right?: Passage; reordered: boolean }[];
};

function passages(body: DocumentSnapshot) {
  const index = new Map<string, Passage>();
  for (const [position, node] of (body.doc.content ?? []).entries()) {
    const block = answerText(body, position + 1);
    if (!block) continue;
    const id = node.attrs?.id;
    if (typeof id !== 'string' || !id || index.has(id)) return;
    index.set(id, { block, position: position + 1 });
  }
  return index;
}

function options(authorization: string | null, signal: AbortSignal) {
  return {
    fetch: { signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' } as const,
    ...(authorization ? { headers: { authorization } } : {}),
  };
}

// Resolve only the address. Read the recorded pin again after this lookup, including on denial.
export async function currentReplyId(
  client: KernelClient,
  id: string,
  authorization: string | null,
  caller: AbortSignal,
) {
  try {
    return await readWithin(
      async (signal) => {
        const result = await client.posts({ id }).get(options(authorization, signal));
        const post = result.status === 200 && !result.error && result.data?.post;
        if (
          post &&
          post.id === id &&
          post.availability === 'available' &&
          post.visibility === 'published' &&
          isPublicationScopeId(post.revisionId)
        )
          return post.revisionId;
      },
      caller,
      4000,
    );
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    return;
  }
}

async function decisionAtRead(
  client: KernelClient,
  recorded: ExactRevision,
  currentId: string,
  opening: Opening,
  authorization: string | null,
  caller: AbortSignal,
): Promise<Decision> {
  try {
    return await readWithin<Decision>(
      async (signal) => {
        const result = await client
          .threads({ id: recorded.threadId })
          ['accepted-answer'].get(options(authorization, signal));
        if (result.status !== 200 || result.error || !result.data) return 'unknown';
        const { answer, selectionId, canChange, writerOpening, canClear } = result.data;
        if (!isPublicationScopeId(selectionId)) return 'unknown';
        if (answer && isPublicationScopeId(answer.postId) && isPublicationScopeId(answer.revisionId) && !canClear) {
          if (answer.postId !== recorded.id) return 'replaced';
          if (answer.revisionId === recorded.revisionId) return 'selected';
          return answer.revisionId === currentId ? 'current' : 'replaced';
        }
        // Ordinary readers receive the same null answer for an empty and a hidden selection.
        if (
          answer !== null ||
          !authorization ||
          !canChange ||
          !writerOpening ||
          writerOpening.revisionId !== opening.revisionId ||
          writerOpening.securityRevision !== opening.securityRevision
        )
          return 'unknown';
        return canClear === true ? 'concealed' : canClear === undefined ? 'cleared' : 'unknown';
      },
      caller,
      1800,
    );
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    return 'unknown';
  }
}

export async function compareReply(
  client: KernelClient,
  recorded: ExactRevision,
  opening: Opening,
  revisionId: string,
  authorization: string | null,
  caller: AbortSignal,
): Promise<AnswerChange | undefined> {
  const current =
    revisionId === recorded.revisionId
      ? recorded
      : await readWithin(
          async (signal) => {
            const result = await client
              .posts({ id: recorded.id })
              .revisions({ revisionId })
              .get(options(authorization, signal));
            if (result.status === 200 && !result.error) return result.data?.post;
          },
          caller,
          4000,
        );
  if (
    !current ||
    current.availability !== 'available' ||
    current.visibility !== 'published' ||
    current.id !== recorded.id ||
    current.revisionId !== revisionId ||
    current.threadId !== recorded.threadId ||
    current.boardId !== recorded.boardId ||
    current.authorId !== recorded.authorId ||
    current.publishedByDelegate !== recorded.publishedByDelegate
  )
    return;
  const left = passages(recorded.body);
  const right = passages(current.body);
  if (!left || !right || (!left.size && !right.size)) return;
  const changes: AnswerChange['changes'] = [];
  const shared: AnswerChange['shared'] = [];
  for (const pair of compareIndexedBlocks(left, right).pairs) {
    const { left, right, reordered } = pair;
    // For identical visible text the admitted recorded body already supplies both sides.
    if (!pair.difference && left && right) shared.push({ left: left.position, right: right.position });
    else changes.push({ ...(left && { left }), ...(right && { right }), reordered });
  }
  return {
    changes,
    shared,
    decision: await decisionAtRead(client, recorded, revisionId, opening, authorization, caller),
    revisionId,
    date: current.revisedAt ?? current.createdAt,
    licence: current.licence,
  };
}
