import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import type { FeedDefinition, FeedSource } from './model';
import { acceptsSocial, readSocialEntries } from './social';

const id = (n: number) => `019344aa-bbbb-7ccc-8ddd-${String(n).padStart(12, '0')}`;
const accountId = id(1);
const channel = { kind: 'subject', id: id(2), accountId, title: 'Lee', href: '/en/@lee' } satisfies FeedSource;
const posts: FeedDefinition = {
  id: 'channels',
  title: 'Channels',
  sources: ['channels'],
  events: ['posts'],
  pinned: true,
};
const signal = new AbortController().signal;
const fields = {
  authorId: accountId,
  boardId: id(3),
  placeId: id(4),
  availability: 'available',
  visibility: 'published',
  createdAt: '2026-11-01T01:00:00Z',
};
const thread = {
  ...fields,
  id: id(5),
  kind: 'discussion',
  title: 'First reading',
  publishedAt: '2026-11-02T01:00:00Z',
  firstPost: { ...fields, id: id(6), threadId: id(5), parentId: null, body: fromPlainText('Notes') },
};

function kernel(respond: (url: URL) => unknown) {
  const reads: URL[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(new Request(input, init).url);
        reads.push(url);
        return Response.json(respond(url));
      },
      { preconnect() {} },
    ),
  });
  return { client, reads };
}

test('a channel uses its account openings, including reviews, and never presents mentions as authored posts', async () => {
  const mention = {
    ...thread,
    id: id(7),
    authorId: id(8),
    subjectIds: [channel.id],
    firstPost: { ...thread.firstPost, id: id(9), threadId: id(7), authorId: id(8) },
  };
  const review = {
    ...thread,
    id: id(10),
    kind: 'review',
    firstPost: { ...thread.firstPost, id: id(11), threadId: id(10) },
  };
  const { client, reads } = kernel((url) => ({
    threads: url.searchParams.get('kind') === 'review' ? [review] : [mention, thread],
    next: 'older',
  }));
  const result = await readSocialEntries(client, channel, posts, 'en', signal);
  expect(result.map((row) => row.id)).toEqual([`thread:${thread.id}`, `thread:${review.id}`]);
  expect(result[0]).toMatchObject({ event: 'posts', at: thread.publishedAt, detail: 'Notes' });
  expect(reads.map((url) => url.pathname)).toEqual(Array(2).fill(`/v1/accounts/${accountId}/threads`));
  expect(acceptsSocial({ ...channel, accountId: '' }, posts)).toBe(false);
});

test('a replies-only channel links directly to the exact authored reply', async () => {
  const reply = {
    ...thread.firstPost,
    id: id(12),
    thread: { id: thread.id, title: thread.title },
    body: fromPlainText('A reply'),
  };
  const { client, reads } = kernel(() => ({
    posts: [reply, { ...reply, id: id(13), authorId: id(14) }],
    next: 'older',
  }));
  const result = await readSocialEntries(client, channel, { ...posts, events: ['replies'] }, 'ja', signal);
  expect(result).toEqual([
    {
      id: `post:${reply.id}`,
      event: 'replies',
      title: thread.title,
      detail: 'A reply',
      at: reply.createdAt,
      href: `/ja/threads/${thread.id}/first-reading?post=${reply.id}#post-${reply.id}`,
    },
  ]);
  expect(reads.map((url) => url.pathname)).toEqual([`/v1/accounts/${accountId}/posts`]);
});

