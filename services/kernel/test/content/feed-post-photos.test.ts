import { expect, test } from 'bun:test';
import { fromPlainText, type DocumentNode } from '@rezics/document';
import { readFeedPostPhotos } from '../../src/content/feed-post-photos.ts';
import type { PostEntry } from '../../src/content/reads.ts';
import type { DocumentImagePresentation } from '../../src/content/media-presentation.ts';

function entry(id: string, mediaIds: string[], nodes: DocumentNode[]) {
  const body = fromPlainText('');
  return {
    availability: 'available',
    id,
    threadId: 'thread',
    revisionId: id + '-rev',
    route: 1,
    authorId: 'author',
    parentId: null,
    licence: 'CC0-1.0',
    subjectIds: [],
    boardId: 'publication-policy',
    visibility: 'published',
    securityRevision: '1',
    createdAt: '2026-01-02T03:04:05.000Z',
    revisedAt: null,
    sha256: 'a'.repeat(64),
    voteCitation: null,
    mediaIds,
    body: { ...body, doc: { type: 'doc', content: nodes } },
  } satisfies PostEntry;
}
const photo = (id: string): DocumentNode => ({ type: 'image', attrs: { src: id, alt: 'Caption ' + id } });
const image = (id: string, containerId: string): DocumentImagePresentation => ({
  id,
  containerId,
  width: 320,
  height: 240,
  digest: 'a'.repeat(64),
  variants: [{ format: 'webp', width: 320, height: 240 }],
  focalPoint: null,
  placeholder: null,
  credit: null,
});

test('opening and reply choose only their current attached photos in visible document order, once per page', async () => {
  const opening = entry(
    'opening',
    ['A', 'B', 'C', 'F'],
    [photo('B'), photo('D'), photo('A'), { ...photo('C'), marks: [{ type: 'spoiler' }] }, photo('A')],
  );
  const reply = entry('reply', ['E'], [photo('E')]);
  let calls = 0;
  const results = await readFeedPostPhotos([opening, opening, reply], async (ids) => {
    calls++;
    expect(ids).toEqual(['B', 'A', 'F', 'E']);
    return { images: [image('E', 'thread'), image('A', 'thread'), image('F', 'thread'), image('B', 'thread')] };
  });
  expect(calls).toBe(1);
  expect(results.get('opening-rev')?.map((p) => [p.image.id, p.alt])).toEqual([
    ['B', 'Caption B'],
    ['A', 'Caption A'],
    ['F', ''],
  ]);
  expect(results.get('reply-rev')?.[0]?.image.id).toBe('E');
});

test('unavailable, duplicate and foreign-thread media leave a text card, and blank pages make no reads', async () => {
  const post = entry('post', ['A', 'B'], [photo('A'), photo('B')]);
  for (const images of [
    [image('A', 'thread')],
    [image('A', 'thread'), image('B', 'other')],
    [image('A', 'thread'), image('A', 'thread')],
  ]) {
    expect((await readFeedPostPhotos([post], async () => ({ images }))).size).toBe(0);
  }
  expect(
    (
      await readFeedPostPhotos([post], async () => {
        throw Error('unavailable');
      })
    ).size,
  ).toBe(0);
  let calls = 0;
  const ids = Array.from({ length: 33 }, (_, i) => String(i));
  const empty = await readFeedPostPhotos([entry('empty', [], []), entry('overflow', ids, ids.map(photo))], async () => {
    calls++;
    return { images: [] };
  });
  expect(calls).toBe(0);
  expect(empty.size).toBe(0);
});
