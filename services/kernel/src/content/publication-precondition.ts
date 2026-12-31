import { authoritativeTimeValue, type AuthoritativeTime, type CommandTransaction } from '../command/command.ts';
import { lockPublicationRealmHead } from '../community/active-realm-head.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readGlobalContext } from '../semantic/global-context-read.ts';
import { ContentForbiddenError, RevisionPreconditionError } from './command-errors.ts';
import { InvalidDocumentError } from './document.ts';
import lockPolicy from './lock-reviewed-policy.sql';
import lockPosts from './lock-reviewed-posts.sql';
import type { PostInput, ThreadInput } from './model.ts';
import { publicationPolicyParameters } from './publication-policy.ts';
import type readThread from './read-thread.sql';
import coLocated from './video/co-located.sql';

type Thread = NonNullable<Awaited<ReturnType<typeof readThread.run>>>;

/** Only the ordinary, already authorized author can bind a review. The supplied ID selects no principal. */
function requireAuthor(actor: AccountActor, input: ThreadInput | PostInput) {
  if (actor.requestedBy !== null) throw new ContentForbiddenError();
  if (input.publishingAs || input.externalContribution || input.fic || input.visibility === 'draft')
    throw new InvalidDocumentError();
  if (input.precondition?.authorId !== actor.accountId) throw new RevisionPreconditionError();
}

/** Use the authorized destination, never a submitted locator, to select foreign rows.
 * All locks live on the Thread command's serializable checkout through commit. */
async function lockPlace(
  tx: CommandTransaction,
  time: AuthoritativeTime,
  threadRoute: number,
  placeId: string,
  boardId: string,
  head: string | null,
) {
  const policy = publicationPolicyParameters({ placeId, kind: 'discussion' });
  if (!policy || routeOf(boardId) !== policy.route) throw new RevisionPreconditionError();
  const owner = partitionOf(threadRoute);
  const subject = partitionOf(policy.route);
  if (owner !== subject) {
    const placement = await tx.query(coLocated.sql, nativeQueryValues(coLocated, { owner, subject }));
    if (placement.rowCount !== 1) throw new ProblemError('partition_unavailable');
  }
  if (policy.realm_id === null) {
    if (head !== null || !(await readGlobalContext(tx, placeId))) throw new RevisionPreconditionError();
  } else if (
    head === null ||
    !(await lockPublicationRealmHead(tx, { route: policy.route, id: placeId, head, at: authoritativeTimeValue(time) }))
  )
    throw new RevisionPreconditionError();
  const board = await lockPolicy.run(tx, { route: policy.route, board_id: boardId, realm_id: policy.realm_id });
  if (!board) throw new RevisionPreconditionError();
  return board.security_revision;
}

export async function requireOpeningReview(
  tx: CommandTransaction,
  time: AuthoritativeTime,
  actor: AccountActor,
  input: ThreadInput,
  threadRoute: number,
  boardId: string,
) {
  if (input.precondition === undefined) return;
  requireAuthor(actor, input);
  if ((input.kind ?? 'discussion') !== 'discussion' || input.poll) throw new InvalidDocumentError();
  await lockPlace(tx, time, threadRoute, input.placeId, boardId, input.precondition.realmHeadRevisionId);
}

/** The caller has already locked the Thread for open replies on this snapshot. */
export async function requireReplyReview(
  tx: CommandTransaction,
  time: AuthoritativeTime,
  actor: AccountActor,
  input: PostInput,
  threadRoute: number,
  thread: Thread,
) {
  const expected = input.precondition;
  if (expected === undefined) return;
  requireAuthor(actor, input);
  if (!input.boardId || !input.parentId || thread.kind !== 'discussion') throw new InvalidDocumentError();
  if (
    !thread.first_post_id ||
    thread.publication_place_id !== expected.placeId ||
    thread.board_id !== input.boardId ||
    thread.security_revision !== expected.threadSecurityRevision ||
    (thread.visibility !== 'published' && thread.visibility !== 'protected')
  )
    throw new RevisionPreconditionError();
  const boardRevision = await lockPlace(
    tx,
    time,
    threadRoute,
    thread.publication_place_id,
    thread.board_id,
    expected.realmHeadRevisionId,
  );
  if (boardRevision !== expected.boardSecurityRevision) throw new RevisionPreconditionError();

  const posts = await lockPosts.run(tx, {
    route: threadRoute,
    thread_id: thread.thread_id,
    board_id: thread.board_id,
    opening_id: thread.first_post_id,
    parent_id: input.parentId,
  });
  const opening = posts.find((post) => post.post_id === thread.first_post_id);
  const parent = posts.find((post) => post.post_id === input.parentId);
  if (
    !opening ||
    !parent ||
    opening.head_revision_id !== expected.openingRevisionId ||
    parent.head_revision_id !== expected.parentRevisionId ||
    parent.security_revision !== expected.parentSecurityRevision ||
    (input.visibility !== 'protected' && [thread, opening, parent].some((row) => row.visibility === 'protected'))
  )
    throw new RevisionPreconditionError();
}
