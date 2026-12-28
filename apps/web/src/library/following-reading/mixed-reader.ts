import {
  isPlatformClosedError,
  isPlatformClosedProblem,
  type KernelClient,
  type PublicationThreadsResponse,
} from '@rezics/client';
import { checkDocument } from '@rezics/document/snapshot';
import { discussionCursor, realmPlace } from '../../community/realm-community/discussion-address';
import { documentExcerpt } from '../../features/pages/document-excerpt';
import { problemCode } from '../../kernel/problem-code';
import { readWithin } from '../../kernel/read-deadline';
import { MediaProblem } from '../../media/kernel';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { isPublicationScopeId } from '../../threads/publication-scope';
import { followsPoint, followStateOf } from '../follow-transport';

const limit = 5;

export async function mixedCredential(request: Request, env: Partial<SessionEnv>, reader: string) {
  try {
    if (await prepareSession(request, env)) return null;
  } catch (error) {
    // The saved CSRF token may belong to a session that ended in another tab.
    if (error instanceof MediaProblem && (error.problem.status === 401 || error.problem.status === 403)) return null;
    throw error;
  }
  return sessionSubject(request) === reader ? viewerCredential(request) : null;
}

class ReaderDenied extends Error {}

export function readerDenied(error: unknown) {
  return error instanceof ReaderDenied || isPlatformClosedError(error);
}

function requireReader(status: unknown, problem: unknown) {
  if (status === 401 || isPlatformClosedProblem(status, problem)) throw new ReaderDenied();
  if (status === 403 && problem && typeof problem === 'object' && 'code' in problem) {
    if (problem.code === 'account_suspended') throw new ReaderDenied();
  }
}

/** A reader refusal cancels the batch. An ordinary Realm refusal or timeout affects just that source. */
export function mixedSourceReads(parent: AbortSignal) {
  const batch = new AbortController();
  const signal = AbortSignal.any([parent, batch.signal]);
  return async function read<T>(source: (signal: AbortSignal) => Promise<T>) {
    try {
      return await readWithin(source, signal, 5_000);
    } catch (error) {
      if (readerDenied(error)) {
        batch.abort(error);
        throw error;
      }
      signal.throwIfAborted();
      return null;
    }
  };
}

export type MixedDiscussion = {
  id: string;
  createdAt: string;
  pinned: boolean;
  title: string | null;
  excerpt: string;
};
export type MixedPosition = 'latest' | 'end' | { cursor: string };
export type MixedSource =
  | { id: string; state: 'unavailable' }
  | { id: string; state: 'expired' }
  | { id: string; state: 'end'; title: string; address: string | null }
  | {
      id: string;
      state: 'ready';
      title: string;
      address: string | null;
      discussions: MixedDiscussion[];
      next: string | null;
    };

function openings(page: PublicationThreadsResponse, id: string, cursor: string | undefined) {
  if (
    page.placeId !== id ||
    !Array.isArray(page.threads) ||
    page.threads.length > limit ||
    !Array.isArray(page.pinnedThreads) ||
    page.pinnedThreads.length > (cursor ? 0 : 5) ||
    (page.next !== null && (!discussionCursor(page.next) || page.next === cursor))
  )
    return null;
  let boardId: string | undefined;
  const rows = new Map<string, MixedDiscussion>();
  const seen = new Map<string, string | null>();
  for (const group of [page.pinnedThreads, page.threads]) {
    for (const row of group) {
      const post = row.firstPost;
      boardId ??= row.boardId;
      if (
        row.placeId !== id ||
        row.kind !== 'discussion' ||
        !isPublicationScopeId(row.id) ||
        !isPublicationScopeId(row.boardId) ||
        row.boardId !== boardId ||
        post?.threadId !== row.id ||
        post.parentId !== null ||
        !isPublicationScopeId(post.id) ||
        ('boardId' in post && post.boardId !== boardId)
      )
        return null;
      const readable =
        row.availability === 'available' &&
        (row.visibility === 'published' || row.visibility === 'protected') &&
        post.availability === 'available' &&
        (post.visibility === 'published' || post.visibility === 'protected');
      const opening =
        readable && post.availability === 'available'
          ? JSON.stringify([post.id, post.revisionId, row.title, row.createdAt])
          : null;
      if (seen.has(row.id)) {
        if (seen.get(row.id) !== opening) return null;
        continue;
      }
      seen.set(row.id, opening);
      if (!readable || post.availability !== 'available') continue;
      if (
        !isPublicationScopeId(post.revisionId) ||
        typeof row.createdAt !== 'string' ||
        !Number.isFinite(Date.parse(row.createdAt)) ||
        (row.title !== null && (typeof row.title !== 'string' || row.title.length > 1024))
      )
        return null;
      rows.set(row.id, {
        id: row.id,
        title: row.title,
        createdAt: row.createdAt,
        pinned: group === page.pinnedThreads,
        excerpt: checkDocument(post.body) ? documentExcerpt(post.body, 160).text : '',
      });
    }
  }
  return { discussions: [...rows.values()], next: page.next };
}