test('a selected Realm opening has the same destination from a Subject and from the pinned board window', async () => {
  const feed: FeedDefinition = { ...posts, sources: ['subjects', 'realms'], events: ['discussions'] };
  const realm = {
    kind: 'realm',
    id: fields.placeId,
    title: 'Readers',
    href: '/en/realms/readers',
  } satisfies FeedSource;
  const context = { subject: { id: channel.id }, place: { kind: 'realm', id: realm.id, title: realm.title } };
  const { client } = kernel((url) => {
    if (url.pathname === `/v1/subjects/${channel.id}/community`)
      return { entries: [{ context, thread, kind: 'discussion', publishedAt: thread.publishedAt }] };
    if (url.pathname === `/v1/publication-places/${realm.id}/threads`)
      return { placeId: realm.id, threads: [], pinnedThreads: [thread] };
    throw new Error('Unexpected social read');
  });
  const fromSubject = await readSocialEntries(client, channel, feed, 'en', signal);
  expect(fromSubject).toHaveLength(1);
  expect(fromSubject[0]).toMatchObject({ event: 'discussions', href: `/en/threads/${thread.id}/first-reading` });
  expect(fromSubject[0]?.publication).toEqual({ place: realm.title, realmId: realm.id });
  expect((await readSocialEntries(client, realm, feed, 'en', signal))[0]?.href).toBe(fromSubject[0]?.href);
});

test('Collection changes use the disclosed update time and leave undated dynamic membership out', async () => {
  const feed: FeedDefinition = { ...posts, id: 'collections', sources: ['collections'], events: ['collections'] };
  const source = {
    kind: 'collection',
    id: id(15),
    title: 'Past title',
    href: `/en/collections/${id(15)}`,
  } satisfies FeedSource;
  const collection = { id: source.id, title: 'Reading list', membershipKind: 'curated', updatedAt: thread.publishedAt };
  const current = kernel(() => ({ collection }));
  expect(await readSocialEntries(current.client, source, feed, 'en', signal)).toEqual([
    {
      id: `collection:${source.id}`,
      event: 'collections',
      title: collection.title,
      href: source.href,
      at: collection.updatedAt,
    },
  ]);
  const dynamic = kernel(() => ({ collection: { id: source.id, membershipKind: 'dynamic', title: source.title } }));
  expect(await readSocialEntries(dynamic.client, source, feed, 'en', signal)).toEqual([]);
});

test('a hidden review list does not remove the same channel’s visible posts', async () => {
  const { client } = kernel((url) => (url.searchParams.get('kind') === 'review' ? null : { threads: [thread] }));
  let partial = false;
  const result = await readSocialEntries(client, channel, posts, 'en', signal, () => {
    partial = true;
  });
  expect(partial).toBe(true);
  expect(result.map((row) => row.id)).toEqual(['thread:' + thread.id]);
});

test('an official game announcement needs live adoption and approval of this exact opening', async () => {
  let designated = true;
  const feed: FeedDefinition = { ...posts, sources: ['subjects'], events: ['discussions'] };
  const realmId = fields.placeId;
  const place = { kind: 'realm', id: realmId, title: 'Harbour' };
  const revisionId = id(55);
  const entry = (number: number) => ({
    kind: 'discussion',
    source: 'direct',
    publishedAt: thread.publishedAt,
    context: { subject: { id: channel.id }, place },
    thread: {
      ...thread,
      id: id(number),
      firstPost: { ...thread.firstPost, id: id(number + 1), threadId: id(number), revisionId },
      card: { authors: { openingPost: { state: 'current', identity: { handle: 'lee' } } } },
    },
  });
  const { client } = kernel((url) => {
    if (url.pathname.endsWith('/community')) return { entries: [entry(10), entry(20)] };
    if (url.pathname.endsWith('/community-realms')) return { realms: [{ ...place, official: designated }] };
    const threadId = url.searchParams.get('threadId');
    return {
      realmId,
      thread: {
        id: threadId, boardId: fields.boardId, choices: [id(58)],
        openingRevisionId: threadId === id(10) ? revisionId : id(54),
      },
      fields: [{ name: 'Patch notes', source: 'approval', options: [{ id: id(58), subjectId: channel.id }] }],
    };
  });
  const read = () => readSocialEntries(client, channel, feed, 'en', signal);
  expect((await read()).map((row) => row.publication?.approved?.field)).toEqual(['Patch notes', undefined]);
  designated = false;
  expect((await read()).map((row) => row.publication)).toEqual(
    Array(2).fill({ author: '@lee', place: 'Harbour', realmId }),
  );
});
