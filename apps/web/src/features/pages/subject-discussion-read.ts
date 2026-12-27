import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { readPageAuthors, type PageAuthors } from '../../identity/read';
import { receiveBoardActivity } from '../../threads/board-question-status';
import { isPublicationScopeId } from '../../threads/publication-scope';
import { isRecord } from './shared';
import {
  COMMUNITY_CURSOR_LIMIT,
  COMMUNITY_PAGE_LIMIT,
  projectCommunityFeedThread,
  subjectFeedCanPublish,
  type CommunityDisplayContext,
  type CommunityThread,
} from './subject-community';

export const subjectCommunityCursors = ['communityCursor', 'realmsCursor'] as const;
export type SubjectCommunityCursor = (typeof subjectCommunityCursors)[number];
export type SubjectDiscussionView = 'discussion' | 'questions';

export type SubjectDiscussionVisit = {
  id: string;
  locale: string;
  view: SubjectDiscussionView;
  sort?: 'newest' | 'oldest' | 'active' | undefined;
  realm?: string | undefined;
  communityCursor?: string | undefined;
  realmsCursor?: string | undefined;
};

type Window<T> = { state: 'ready'; items: T[]; next: string | null } | { state: 'expired' | 'unavailable' };

export type DiscussionThread = {
  kind: 'discussion' | 'review' | 'question';
  thread: CommunityThread;
  activity?: ReturnType<typeof receiveBoardActivity>;
  acceptedAnswer?: { postId: string; revisionId: string };
  place: CommunityDisplayContext['place'];
};
export type DiscussionQuotation = {
  kind: 'quotation';
  id: string;
  label: string | null;
};

export type DiscussionItem = DiscussionThread | DiscussionQuotation;
export type DiscussionRealm = {
  id: string;
  title: string;
  address?: string;
  visibility: 'public' | 'protected';
  official: boolean;
  includeInFeed: boolean;
};

type RealmFailure = { state: 'denied'; id: string; title: string } | { state: 'unreadable' | 'unavailable' };
type RealmPublication =
  | { authoring: Extract<CommunityDisplayContext['place'], { kind: 'realm' }> }
  | { authoring: null; realmFailure: RealmFailure };

export type SubjectDiscussionRead = {
  feed: Window<DiscussionItem>;
  authoring: CommunityDisplayContext['place'] | null;
  realmFailure?: RealmFailure;
  realms?: Window<DiscussionRealm>;
  authors: PageAuthors;
  now: string;
};

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export function validCommunityCursor(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= COMMUNITY_CURSOR_LIMIT;
}

function failure(status: number, continuing: boolean): Window<never> {
  return { state: continuing && status === 400 ? 'expired' : 'unavailable' };
}

function validNext(next: unknown): next is string | null {
  return next === null || validCommunityCursor(next);
}

