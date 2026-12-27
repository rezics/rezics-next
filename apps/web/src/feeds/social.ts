import type { KernelClient, PublicationThreadsResponse } from '@rezics/client';
import { checkDocument } from '@rezics/document';
import { realmPlace } from '../community/realm-community/discussion-address';
import { documentExcerpt, publicPostText } from '../features/pages/document-excerpt';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { isPublicationScopeId } from '../threads/publication-scope';
import { threadLocation } from '../threads/thread-href';
import type { FeedDefinition, FeedEntry, FeedSource } from './model';

const limit = 5;
type Thread = PublicationThreadsResponse['threads'][number];
type SocialRead =
  | { kind: 'discussion' | 'review' | 'reply'; accountId: string }
  | { kind: 'realm' | 'subject' | 'collection' };

function socialReads(source: FeedSource, { sources, events }: FeedDefinition): SocialRead[] {
  const reads: SocialRead[] = [];
  if (source.kind === 'collection' && sources.includes('collections') && events.includes('collections'))
    reads.push({ kind: 'collection' });
  if (events.includes('discussions')) {
    if (source.kind === 'realm' && sources.includes('realms') && realmPlace(source.id)) reads.push({ kind: 'realm' });
    if (source.kind === 'subject' && sources.includes('subjects')) reads.push({ kind: 'subject' });
  }
  const { accountId } = source;
  if (source.kind === 'subject' && accountId && sources.includes('channels')) {
    if (events.includes('posts')) reads.push({ kind: 'discussion', accountId }, { kind: 'review', accountId });
    if (events.includes('replies')) reads.push({ kind: 'reply', accountId });
  }
  return reads;
}

export function acceptsSocial(source: FeedSource, feed: FeedDefinition): boolean {
  return socialReads(source, feed).length > 0;
}

function visible(visibility: string) {
  return visibility === 'published' || visibility === 'protected';
}

function contribution(
  locale: string,
  thread: Pick<Thread, 'id' | 'title'>,
  post: Thread['firstPost'],
  event: 'posts' | 'replies' | 'discussions',
  at: string,
): FeedEntry[] {
  if (
    post.availability !== 'available' ||
    !visible(post.visibility) ||
    !isPublicationScopeId(thread.id) ||
    !isPublicationScopeId(post.id) ||
    post.threadId !== thread.id ||
    !Number.isFinite(Date.parse(at))
  )
    return [];
  const reply = event === 'replies';
  const detail = checkDocument(post.body) ? documentExcerpt(post.body, 160).text : '';
  return [
    {
      id: reply ? `post:${post.id}` : `thread:${thread.id}`,
      event,
      title: thread.title?.trim() || m.threads_untitled({}, { locale: locale as Locale }),
      href: threadLocation(locale, thread, undefined, reply ? post.id : undefined),
      at,
      ...(detail ? { detail } : {}),
    },
  ];
}

function opening(locale: string, row: Thread, event: 'posts' | 'discussions', at = row.publishedAt ?? row.createdAt) {
  const post = row.firstPost;
  if (
    row.availability !== 'available' ||
    !visible(row.visibility) ||
    post.availability !== 'available' ||
    post.authorId !== row.authorId ||
    post.boardId !== row.boardId ||
    post.parentId !== null
  )
    return [];
  return contribution(locale, row, post, event, at);
}

function page<T>({ status, error, data }: { status: number; error: unknown; data: T | null }): T {
  if (status !== 200 || error || !data) throw new Error('Social activity unavailable');
  return data;
}

