import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { readPageAuthors, type PageAuthors } from '../../identity/read';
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
  realm?: string | undefined;
  communityCursor?: string | undefined;
  realmsCursor?: string | undefined;
};

type Window<T> = { state: 'ready'; items: T[]; next: string | null } | { state: 'expired' | 'unavailable' };

export type DiscussionThread = {
  kind: 'discussion' | 'review' | 'question';
  thread: CommunityThread;
  place: CommunityDisplayContext['place'];
};
export type DiscussionQuotation = {
  kind: 'quotation';
  id: string;
  label: string | null;
};

export type DiscussionItem = DiscussionThread | DiscussionQuotation;
export type DiscussionRealm = { id: string; title: string; official: boolean; includeInFeed: boolean };

export type SubjectDiscussionRead = {
  feed: Window<DiscussionItem>;
  authoring: CommunityDisplayContext['place'] | null;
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
  { id, view, realm, communityCursor, realmsCursor }: SubjectDiscussionVisit,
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
      const response = await endpoint.community.get({
        ...options,
        query: {
          kind: view === 'questions' ? 'question' : 'all',
          limit: String(COMMUNITY_PAGE_LIMIT),
          ...(communityCursor ? { cursor: communityCursor } : {}),
        },
      });
      signal?.throwIfAborted();
      if (!response.data) return failure(response.status, !!communityCursor);
      const { entries, next, entry } = response.data;
      if (!validNext(next) || entries.length > COMMUNITY_PAGE_LIMIT) return { state: 'unavailable' };
      const observed = new Set<string>();
      const items: DiscussionItem[] = [];
      for (const row of entries) {
        if (row.kind === 'quotation') {
          if (view === 'questions' || !idPattern.test(row.id) || observed.has(`quotation:${row.id}`)) continue;
          observed.add(`quotation:${row.id}`);
          items.push({ kind: 'quotation', id: row.id, label: row.label });
          continue;
        }
        if (view === 'questions' && row.kind !== 'question') continue;
        const projected = projectCommunityFeedThread(row.thread, row.context, id, row.kind, !!authorization);
        if (!projected || observed.has(`thread:${projected.thread.id}`)) continue;
        observed.add(`thread:${projected.thread.id}`);
        items.push({ kind: row.kind, ...projected });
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
  const publication = async (): Promise<CommunityDisplayContext['place'] | null> => {
    if (!realm) return null;
    try {
      const response = await endpoint.threads.get({
        ...options,
        query: { place: realm, kind: 'discussion', limit: '1' },
      });
      signal?.throwIfAborted();
      const place = response.data?.context.place;
      return place?.kind === 'realm' && place.id === realm && subjectFeedCanPublish(response.data?.entry, id, realm)
        ? place
        : null;
    } catch {
      signal?.throwIfAborted();
      return null;
    }
  };
  const [posts, directory, realmPlace] = await Promise.all([
    feed(),
    view === 'discussion' ? realms() : undefined,
    realm ? publication() : undefined,
  ]);
  const ids =
    posts.state === 'ready'
      ? posts.items.flatMap((item) =>
          item.kind === 'quotation' || item.thread.nativeCard?.author === null ? [] : [item.thread.authorId],
        )
      : [];
  const authors = await readPageAuthors(client, ids, signal);
  const authoring = realm
    ? (realmPlace ?? null)
    : posts.authoring
      ? { kind: 'global' as const, id: PAGE_GLOBAL_CONTEXT }
      : null;
  return {
    feed: posts,
    authoring,
    ...(directory ? { realms: directory } : {}),
    authors,
    now: new Date().toISOString(),
  };
}