export async function readSubjectDiscussion(
  client: KernelClient,
  { id, view, realm, sort, communityCursor, realmsCursor }: SubjectDiscussionVisit,
  authorization?: string,
  signal?: AbortSignal,
): Promise<SubjectDiscussionRead> {
  const endpoint = client.subjects({ id });
  const options = {
    ...(signal ? { fetch: { signal } } : {}),
    ...(authorization ? { headers: { authorization } } : {}),
  };
  const feed = async (): Promise<Window<DiscussionItem> & { authoring?: boolean }> => {
    try {
      const kind = view === 'questions' ? 'question' : sort === 'active' ? 'discussion' : 'all';
      const response = await endpoint.community.get({
        ...options,
        query: {
          kind,
          limit: String(COMMUNITY_PAGE_LIMIT),
          ...(sort ? { sort } : {}),
          ...(communityCursor ? { cursor: communityCursor } : {}),
        },
      });
      signal?.throwIfAborted();
      if (!response.data) return failure(response.status, !!communityCursor);
      const { entries, next, entry } = response.data;
      if (!validNext(next) || next === communityCursor || entries.length > COMMUNITY_PAGE_LIMIT)
        return { state: 'unavailable' };
      const observed = new Set<string>();
      const items: DiscussionItem[] = [];
      for (const row of entries) {
        if (kind !== 'all' && kind !== row.kind) continue;
        if (row.kind === 'quotation') {
          if (!idPattern.test(row.id) || observed.has(`quotation:${row.id}`)) continue;
          observed.add(`quotation:${row.id}`);
          items.push({ kind: 'quotation', id: row.id, label: row.label });
          continue;
        }
        if ((row.kind === 'question') !== (row.thread.question === true)) continue;
        const projected = projectCommunityFeedThread(row.thread, row.context, id, row.kind, !!authorization);
        if (!projected || observed.has(`thread:${projected.thread.id}`)) continue;
        observed.add(`thread:${projected.thread.id}`);
        if (row.kind === 'review') {
          items.push({ kind: row.kind, ...projected });
          continue;
        }
        // A public aggregate can include a reply this reader cannot see.
        if (projected.thread.nativeCard) projected.thread.nativeCard.comments = null;
        if (projected.thread.card) projected.thread.card.activity = null;
        const activity = row.activity ? receiveBoardActivity(row.activity) : { replyStatus: 'unknown' as const };
        const answer =
          activity.replyStatus === 'answered' && projected.thread.nativeCard && 'acceptedAnswer' in row.thread.card
            ? row.thread.card.acceptedAnswer
            : undefined;
        items.push({
          kind: row.kind,
          ...projected,
          activity,
          ...(isRecord(answer) &&
          isPublicationScopeId(answer.postId) &&
          answer.postId !== row.thread.firstPost.id &&
          isPublicationScopeId(answer.revisionId)
            ? { acceptedAnswer: { postId: answer.postId, revisionId: answer.revisionId } }
            : {}),
        });
      }
      return { state: 'ready', items, next, authoring: subjectFeedCanPublish(entry, id) };
    } catch {
      signal?.throwIfAborted();
      return { state: 'unavailable' };
    }
  };
  const realms = async (): Promise<Window<DiscussionRealm>> => {
    try {
      const response = await endpoint['community-realms'].get({
        ...options,
        query: { limit: 6, ...(realmsCursor ? { cursor: realmsCursor } : {}) },
      });
      signal?.throwIfAborted();
      if (!response.data) return failure(response.status, !!realmsCursor);
      const { realms, next } = response.data;
      if (!validNext(next) || realms.length > 6) return { state: 'unavailable' };
      return { state: 'ready', items: realms, next };
    } catch {
      signal?.throwIfAborted();
      return { state: 'unavailable' };
    }
  };
  const publication = async (placeId: string): Promise<RealmPublication> => {
    const unavailable = { authoring: null, realmFailure: { state: 'unavailable' } } as const;
    const unreadable = { authoring: null, realmFailure: { state: 'unreadable' } } as const;
    try {
      const response = await endpoint.threads.get({
        ...options,
        query: { place: placeId, kind: 'discussion', limit: '1' },
      });
      signal?.throwIfAborted();
      if ([400, 403, 404, 410].includes(response.status)) return unreadable;
      if (response.status !== 200 || !response.data) return unavailable;
      const { context, entry } = response.data;
      const { place } = context;
      if (
        context.subject.id !== id ||
        context.kind !== 'discussion' ||
        place.kind !== 'realm' ||
        place.id !== placeId ||
        entry.request.subjectId !== id ||
        entry.request.placeId !== placeId ||
        entry.request.kind !== 'discussion'
      )
        return unavailable;
      if (entry.state === 'concealed') return unreadable;
      if (entry.state !== 'current' || typeof place.title !== 'string' || !place.title.trim()) return unavailable;
      if (entry.actions.createThread === 'denied')
        return { authoring: null, realmFailure: { state: 'denied', id: place.id, title: place.title } };
      return subjectFeedCanPublish(entry, id, placeId) ? { authoring: place } : unavailable;
    } catch {
      signal?.throwIfAborted();
      return unavailable;
    }
  };
  const [posts, directory, realmPlace] = await Promise.all([
    feed(),
    view === 'discussion' ? realms() : undefined,
    realm ? publication(realm) : undefined,
  ]);
  const ids =
    posts.state === 'ready'
      ? posts.items.flatMap((item) =>
          item.kind === 'quotation' || item.thread.nativeCard?.author === null ? [] : [item.thread.authorId],
        )
      : [];
  const authors = await readPageAuthors(client, ids, signal);
  return {
    feed: posts,
    ...(realmPlace ?? {
      authoring: posts.authoring ? { kind: 'global' as const, id: PAGE_GLOBAL_CONTEXT } : null,
    }),
    ...(directory ? { realms: directory } : {}),
    authors,
    now: new Date().toISOString(),
  };
}
