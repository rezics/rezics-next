import { test, expect } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { mergePages, preset, type FeedDefinition, type FeedSource } from './model';
import { FeedAccessChanged, readFeedPage } from './read';
import { firstPosition } from './feed-trail';
import { activityGroups, appendActivity, prependActivity, windowSize, type Reading } from './reading';

const id = (n: number) => '019344aa-bbbb-7ccc-8ddd-' + String(n).padStart(12, '0');

function reader(respond: (url: URL) => unknown) {
  const client = createKernelClient('https://kernel.test', {
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const result = respond(new URL(request.url));
        return result instanceof Response ? result : Response.json(result);
      },
      { preconnect() {} },
    ),
  });
  return {
    client,
    publicClient: client,
    locale: 'en',
    authorization: 'Bearer viewer',
    signal: new AbortController().signal,
  };
}

test('Channels keeps the exhausted actor cursor closed across three organization pages', async () => {
  let actors = 0;
  const input = reader((url) => {
    const kind = url.searchParams.get('accountKind');
    const actor = kind === 'actor';
    if (actor) actors++;
    const index = actor ? 1 : Number(url.searchParams.get('cursor') ?? 2);
    return {
      follows: [
        {
          state: 'following',
          targetType: 'subject',
          targetId: id(index),
          target: { id: id(index + 10), kind, displayName: 'Channel ' + index },
        },
      ],
      next: actor || index === 4 ? null : String(index + 1),
    };
  });
  const feed = preset('channels');
  const first = await readFeedPage(input, feed, {}, true);
  const second = await readFeedPage(input, feed, first.next!, true);
  const last = await readFeedPage(input, feed, second.next!, true);
  expect(actors).toBe(1);
  expect(last.next).toBeNull();
  expect(mergePages([first, second, last]).sources.map((source) => source.accountId)).toEqual([11, 12, 13, 14].map(id));
});

test('a Collection selects authors independently of followed books and never extends the book scope', async () => {
  const book = { id: id(1), type: 'schema:Book', label: 'Book' };
  const author = { id: id(2), type: 'schema:Person', label: 'Author' };
  const input = reader((url) => {
    if (url.pathname === '/v1/follows')
      return {
        follows: [book, { ...author, id: id(4) }].map((target) => ({
          target,
          state: 'following',
          targetType: 'subject',
          targetId: target.id,
        })),
        next: null,
      };
    if (url.pathname === '/v1/collections/' + id(5) + '/members')
      return {
        members: [author, author, { ...book, id: id(6) }].map((subject) => ({ subject, subjectId: subject.id })),
        next: null,
      };
    if (url.pathname === '/v1/accounts') return { accounts: [] };
    if (url.pathname === '/v1/collections/' + id(7) + '/members') return new Response(null, { status: 404 });
    throw new Error('Unexpected source');
  });
  const feed: FeedDefinition = {
    ...preset('books'),
    sources: ['books', 'authors'],
    collectionId: id(5),
    collectionSources: ['authors'],
  };
  const result = await readFeedPage(input, feed, {}, true);
  expect(result.partial).toBe(false);
  expect(result.sources.map((source) => source.id)).toEqual([book.id, author.id]);
  expect(result.sources.map((source) => source.roles)).toEqual([['books'], ['authors']]);
  expect(result.sources.map((source) => source.via)).toEqual([['following'], ['collection']]);
  const missing = await readFeedPage(input, { ...feed, collectionId: id(7) }, {}, true);
  expect(missing.partial).toBe(true);
  expect(missing.sources.map((source) => source.id)).toEqual([book.id]);
  // On a continuation the same refusal must also retire the previously admitted members.
  await expect(
    readFeedPage(input, { ...feed, collectionId: id(7) }, { follows: 'more', members: 'more' }, true),
  ).rejects.toBeInstanceOf(FeedAccessChanged);
});

test('overlapping sources add one activity and later pages can introduce a newer event', () => {
  const source: FeedSource = {
    kind: 'subject',
    id: id(1),
    title: 'River crossing',
    href: '/en/subjects/' + id(1) + '/river-crossing',
  };
  const author: FeedSource = { kind: 'subject', id: id(2), title: 'Lee', href: '/en/subjects/' + id(2) + '/lee' };
  const release = {
    source,
    id: 'release:' + source.id,
    title: source.title,
    event: 'releases' as const,
    href: source.href,
    at: '2025-04-01',
  };
  const chapter = {
    source,
    id: 'chapter:' + id(3),
    title: 'The docks',
    event: 'updates' as const,
    href: '/en/books/' + id(3) + '/read',
    at: '2025-04-04T00:00:00Z',
  };
  const first = {
    sources: [source],
    entries: [release],
    next: { members: 'next' },
    partial: false,
    position: firstPosition(),
  };
  const second = {
    sources: [author],
    entries: [{ ...release, source: author }, chapter],
    next: null,
    partial: true,
    position: firstPosition(),
  };
  const view = mergePages([first, second]);
  expect(view.entries).toEqual([chapter, { ...release, also: [author] }]);
  const again = mergePages([
    { ...view, next: null },
    { ...view, next: null },
  ]);
  expect(again.entries).toEqual(view.entries);
  expect(view.partial).toBe(true);

  let reading: Reading = appendActivity({ pages: [first] }, second);
  const groups = () => activityGroups(reading, 'new', 'en').map((group) => group.items);
  expect(groups()).toEqual([[{ ...release, also: [author] }], [chapter]]);
  // Removing the original batch must not move the same release into the reader's path again.
  const empty = { ...second, entries: [], partial: false };
  for (let i = 0; i < windowSize - 1; i++) reading = appendActivity(reading, empty);
  expect(groups()).toHaveLength(windowSize);
  expect(groups().flat()).toEqual([chapter]);
  expect(appendActivity(reading, empty).omitted).toEqual([]);
  // Reverse scrolling restores the earlier occurrence and its current, re-admitted paths exactly once.
  reading = prependActivity(reading, first);
  expect(groups()).toHaveLength(windowSize);
  expect(groups().flat()).toEqual([{ ...release, also: [author] }, chapter]);
});