/** Resolve one current own follow against its independently admitted Realm identity. */
export async function readFollowedRealm(
  client: KernelClient,
  reader: string,
  id: string,
  signal: AbortSignal,
): Promise<{ title: string; address: string | null } | null> {
  if (!realmPlace(id)) return null;
  const fetch = { cache: 'no-store', redirect: 'manual', signal } as const;
  const edge = await followsPoint(client, id).get({ query: { view: 'FULL' }, fetch });
  signal.throwIfAborted();
  requireReader(edge.status, edge.error?.value);
  const follow = edge.data?.follow;
  if (edge.status === 200 && typeof follow?.ownerId === 'string' && follow.ownerId !== reader)
    throw new ReaderDenied();
  const target = follow?.target;
  const destination = follow?.destination;
  if (
    edge.status !== 200 ||
    edge.error ||
    followStateOf(edge.data, id) !== 'following' ||
    follow?.ownerId !== reader ||
    follow.targetId !== id ||
    follow.targetType !== 'realm' ||
    !target ||
    !('type' in target) ||
    target.type !== 'realm' ||
    target.id !== id ||
    destination?.kind !== 'realm' ||
    destination.realmId !== id
  )
    return null;
  const identity = await client.realms({ realmId: id }).get({ fetch });
  signal.throwIfAborted();
  requireReader(identity.status, identity.error?.value);
  const realm = identity.data?.realm;
  if (
    identity.status !== 200 ||
    identity.error ||
    realm?.realmId !== id ||
    realm.state !== 'active' ||
    typeof realm.title !== 'string' ||
    !realm.title.trim() ||
    realm.title.length > 4096 ||
    target.label !== realm.title ||
    destination.address !== realm.address ||
    (realm.address !== null && (typeof realm.address !== 'string' || !realm.address || realm.address.length > 128))
  )
    return null;
  return { title: realm.title, address: realm.address };
}

export async function readMixedSource(
  client: KernelClient,
  reader: string,
  id: string,
  position: MixedPosition,
  signal: AbortSignal,
): Promise<MixedSource> {
  const unavailable = { state: 'unavailable', id } as const;
  const realm = await readFollowedRealm(client, reader, id, signal);
  if (!realm) return unavailable;
  // The directory link still needs a current identity. An exhausted source has no board page to fetch.
  if (position === 'end') return { id, state: 'end', ...realm };
  const cursor = position === 'latest' ? undefined : position.cursor;
  if (cursor !== undefined && !discussionCursor(cursor)) return unavailable;
  const result = await client['publication-places']({ placeId: id }).threads.get({
    query: { kind: 'discussion', sort: 'newest', limit, ...(cursor ? { cursor } : {}) },
    fetch: { cache: 'no-store', redirect: 'manual', signal },
  });
  signal.throwIfAborted();
  requireReader(result.status, result.error?.value);
  if (cursor && result.status === 400 && problemCode(result.error) === 'invalid_cursor')
    return { id, state: 'expired' };
  if (result.status !== 200 || result.error || !result.data) return unavailable;
  const page = openings(result.data, id, cursor);
  return page ? { id, state: 'ready', ...realm, ...page } : unavailable;
}
