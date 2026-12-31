import type { InteractiveTarget } from '@rezics/operations/interactive-post';
import { exposureGrantPrincipalId } from '../../access/contract/index.ts';
import type { AuthoritativeTime, CommandAttempt } from '../../command/command.ts';
import { allowRealmRead, realmReadEligibility } from '../../community/realm-read.ts';
import { partitionReadClient } from '../../database/read-snapshot.ts';
import type { AccessClient, AccountActor } from '../../request/access.ts';
import { partitionOf } from '../../route/route.ts';
import { GLOBAL_CONTEXT } from '../../semantic/contract/global-context.ts';
import { readGlobalContext } from '../../semantic/global-context-read.ts';
import { accessCheck, commandAccessContext, readAccount } from '../access-port.ts';
import { threadTarget, type ContentCommandDependencies } from '../commands.ts';
import { prepareRealmParticipation } from '../media-parent.ts';
import { publicationPolicyParameters } from '../publication-policy.ts';
import readPolicy from '../read-publication-policy.sql';
import readThread from '../read-thread.sql';
import readPost from '../read-post.sql';
import { readPostMetadata } from '../reads.ts';
import { epoch, read } from '../video/database.ts';
import { conflict, denied, invalid, missing, route, type VideoDependencies } from '../video/model.ts';
import type { InteractiveStore } from './objects.ts';

export type Dependencies = VideoDependencies &
  Pick<ContentCommandDependencies, 'realmParticipation'> & {
    interactiveStore?: InteractiveStore | undefined;
  };
export type Destination = {
  threadId: string;
  placeId: string;
  title: string | null;
  subjectId: string | null;
  subjectIds: readonly (string | null)[];
  mediaIds: readonly (string | null)[];
  draft: boolean;
  opening: boolean;
};
const resource = (id: string) => ({ route: route(id), id });
export function destinationThread(deps: Dependencies, actor: AccountActor, target: InteractiveTarget) {
  if (target.kind !== 'opening') return target.threadId;
  if (!/^[ -~]{1,255}$/.test(target.idempotencyKey)) invalid('Use a printable publication key');
  return threadTarget(deps.routeKey, actor.accountId, target.idempotencyKey).id;
}
export function publicationAuthority(target: InteractiveTarget) {
  switch (target.kind) {
    case 'opening':
      return { action: 'thread:create', resource: resource(target.placeId) };
    case 'reply':
      return { action: 'post:create', resource: resource(target.threadId) };
    case 'edit':
      return { action: 'post:revise', resource: resource(target.postId) };
  }
}
export async function preparePlace(
  deps: Dependencies,
  actor: AccountActor,
  placeId: string,
  deadline: number,
  time: AuthoritativeTime,
  review: boolean,
  attempt?: CommandAttempt,
) {
  const place = resource(placeId);
  const ctx = attempt
    ? commandAccessContext({ pool: deps.pool, deadline }, attempt)
    : { pool: deps.pool, deadline, time };
  const realm =
    placeId === GLOBAL_CONTEXT
      ? undefined
      : await accessCheck(
          deps.access,
          actor,
          'realm:read',
          { ...place, eligibility: realmReadEligibility(place) },
          ctx,
        );
  const moderate = review ? await accessCheck(deps.access, actor, 'moderation:takedown', place, ctx) : undefined;
  return async (db: AccessClient) => {
    await partitionReadClient(db, partitionOf(place.route));
    if (realm ? !(await allowRealmRead(realm, db, time)) : !(await readGlobalContext(db, GLOBAL_CONTEXT))) return false;
    return !moderate || (await moderate(db, time));
  };
}

/** Resolve the exact destination using ordinary Content disclosure first.
 * Recheck it and the author's current writing authority before reserving bytes
 * and again when committing a review. The Post command owns final publication. */
