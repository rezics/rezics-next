import { readPublicAccountActivity } from '../access/public-identity.ts';
import { allowRealmRead } from '../community/realm.ts';
import {
  matchAuthorContributionText,
  matchVisibleContributionText,
  type ContributionTextMatch,
} from '../content/author-contribution-text.ts';
import { readAuthorItemCandidates, type AuthorItemCandidate } from '../content/author-item-candidates.ts';
import { withAuthorReadConnection } from '../content/author-read-connection.ts';
import { prepareRealmRead } from '../content/boards.ts';
import type { ReadContext } from '../content/model.ts';
import {
  readPost,
  readPostMetadata,
  readThreadSearchMetadata,
  type ContentReadDependencies,
  type NativePostMetadata,
  type NativeThreadSearchMetadata,
  type RetainContentRead,
} from '../content/reads.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessCheck, AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeSearchCursor, encodeSearchCursor } from './cursor.ts';

export type ProfileActivityView = 'posts' | 'comments' | 'discussion';
export type ProfileActivitySearchInput = {
  accountId: string;
  handle: string;
  view: ProfileActivityView;
  text?: string;
  realmId?: string;
  limit?: number;
  cursor?: string;
};
export type ProfileActivityHit = {
  id: string;
  threadId: string;
  postId: string;
  revisionId: string;
  kind: 'post' | 'comment' | 'discussion';
  title: string | null;
  createdAt: string;
  placeId: string;
};
type ProfileActivityPage = { hits: ProfileActivityHit[]; next: string | null };
type Recheck<T> = Parameters<RetainContentRead<T>>[0];
type Disclosed = { hit: ProfileActivityHit; confirm: () => Promise<boolean> };

export const PROFILE_ACTIVITY_OPERATION = 'search.profile_contributions';
export const PROFILE_ACTIVITY_TEXT_LIMIT = 256;
export const PROFILE_ACTIVITY_PAGE_LIMIT = 20;
const CANDIDATE_LIMIT = PROFILE_ACTIVITY_PAGE_LIMIT * 4;
const empty = (): ProfileActivityPage => ({ hits: [], next: null });
const restart = () => new ProblemError('search_restart_required');

async function discloseMatch(
  dependencies: ContentReadDependencies,
  context: ReadContext & { authorRealmId?: string },
  candidate: AuthorItemCandidate,
  match: ContributionTextMatch,
  accountId: string,
  view: ProfileActivityView,
  query: string,
): Promise<Disclosed | null> {
  const retained: { thread?: Recheck<NativeThreadSearchMetadata>; post?: Recheck<NativePostMetadata> } = {};
  const thread = (
    await readThreadSearchMetadata(dependencies, candidate.threadId, context, (current) => {
      retained.thread = current;
    })
  ).value;
  if (!thread || match.opening !== (match.postId === thread.openingId)) return null;
  if (match.opening) {
    if (
      thread.kind !== 'discussion' ||
      thread.authorId !== accountId ||
      thread.openingAuthorId !== accountId ||
      thread.openingRevisionId !== match.revisionId ||
      thread.title !== match.title
    )
      return null;
  } else {
    const post = (
      await readPostMetadata(dependencies, candidate.threadId, match.postId, context, undefined, (current) => {
        retained.post = current;
      })
    ).value;
    if (
      !post ||
      (post.visibility !== 'published' && post.visibility !== 'protected') ||
      post.revisionId !== match.revisionId ||
      post.authorId !== accountId
    )
      return null;
  }
  if (match.verifySpoilers) {
    const { value: post } = await readPost(dependencies, candidate.threadId, match.postId, context);
    if (
      post?.availability !== 'available' ||
      post.revisionId !== match.revisionId ||
      !(await withAuthorReadConnection(dependencies.pool, context.deadline, (client) =>
        matchVisibleContributionText(client, post.body, match.opening ? thread.title : null, query),
      ))
    )
      return null;
  }

  return {
    hit: {
      id: view === 'discussion' ? candidate.threadId : match.postId,
      threadId: candidate.threadId,
      postId: match.postId,
      revisionId: match.revisionId,
      kind: view === 'discussion' ? 'discussion' : match.opening ? 'post' : 'comment',
      title: thread.title,
      createdAt: candidate.createdAt,
      placeId: thread.boardId,
    },
    async confirm() {
      if (!match.opening && (await retained.post?.())?.value?.revisionId !== match.revisionId) return false;
      const current = (await retained.thread?.())?.value;
      return (
        !!current &&
        current.title === thread.title &&
        current.boardId === thread.boardId &&
        (!match.opening || current.openingRevisionId === match.revisionId)
      );
    },
  };
}

