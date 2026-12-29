import { previewUploads, type DocumentSnapshot } from '@rezics/document';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { readActiveRealmHead } from '../community/active-realm-head.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { readGlobalContext } from '../semantic/global-context-read.ts';
import { ContentForbiddenError, ContentNotFoundError } from './command-errors.ts';
import { InvalidDocumentError } from './document.ts';
import type { PostInput, ThreadInput } from './model.ts';
import { publicationPolicyParameters } from './publication-policy.ts';
import readPolicy from './read-publication-policy.sql';
import readDiscussion from './delegated-publication-target.sql';

/** A selector is never evidence. Access binds it to the verified actor and the exact native parent. */
export function publicationSelector(
  actorId: string,
  input: PostInput | (ThreadInput & { mediaIds?: readonly string[] }),
) {
  const selector = input.publishingAs;
  const external = input.externalContribution;
  if (selector === undefined && external === undefined) return;
  if (
    external !== undefined &&
    (selector ||
      !external ||
      external.provider !== 'telegram' ||
      input.fic ||
      ('classification' in input && input.classification) ||
      ('threadId' in input && !input.parentId))
  )
    throw new InvalidDocumentError();
  if (
    selector !== undefined &&
    (!selector ||
      Object.keys(selector).length !== 2 ||
      routeOf(selector.accountId) === null ||
      routeOf(selector.grantId) === null)
  )
    throw new InvalidDocumentError();
  if (selector?.accountId === actorId) throw new ContentForbiddenError();
  if (
    (input.visibility !== undefined && input.visibility !== 'published') ||
    input.mediaIds?.length ||
    input.subjectIds?.length ||
    ('placeId' in input &&
      ((input.kind ?? 'discussion') !== 'discussion' ||
        input.subjectId !== undefined ||
        input.question !== undefined ||
        input.poll !== undefined ||
        input.reviewTagIds !== undefined ||
        input.voteCitation !== undefined ||
        input.voteCitations !== undefined))
  )
    throw new InvalidDocumentError('Only public discussion text can be published for another account');
  return selector;
}

/** Even a document with an empty attachments list can name an upload in a concealed block. */
export function requireUnattachedDocument(snapshot: DocumentSnapshot) {
  const pending = [snapshot.doc];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.type === 'image' || node.type === 'media' || node.type === 'video' || previewUploads(node).length)
      throw new InvalidDocumentError('Delegated publication cannot attach media');
    if (node.content) for (const child of node.content) pending.push(child);
  }
}

/** Recheck the actual Global or public Realm policy on the live command snapshot, including a replay. */
export async function requirePublicDiscussionPlace(
  client: AccessClient,
  placeId: string,
  boardId: string,
  time: AuthoritativeTime,
) {
  const policy = publicationPolicyParameters({ placeId, kind: 'discussion' });
  if (!policy) throw new ContentNotFoundError();
  const home = await partitionReadClient(client, partitionOf(policy.route));
  if ((await readPolicy.run(home, policy))?.board_id !== boardId) throw new ContentNotFoundError();
  if (placeId === GLOBAL_CONTEXT) {
    if (!(await readGlobalContext(home, placeId))) throw new ContentNotFoundError();
    return;
  }
  const realm = await readActiveRealmHead(home, { route: policy.route, id: placeId, at: authoritativeTimeValue(time) });
  if (realm?.visibility !== 'public') throw new ContentNotFoundError();
}

/** Take the grant's place from the Thread, never from a submitted board or parent ID. */
export async function publicDiscussionPlace(
  client: AccessClient,
  route: number,
  threadId: string,
  ancestorIds: readonly string[],
) {
  const row = await readDiscussion.run(client, { route, thread_id: threadId, ancestor_ids: [...ancestorIds] });
  if (!row?.publication_place_id) throw new ContentNotFoundError();
  return row.publication_place_id;
}
