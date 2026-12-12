import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import type { DocumentNode } from '@rezics/document';
import { renderToStaticMarkup } from 'react-dom/server';
import { interfaceRealmHome, participationAccountId } from '../src/kernel/fake/realm-home-interface';
import { presentRealmBoardRecent } from '../src/community/realm-community/recent';
import { receiveBoardPinAdvice } from '../src/threads/board-pins/advice';
import type { ReadingPage } from '../src/threads/thread-page';
import { loadThreadPage } from '../src/threads/thread-page';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import { documentImagesForPost } from '../src/threads/document-media-read';
import { threadLocation } from '../src/threads/thread-href';
import { ThreadReviewContext } from '../src/threads/thread-review-context';

const mediaId = '99999999-9999-4999-8999-999999999999';
const questionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const subjectId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function readingFor(thread: ReadingPage['thread']) {
  const opening = thread.firstPost;
  if (opening.availability !== 'available') throw new Error('Expected an available opening.');
  const mention: DocumentNode = {
    type: 'paragraph',
    content: [{ type: 'mention', attrs: { accountId: opening.authorId } }],
  };
  const body = {
    ...opening.body,
    doc: { ...opening.body.doc, content: [...(opening.body.doc.content ?? []), mention] },
  };
  const firstPost = {
    ...opening,
    mediaIds: [mediaId],
    body: {
      ...body,
      doc: {
        ...body.doc,
        content: [...body.doc.content!, { type: 'image', attrs: { src: mediaId, alt: 'Optional image' } }],
      },
    },
  };
  const image = {
    id: mediaId,
    containerId: thread.id,
    digest: 'a'.repeat(64),
    width: 640,
    height: 480,
    variants: [{ format: 'webp' as const, width: 640, height: 480 }],
    placeholder: null,
    focalPoint: null,
    credit: {
      rightsHolder: 'Ada',
      via: { name: 'Ada', url: 'https://example.test/ada' },
      license: 'CC-BY-4.0',
      obligations: ['cc:Attribution' as const],
    },
  };
  const page = authoredReadingPage(
    { ...thread, kind: 'review', subjectIds: [subjectId], firstPost },
    [],
    [{ id: opening.authorId, displayName: 'Disclosed author', handle: 'disclosed-author', avatar: null }],
  );
  page.mentions = {
    state: 'current',
    retryable: false,
    overflow: false,
    sources: [
      {
        postId: opening.id,
        threadId: thread.id,
        revisionId: opening.revisionId,
        sha256: opening.sha256,
        pageIndex: 0,
        references: [opening.authorId],
        overflow: false,
      },
    ],
    identities: [
      { id: opening.authorId, state: 'active', handle: 'disclosed-author' },
      { id: opening.authorId, state: 'concealed' },
    ],
  };
  page.documentMedia = {
    state: 'available',
    documents: [
      {
        postId: opening.id,
        threadId: thread.id,
        revisionId: opening.revisionId,
        sha256: opening.sha256,
        state: 'available',
        images: [
          { id: mediaId, state: 'unavailable' },
          { id: mediaId, state: 'available', presentation: image },
        ],
      },
    ],
  };
  page.conversationActivity = {
    state: 'current',
    cohort: 'public',
    count: { kind: 'exact', value: 0 },
    lastActivityAt: null,
  };
  page.reviewContext = {
    source: { threadId: thread.id, postId: opening.id, revisionId: opening.revisionId },
    target: {
      state: 'available',
      subject: { id: subjectId, kind: 'visualNovel', label: { value: 'Reviewed work', language: 'en' } },
    },
    citations: {
      state: 'current',
      items: [
        {
          postId: opening.id,
          sourceRevisionId: opening.revisionId,
          citation: {
            state: 'available',
            questionId,
            units: 0,
            voteRevision: 1,
            metadata: { state: 'unavailable' },
          },
        },
      ],
    },
  };
  return { page, image, firstPost };
}

