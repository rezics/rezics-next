import { expect, test } from 'bun:test';
import { fromPlainText, type DocumentNode } from '@rezics/document';
import { postContextPresentation } from '../../src/content/author-item-context.ts';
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

test('a concealed image or spoiler in an omitted footnote still gates the whole reply preview', () => {
  const paragraph = { type: 'paragraph', content: [{ type: 'text', text: 'A'.repeat(170) }] };
  for (const node of [
    { type: 'image', attrs: { src: 'hidden', conceal: true } },
    {
      type: 'footnoteDefinition',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ending', marks: [{ type: 'spoiler' }] }] }],
    },
  ]) {
    const result = postContextPresentation(entry('post', ['hidden'], [paragraph, node]));
    expect(result).toMatchObject({ spoiler: true, excerpt: 'A'.repeat(160) });
  }
});

test('opening and reply choose only their current attached photos in visible document order, once per page', async () => {
  const opening = entry(
    'opening',
    ['A', 'B', 'C', 'F', 'decoration', 'quote', 'audio', 'hidden'],
    [
      { type: 'image', attrs: { src: 'A', alt: '' } },
      { type: 'blockquote', content: [photo('quote'), photo('A')] },
      photo('B'),
      { type: 'paragraph', content: [{ type: 'text', text: 'The second day' }] },
      photo('D'),
      photo('A'),
      { ...photo('C'), marks: [{ type: 'spoiler' }] },
      { type: 'image', attrs: { src: 'hidden', conceal: true, alt: 'Hidden' } },
      { type: 'image', attrs: { src: 'decoration', alt: '' } },
      { type: 'media', attrs: { src: 'audio', kind: 'audio' } },
      photo('A'),
    ],
  );
  const reply = entry('reply', ['E'], [photo('E')]);
  const pinned = { ...entry('opening', ['P'], [photo('P')]), revisionId: 'pinned-rev' };
  const calls: string[][] = [];
  const results = await readFeedPostPhotos([opening, opening, reply, pinned], async (ids) => {
    calls.push([...ids]);
    return { images: ['E', 'A', 'P', 'F', 'B'].map((id) => image(id, 'thread')) };
  });
  expect(calls).toEqual([['B', 'E', 'P', 'A', 'F']]);
  expect(results.get('opening-rev')?.map((p) => [p.image.id, p.alt])).toEqual([
    ['B', 'Caption B'],
    ['A', 'Caption A'],
    ['F', ''],
  ]);
  expect(results.get('reply-rev')?.[0]?.image.id).toBe('E');
  expect(results.get('pinned-rev')?.[0]?.alt).toBe('Caption P');
});

test('two adjacent 20-photo posts share bounded reads and keep their full, independent order', async () => {
  const posts = ['opening', 'reply'].map((name) => {
    const ids = Array.from({ length: 20 }, (_, i) => name + i);
    return entry(name, ids, ids.map(photo));
  });
  const calls: string[][] = [];
  const result = await readFeedPostPhotos(posts, async (ids) => {
    calls.push([...ids]);
    return { images: ids.toReversed().map((id) => image(id, 'thread')) };
  });
  expect(calls.map((batch) => batch.length)).toEqual([32, 8]);
  for (const post of posts) {
    expect(calls[0]).toContain(post.mediaIds[0]!);
    expect(result.get(post.revisionId)?.map(({ image }) => image.id)).toEqual(post.mediaIds);
  }
});

test('optional failures, ambiguous or foreign media never replace or suppress admitted siblings', async () => {
  const post = entry('post', ['A', 'B', 'C', 'D'], []);
  const result = await readFeedPostPhotos([post], async () => ({
    images: [image('B', 'other'), image('C', 'thread'), image('C', 'thread'), image('A', 'thread')],
  }));
  expect(result.get(post.revisionId)?.map(({ image }) => image.id)).toEqual(['A']);
  expect(
    (
      await readFeedPostPhotos([post], async () => {
        throw Error('unavailable');
      })
    ).size,
  ).toBe(0);
});

test('blank and oversized posts make no reads', async () => {
  let calls = 0;
  const ids = Array.from({ length: 33 }, (_, i) => String(i));
  const empty = await readFeedPostPhotos([entry('empty', [], []), entry('overflow', ids, ids.map(photo))], async () => {
    calls++;
    return { images: [] };
  });
  expect(calls).toBe(0);
  expect(empty.size).toBe(0);
});