export async function prepareDestination(
  deps: Dependencies,
  actor: AccountActor,
  target: InteractiveTarget,
  deadline: number,
  time: AuthoritativeTime,
  attempt?: CommandAttempt,
) {
  const threadId = destinationThread(deps, actor, target);
  const r = route(threadId);
  const placeId =
    target.kind === 'opening'
      ? target.placeId
      : await read(deps.pool, deadline, async (db) => {
          await epoch(db, threadId);
          const thread = await readThread.run(db, { id: threadId, route: r });
          if (!thread?.interactive_pilot || thread.kind !== 'discussion' || !thread.publication_place_id) missing();
          return thread.publication_place_id;
        });
  if (target.kind !== 'opening') {
    const postId = target.kind === 'edit' ? target.postId : target.parentId;
    if (postId) {
      const metadata = (await readPostMetadata(deps, threadId, postId, { actor, deadline })).value;
      if (!metadata?.interactivePilot || (target.kind === 'edit' && metadata.authorId !== actor.accountId)) missing();
    }
  }
  const allow = await preparePlace(deps, actor, placeId, deadline, time, false, attempt);
  const proof = await prepareRealmParticipation(
    deps.pool,
    deps.realmParticipation,
    actor,
    placeId === GLOBAL_CONTEXT ? null : placeId,
    time,
    deadline,
  );
  if (!proof.allowed) denied();
  const { action, resource: anchor } = publicationAuthority(target);
  const write = await accessCheck(
    deps.access,
    actor,
    action,
    anchor,
    attempt ? commandAccessContext({ pool: deps.pool, deadline }, attempt) : { pool: deps.pool, deadline, time },
  );
  return async (db: AccessClient): Promise<Destination> => {
    if (!(await allow(db))) missing();
    const policy = publicationPolicyParameters({ placeId, kind: 'discussion' });
    if (!policy || !(await readPolicy.run(db, policy))) missing();
    if (!(await write(db, time))) denied();
    if (target.kind === 'opening')
      return {
        threadId,
        placeId,
        title: null,
        subjectId: null,
        subjectIds: [],
        mediaIds: [],
        draft: false,
        opening: true,
      };
    await epoch(db, threadId);
    const thread = await readThread.run(db, { id: threadId, route: r });
    if (
      !thread?.interactive_pilot ||
      thread.kind !== 'discussion' ||
      thread.publication_place_id !== placeId ||
      thread.availability !== 'available' ||
      !thread.first_post_id ||
      (thread.visibility !== 'published' &&
        !(target.kind === 'edit' && thread.visibility === 'draft' && thread.author_account_id === actor.accountId))
    )
      missing();
    const editing = target.kind === 'edit';
    const id = editing ? target.postId : thread.first_post_id;
    const source = await readPost.run(db, { id, route: r });
    if (
      !source ||
      source.thread_id !== threadId ||
      source.availability !== 'available' ||
      source.revision_availability !== 'available' ||
      (source.visibility !== 'published' && !(editing && source.visibility === 'draft')) ||
      (editing && (source.author_account_id !== actor.accountId || source.published_by_delegate || source.has_fic))
    )
      missing();
    if (editing && source.head_revision_id !== target.baseRevisionId) conflict('The Post has a newer revision');
    if (!editing && target.parentId) {
      const parent = await readPost.run(db, { id: target.parentId, route: r });
      if (
        !parent ||
        parent.thread_id !== threadId ||
        parent.availability !== 'available' ||
        parent.revision_availability !== 'available' ||
        parent.visibility !== 'published'
      )
        missing();
    }
    const opening = editing && id === thread.first_post_id;
    return {
      threadId,
      placeId,
      opening,
      title: opening ? thread.title : null,
      subjectId: opening ? thread.discussion_subject_id : null,
      subjectIds: source.subject_ids,
      mediaIds: editing ? source.media_ids : [],
      draft: editing && source.visibility === 'draft',
    };
  };
}

/** An account may not review itself through another account it operates. */
export async function independent(db: AccessClient, actor: AccountActor, authorId: string, principal: string | null) {
  const reviewer = actor.requestedBy ? exposureGrantPrincipalId(actor.requestedBy) : actor.accountId;
  if (!reviewer || [authorId, principal].some((id) => id === actor.accountId || id === reviewer)) return false;
  const controlling = async (id: string) => {
    await partitionReadClient(db, partitionOf(route(id)));
    const account = await readAccount(db, route(id), id);
    return account && account.state === 'active' && !account.fenced ? (account.operatorAccountId ?? id) : null;
  };
  const author = await controlling(authorId);
  const reader = await controlling(actor.accountId);
  return !!author && !!reader && author !== reader && author !== reviewer && reader !== principal;
}