test('pin advice belongs to the selected Realm, reader and current pin revision', () => {
  const { realm, discussions } = interfaceRealmHome(true);
  const boardId = realm.realmId;
  const preview = presentRealmBoardRecent(discussions, boardId);
  if (preview.state !== 'current' || !preview.pinRevision) throw new Error('Expected a versioned Realm preview');
  const viewerId = participationAccountId;
  const selected = preview.threads.map(({ id, sourceRevisionId }) => ({
    threadId: id,
    placeId: boardId,
    sourceRevisionId: sourceRevisionId!,
  }));
  const query = { boardId, viewerId, selected, pinRevision: preview.pinRevision, signal: new AbortController().signal };
  const response = {
    state: 'ready',
    viewer: { kind: 'account', id: viewerId },
    boardId,
    pinRevision: preview.pinRevision,
    management: 'allowed',
    threads: selected.map(({ threadId }) => ({ threadId, pinned: false, actions: ['pin'] })),
  };
  expect(receiveBoardPinAdvice(query, 200, response)).toMatchObject({ state: 'ready', threads: response.threads });
  for (const invalid of [
    { ...response, boardId: crypto.randomUUID() },
    { ...response, viewer: { ...response.viewer, id: crypto.randomUUID() } },
    { ...response, pinRevision: String(Number(preview.pinRevision) + 1) },
    { ...response, threads: response.threads.slice(1) },
  ])
    expect(receiveBoardPinAdvice(query, 200, invalid).state).toBe('unavailable');
});

test('a Realm reading page binds author evidence and images to the selected revision and keeps its return address', async () => {
  const { realm, discussions } = interfaceRealmHome(false);
  if (discussions.state !== 'current') throw new Error('Expected a Realm discussion');
  const { page, image, firstPost } = readingFor(discussions.threads[0]!.thread);
  const { thread } = page;
  const paths: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input) => {
      const url = new URL(new Request(input).url);
      paths.push(url.pathname);
      if (url.pathname.endsWith('/reading-page')) return Response.json(page);
      if (url.pathname === `/v1/realms/${realm.realmId}`) return Response.json({ realm });
      throw new Error(`Unexpected Kernel read: ${url.pathname}`);
    },
  });
  const loaded = await loadThreadPage(
    client,
    new Request(`https://web.test${threadLocation('en', thread)}`),
    {},
    { id: thread.id },
    { sitekey: '', scriptUrl: '' },
    'anonymous',
  );
  expect(paths).toEqual([`/v1/threads/${thread.id}/reading-page`, `/v1/realms/${realm.realmId}`]);
  expect(loaded.realm?.id).toBe(realm.realmId);
  expect(loaded.mentions).toEqual({ [firstPost.authorId]: { handle: 'disclosed-author' } });
  expect(loaded.documentMedia?.kind).toBe('ready');
  expect(documentImagesForPost(loaded.documentMedia, loaded.posts.posts[0]!, 0)).toEqual(new Map([[mediaId, image]]));
  expect(loaded.reviewContext).toEqual(page.reviewContext);
  expect(loaded.conversationActivity).toEqual({
    state: 'current',
    count: { kind: 'exact', value: 0 },
    lastActivityAt: null,
  });
  expect(loaded.posts.posts[0]?.body).toEqual(firstPost.body);

  const origin = `/en/realms/${realm.realmId}/discussions?sort=new&cursor=continued%2Fpage`;
  const href = new URL(threadLocation('en', thread, undefined, firstPost.id, undefined, origin), 'https://web.test');
  expect(href.searchParams.get('placeReturn')).toBe(origin);
  expect(href.searchParams.get('post')).toBe(firstPost.id);
  expect(href.hash).toBe(`#post-${firstPost.id}`);

  const html = renderToStaticMarkup(
    <ThreadReviewContext
      context={loaded.reviewContext}
      thread={loaded.thread}
      posts={loaded.posts.posts}
      cursor={loaded.composed?.query.cursor}
      placeReturn={origin}
      locale="en"
    />,
  );
  expect(html).toContain(`data-review-subject="${subjectId}"`);
  expect(html).toContain(`href="/en/posts/${firstPost.id}/revisions/${firstPost.revisionId}"`);
  expect(html).toContain('data-cited-value="0"');
});
