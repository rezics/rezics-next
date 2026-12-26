import { documentProse, fromMarkdown, fromPlainText } from '@rezics/document';
import type { FeedItem } from '../../features/pages/home-feed-read';
import { storyPostcardPhotos } from '../../stories/community/post-photo-fixtures';
import type { FakeRoute } from '../fake-modules';
import { book, bookId, bookLong, bookPublisher, bookShort, bookSummary } from '../fixtures/book-showcase';
import { conversationAuthor, conversationDiscussion, discussionAuthors } from './board-conversation';
import { authoredReadingPage } from './thread-reading-page';

export const ferryImage = {
  alt: 'A paper lantern drifting above a boat at night',
  image: {
    id: '0193c100-0001-7000-8000-000000000001',
    containerId: bookId(2132),
    digest: '283d634884cebb004d2ac2365fc30d020a11e9f04e6ba1b894bb8f9863398dcb',
    width: 320,
    height: 480,
    variants: [{ format: 'webp' as const, width: 320, height: 480 }],
    placeholder: null,
    focalPoint: null,
    credit: null,
  },
};

const examples = new Map<string, typeof conversationDiscussion>();
function example(
  id: string,
  title: string,
  subjectId: string,
  body: ReturnType<typeof fromPlainText>,
  mediaIds: string[] = [],
) {
  const threadId = '0193f401' + id.slice(8);
  const firstPost = {
    ...conversationDiscussion.firstPost,
    id: '0193f402' + id.slice(8),
    revisionId: '0193f403' + id.slice(8),
    threadId,
    subjectIds: [subjectId],
    mediaIds,
    body,
  };
  const thread = { ...conversationDiscussion, id: threadId, title, subjectIds: [subjectId], firstPost };
  examples.set(threadId, thread);
  return thread;
}

/** Short placements for the catalogue and page-boundary examples are authored separately from summaries. */
export function shortIntroduction(id: string) {
  const text =
    id === bookPublisher.id
      ? 'Lantern Quay Press began above the ferry ticket office. Its first books were printed on the backs of unused timetables.'
      : id === bookShort.id
        ? 'The last passenger has gone ashore. Under a bench the ferryman finds an envelope, still warm, addressed to a house that sank beneath the harbour years ago.'
        : id === bookLong.id
          ? 'The annotated edition follows each change to the harbour map, down to the last pencil mark on the endpaper.'
          : 'A map tucked inside the back cover traces the footpaths along the old quay. Look for the little boat in the margin.';
  const { firstPost } = example(id, 'At the harbour', id, fromPlainText(text));
  return { language: 'en', text, revision: { postId: firstPost.id, revisionId: firstPost.revisionId } };
}

/** An ordinary discussion with a real inline Subject and pictures between paragraphs. */
export function illustratedPost(locale: string): FeedItem {
  const chinese = locale.startsWith('zh');
  const label = bookSummary(book.id, locale).label.value;
  const id = bookId(chinese ? 81001 : 81002);
  const photos = storyPostcardPhotos('0193f401' + id.slice(8));
  const lines = chinese
    ? [
        '翻到最后一页，先别急着合上书。把封底摊平，海堤上的线和衬页上的铅笔印正好连成一条小路。',
        '我沿着这条路画了六张明信片。第一站是灯塔，你猜最后一站在哪儿？',
        '第一张是傍晚。我原本想把渡轮画成白色，后来想到卖船票的人说过，只要看见红色，就知道最晚那班船还没开。',
        '邮局在河的对岸。门口的邮筒太矮，我蹲下来才发现地上的枫叶一直铺到水里。',
        '第三张我画了两遍。第一遍把火车放在了桥上，第二遍干脆拿掉桥，只留下倒影。寄出去的是这一张。',
        '从车站往南走，隔着一排矮墙能听见下雨的声音。推开那扇玻璃门，就看见一整间温室的叶子在动。',
        '在林子里迷路的那天，我还以为小路两边的灯是给行人照明的。走到尽头才发现，它们照着一块褪了色的站牌。',
        '最后一张是清晨的信号站。后来有人把六张拼在一起给我看，原来有一条线，真的可以从第一张一直走到最后一张。',
      ]
    : [
        'Keep the back cover open as you turn the last page. The harbour wall joins a pencil line on the endpaper to make a little footpath.',
        'I followed the path and drew six postcards. The first stop was the lighthouse. Can you guess the last?',
        'I almost painted the ferry white. Then I remembered what the ticket clerk told me. As long as you can see red, the last boat is still here.',
        'The post office is across the river. I knelt to reach the mailbox and saw the maple leaves stretching all the way to the water.',
        'I drew the train twice. On the second try I left the bridge out and kept only the reflection. That was the one I sent.',
        'South of the station you can hear rain behind a low wall. Open the glass door and every leaf in the greenhouse is moving.',
        'When I got lost in the woods I thought the lanterns lit the path. At the end I could see they lit a faded bus stop sign.',
        'The last card shows the signal station at dawn. A friend put all six side by side. One line runs all the way from the first to the last.',
      ];
  const body = fromMarkdown(
    [
      lines[0],
      lines[1],
      ...photos.flatMap(({ alt, image }, index) => [lines[index + 2], `![${alt}](${image.id})`]),
    ].join('\n\n'),
  );
  body.doc.content![0]!.content!.unshift(
    {
      type: 'extensionInline',
      attrs: { definition: 'rezics.subject', version: '1', payload: { subjectId: book.id, label }, fallback: label },
    },
    { type: 'text', text: chinese ? '，' : ' — ' },
  );
  const thread = example(
    id,
    chinese ? '港口明信片' : 'Postcards from the harbour',
    book.id,
    body,
    photos.map(({ image }) => image.id),
  );
  const post = thread.firstPost;
  const excerpt = documentProse(body)
    .map((run) => run.text)
    .join('');
  return {
    id: 'activity:' + thread.id,
    source: 'following',
    occurredAt: thread.createdAt,
    key: { owner: 'content', kind: 'thread', id: thread.id, route: thread.route },
    destination: { kind: 'thread', id: thread.id, title: thread.title },
    summary: {
      id: thread.id,
      kind: 'discussion',
      title: thread.title,
      createdAt: thread.createdAt,
      author: conversationAuthor(thread.authorId),
      excerpt,
      photos,
      subjectMentions: [{ subjectId: book.id, offset: 0, label }],
      revision: { postId: post.id, revisionId: post.revisionId },
    },
  };
}

export const readingExamples: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/posts\/(0193f402-[^/]+)\/revisions\/([^/]+)$/,
    story: ({ match }) => {
      const post = examples.get('0193f401' + match![1]!.slice(8))?.firstPost;
      if (post && post.revisionId === match![2]) return { status: 200, post };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/(0193f401-[^/]+)(\/reading-page)?$/,
    story: ({ match }) => {
      const thread = examples.get(match![1]!);
      if (!thread) return;
      return match![2]
        ? { status: 200, __responseBody: authoredReadingPage(thread, [], [discussionAuthors.mira]) }
        : { status: 200, thread };
    },
  },
  {
    method: 'POST',
    path: '/v1/media/presentations',
    story: async ({ request }) => {
      const { ids } = (await request.json()) as { ids: string[] };
      const thread = [...examples.values()].find(
        ({ firstPost }) => ids?.length && ids.every((id) => firstPost.mediaIds.includes(id)),
      );
      if (thread)
        return {
          status: 200,
          images: storyPostcardPhotos(thread.id)
            .filter(({ image }) => ids.includes(image.id))
            .map(({ image }) => image),
        };
    },
  },
];
