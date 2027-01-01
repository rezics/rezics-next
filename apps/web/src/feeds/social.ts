import type { KernelClient, PublicationThreadsResponse } from '@rezics/client';
import { checkDocument } from '@rezics/document';
import { realmPlace } from '../community/realm-community/discussion-address';
import { documentExcerpt } from '../features/pages/document-excerpt';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { isPublicationScopeId } from '../threads/publication-scope';
import { threadLocation } from '../threads/thread-href';
import { issuePassage, searchable, type PassagePlace } from './issue-passage';
import type { DiscussionPublication, FeedDefinition, FeedEntry, FeedSource } from './model';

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
        if (entries.length > limit) throw new Error('Oversize discussion page');
        const designations = new Map<string, Promise<boolean>>();
        function official(realmId: string) {
          let lookup = designations.get(realmId);
          if (!lookup) {
            lookup = client
              .subjects({ id })
              ['community-realms'].get({ query: { realmId }, fetch })
              .then((result) => {
                const [realm] = result.data?.realms ?? [];
                return result.status === 200 && realm?.id === realmId && realm.official === true;
              });
            designations.set(realmId, lookup);
          }
          return lookup;
        }
        const items: FeedEntry[] = [];
        for (const row of entries) {
          if (
            row.kind !== 'discussion' ||
            row.context.subject.id !== id ||
            row.context.place.id !== row.thread.placeId ||
            row.thread.kind !== 'discussion' ||
            row.thread.firstPost.availability !== 'available'
          )
            continue;
          const [item] = opening(locale, row.thread, 'discussions', row.publishedAt);
          if (!item) continue;
          const place = row.context.place;
          const author = row.thread.card?.authors?.openingPost;
          const identity = author?.state === 'current' ? author.identity : undefined;
          const authorName = identity?.handle ? '@' + identity.handle : identity?.displayName;
          const publication: DiscussionPublication = {
            place: place.kind === 'realm' ? place.title : m.review_rating_global({}, { locale: locale as Locale }),
            ...(place.kind === 'realm' ? { realmId: place.id } : {}),
            ...(authorName ? { author: authorName } : {}),
            ...(row.thread.firstPost.publishedByDelegate ? { delegated: true } : {}),
          };
          // A designated place may also host player conversations. Only a manager's approval
          // of the direct Subject link on this exact opening attests the current text.
          if (
            place.kind === 'realm' &&
            realmPlace(place.id) &&
            (row.source === 'direct' || row.source === 'both') &&
            row.thread.firstPost.revisionId
          ) {
            try {
              const realmId = place.id;
              if (await official(realmId)) {
                const result = await client.realms({ realmId }).discussionClassifications.get({
                  query: { threadId: row.thread.id },
                  fetch,
                });
                const evidence = result.data;
                const thread = evidence?.thread;
                if (
                  result.status === 200 &&
                  evidence?.realmId === realmId &&
                  thread?.id === row.thread.id &&
                  thread.boardId === row.thread.boardId &&
                  thread.openingRevisionId === row.thread.firstPost.revisionId
                ) {
                  for (const field of evidence.fields) {
                    if (field.source !== 'approval') continue;
                    const option = field.options.find(
                      (choice) => choice.subjectId === id && thread.choices.includes(choice.id),
                    );
                    if (!option) continue;
                    publication.approved = { field: field.name, choice: option.id };
                    break;
                  }
                }
              }
            } catch {
              signal.throwIfAborted();
              // Optional evidence may disappear while the ordinary discussion remains readable.
            }
          }
          items.push({ ...item, publication });
        }
        return items;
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

// A subscription can outlive the author view or the saved opening. Neither ID is evidence of authorship.
export async function readAuthorUpdates(
  client: KernelClient,
  accountId: string,
  locale: string,
  selection: { threadId: string } | { order: 'newest' | 'oldest'; cursor: string | null },
  signal: AbortSignal,
  search?: { phrase: string; places?: PassagePlace[] } | { titleOnly: true },
) {
  const fetch = { signal, cache: 'no-store', redirect: 'manual' } as const;
  const pattern = search && 'phrase' in search ? new RegExp(RegExp.escape(searchable(search.phrase)), 'iu') : null;
  function issue(row: Thread) {
    const post = row.firstPost;
    if (row.kind !== 'discussion' || row.authorId !== accountId || post.availability !== 'available') return [];
    // Keep nonmatches for cursor validation and exact star resolution. Only admitted openings reach search.
    return opening(locale, row, 'posts', row.createdAt).map(({ title, href, at, detail }) => {
      const revisionId = post.revisionId;
      const place = search && 'phrase' in search ? search.places?.find((p) => p.threadId === row.id) : undefined;
      const changed = !!place && place.revisionId !== revisionId;
      const preview = search
        ? issuePassage(row.firstPost.body, pattern, changed ? 1 : place?.position)
        : { detail: detail ?? '', excerpt: null };
      return {
        threadId: row.id,
        title,
        href,
        at,
        ...preview,
        revisionId,
        changed,
        matches: !pattern || !!preview.excerpt || pattern.test(searchable(row.title ?? '')),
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