/** One native window per selected list. The author endpoints separate openings from replies. */
export async function readSocialEntries(
  client: KernelClient,
  source: FeedSource,
  feed: FeedDefinition,
  locale: string,
  signal: AbortSignal,
  onPartial?: () => void,
): Promise<FeedEntry[]> {
  signal.throwIfAborted();
  const fetch = { cache: 'no-store', redirect: 'manual', signal } as const;
  const { id } = source;

  async function read(target: SocialRead): Promise<FeedEntry[]> {
    const { kind } = target;
    switch (kind) {
      case 'discussion':
      case 'review': {
        const account = client.accounts({ accountId: target.accountId });
        const { threads } = page(await account.threads.get({ query: { kind, limit: String(limit) }, fetch }));
        return threads.flatMap((row) =>
          row.kind === kind && row.authorId === target.accountId ? opening(locale, row, 'posts') : [],
        );
      }
      case 'reply': {
        const account = client.accounts({ accountId: target.accountId });
        const { posts } = page(await account.posts.get({ query: { limit: String(limit) }, fetch }));
        return posts.flatMap((post) =>
          post.authorId === target.accountId ? contribution(locale, post.thread, post, 'replies', post.createdAt) : [],
        );
      }
      case 'subject': {
        const query = { kind: 'discussion', limit: String(limit) } as const;
        const { entries } = page(await client.subjects({ id }).community.get({ query, fetch }));
        return entries.flatMap((row) =>
          row.kind === 'discussion' &&
          row.context.subject.id === id &&
          row.context.place.id === row.thread.placeId &&
          row.thread.kind === 'discussion'
            ? opening(locale, row.thread, 'discussions', row.publishedAt)
            : [],
        );
      }
      case 'realm': {
        const query = { kind: 'discussion', sort: 'newest', limit } as const;
        const place = client['publication-places']({ placeId: id });
        const result = page(await place.threads.get({ query, fetch }));
        if (result.placeId !== id) throw new Error('Mismatched Realm');
        // The board excludes pinned threads from its ordinary window.
        return [...result.threads, ...result.pinnedThreads].flatMap((row) =>
          row.placeId === id && row.kind === 'discussion' ? opening(locale, row, 'discussions') : [],
        );
      }
      case 'collection': {
        const endpoint = client.collections({ collectionId: id });
        const { collection } = page(await endpoint.get({ query: { view: 'BASIC' }, fetch }));
        if (collection.id !== id) throw new Error('Mismatched Collection');
        // Dynamic membership has no disclosed change timestamp.
        if (collection.membershipKind !== 'curated' || !Number.isFinite(Date.parse(collection.updatedAt))) return [];
        return [
          {
            id: `collection:${id}`,
            event: 'collections',
            title: collection.title,
            href: source.href,
            at: collection.updatedAt,
          },
        ];
      }
    }
  }

  // Review and discussion visibility are independent, including for the same author.
  const pages = await Promise.all(
    socialReads(source, feed).map(async (target) => {
      try {
        return await read(target);
      } catch (error) {
        if (!onPartial) throw error;
        onPartial();
        return [];
      }
    }),
  );
  signal.throwIfAborted();
  return [...new Map(pages.flat().map((entry) => [entry.id, entry])).values()];
}

function searchable(text: string) {
  return text.normalize('NFC').replace(/\s+/gu, ' ');
}

function passage(post: Thread['firstPost'], pattern: RegExp) {
  const text = searchable(publicPostText(post));
  const hit = pattern.exec(text);
  if (!hit) return null;
  let start = Math.max(0, hit.index - 48);
  if (start && text[start - 1] !== ' ') {
    const space = text.slice(start, start + 12).indexOf(' ');
    if (space >= 0) start += space + 1;
  }
  const end = hit.index + hit[0].length;
  return {
    before: (start ? '…' : '') + text.slice(start, hit.index).replace(/^[\uDC00-\uDFFF]/u, ''),
    match: hit[0],
    after: text.slice(end, end + 64).replace(/[\uD800-\uDBFF]$/u, '') + (end + 64 < text.length ? '…' : ''),
  };
}

// A subscription can outlive the author view or the saved opening. Neither ID is evidence of authorship.
export async function readAuthorUpdates(
  client: KernelClient,
  accountId: string,
  locale: string,
  selection: { threadId: string } | { order: 'newest' | 'oldest'; cursor: string | null },
  signal: AbortSignal,
  phrase?: string,
) {
  const fetch = { signal, cache: 'no-store', redirect: 'manual' } as const;
  const pattern = phrase ? new RegExp(RegExp.escape(searchable(phrase)), 'iu') : null;
  function issue(row: Thread) {
    if (row.kind !== 'discussion' || row.authorId !== accountId) return [];
    // Keep nonmatches for cursor validation and exact star resolution. Only admitted openings reach search.
    return opening(locale, row, 'posts', row.createdAt).map(({ title, href, at, detail }) => {
      const excerpt = pattern && passage(row.firstPost, pattern);
      return {
        threadId: row.id,
        title,
        href,
        at,
        detail: detail ?? '',
        excerpt,
        matches: !pattern || !!excerpt || pattern.test(searchable(row.title ?? '')),
      };
    });
  }
  if ('threadId' in selection) {
    const result = await client.threads({ id: selection.threadId }).get({ fetch });
    if ([401, 403, 404, 410].includes(result.status)) return null;
    const { thread } = page(result);
    return { items: thread.id === selection.threadId ? issue(thread) : [], next: null };
  }
  const { order, cursor } = selection;
  const result = await client.accounts({ accountId }).threads.get({
    query: { kind: 'discussion', order, limit: String(limit), ...(cursor ? { cursor } : {}) },
    fetch,
  });
  if (result.status === 400 && cursor) return 'expired' as const;
  if ([401, 403, 404, 410].includes(result.status)) return null;
  const { threads, next } = page(result);
  if (threads.length > limit || (next !== null && (!next || next.length > 4096)))
    throw new Error('Invalid author page');
  return { items: threads.flatMap(issue), next };
}