/** Search owns literal query admission, the disclosed window and its encrypted continuation. */
export async function searchProfileActivity(
  dependencies: ContentReadDependencies,
  request: ReadContext,
  input: ProfileActivitySearchInput,
  authorize: AccessCheck,
): Promise<ProfileActivityPage> {
  const route = routeOf(input.accountId);
  if (route === null) throw new ProblemError('invalid_request');
  const context = { ...request, ...(input.realmId === undefined ? {} : { authorRealmId: input.realmId }) };
  const query = (input.text ?? '').trim();
  if (
    (query === '' && input.view !== 'comments') ||
    [...query].length > PROFILE_ACTIVITY_TEXT_LIMIT ||
    query.includes('\0')
  )
    throw new ProblemError('invalid_request', { errors: [{ pointer: '/text', code: 'invalid_format' }] });
  const limit = input.limit ?? PROFILE_ACTIVITY_PAGE_LIMIT;
  const binding = {
    operation: PROFILE_ACTIVITY_OPERATION,
    principal: request.actor.kind === 'account' ? `account:${request.actor.accountId}` : 'anonymous',
    request: {
      accountId: input.accountId,
      handle: input.handle,
      view: input.view,
      query,
      realmId: input.realmId ?? null,
      limit,
    },
  };
  const now = dependencies.clock().getTime();
  const realm = async () =>
    input.realmId === undefined
      ? undefined
      : prepareRealmRead({ ...dependencies, cursorNow: () => now }, request.actor, input.realmId, request.deadline);
  const observe = async (client: AccessClient, realmCheck: Awaited<ReturnType<typeof realm>>) => {
    if (!(await authorize(client))) throw new ProblemError('forbidden');
    const partition = await readPartition(client, partitionOf(route));
    if (!partition || partition.writeState === 'moved') throw new ProblemError('dependency_unavailable');
    const activity = await readPublicAccountActivity(client, route, input.accountId);
    if (activity?.handle !== input.handle) throw new ProblemError('not_found');
    if (!activity.posts) return { epoch: partition.epoch, enabled: false };
    if (realmCheck !== undefined && (!realmCheck || !(await allowRealmRead(realmCheck, client))))
      throw new ProblemError('not_found');
    return { epoch: partition.epoch, enabled: true };
  };

  const initialRealm = await realm();
  const initial = await withAuthorReadConnection(dependencies.pool, request.deadline, async (client) => {
    const authority = await observe(client, initialRealm);
    if (!authority.enabled) return { ...authority, candidates: [] };

    let after = null;
    if (input.cursor !== undefined) {
      const cursor = await decodeSearchCursor(dependencies.tokens, binding, input.cursor, now);
      if (!cursor.ok || cursor.generation !== authority.epoch || cursor.after.length !== 2 || cursor.indexUuid)
        throw restart();
      const [createdAt, itemId] = cursor.after;
      if (typeof createdAt !== 'string' || typeof itemId !== 'string') throw restart();
      after = { createdAt, itemId };
    }
    const openings = input.view !== 'comments';
    const candidates = await readAuthorItemCandidates(client, {
      route,
      accountId: input.accountId,
      list: openings ? 'threads' : 'posts',
      kind: openings ? 'discussion' : null,
      after,
      limit: CANDIDATE_LIMIT + 1,
    });
    return { ...authority, candidates };
  });
  if (!initial.enabled) return empty();

  const candidates = initial.candidates.slice(0, CANDIDATE_LIMIT);
  const matches = await withAuthorReadConnection(dependencies.pool, request.deadline, (client) =>
    matchAuthorContributionText(client, candidates, { accountId: input.accountId, query, view: input.view }),
  );
  const selected: Disclosed[] = [];
  let lastSelected: AuthorItemCandidate | undefined;
  let lookahead: Disclosed | undefined;
  let frontier = initial.candidates.length > CANDIDATE_LIMIT ? candidates.at(-1) : undefined;
  for (const candidate of candidates) {
    const match = matches.get(candidate.itemId);
    if (!match) continue;
    const disclosed = await discloseMatch(dependencies, context, candidate, match, input.accountId, input.view, query);
    if (!disclosed) continue;
    if (selected.length === limit) {
      // Stop before the visible lookahead so the next request can reauthorize it.
      frontier = lastSelected;
      lookahead = disclosed;
      break;
    }
    selected.push(disclosed);
    lastSelected = candidate;
  }
  const next = frontier
    ? await encodeSearchCursor(
        dependencies.tokens,
        binding,
        { generation: initial.epoch, after: [frontier.createdAt, frontier.itemId] },
        now,
      )
    : null;

  let stable = true;
  for (const item of lookahead ? [...selected, lookahead] : selected) {
    if (!(await item.confirm())) {
      stable = false;
      break;
    }
  }
  const finalRealm = await realm();
  const final = await withAuthorReadConnection(dependencies.pool, request.deadline, (client) =>
    observe(client, finalRealm),
  );
  if (!final.enabled) return empty();
  if (!stable || initial.epoch !== final.epoch) throw restart();
  return { hits: selected.map(({ hit }) => hit), next };
}
