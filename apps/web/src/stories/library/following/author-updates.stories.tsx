import { fromPlainText } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { communityAuthor, communityThread } from '../../../kernel/fake/subject-community';
import { authoredReadingPage } from '../../../kernel/fake/thread-reading-page';
import { defaultSidebar } from '../../../shell/sidebar-model';
import { PageStory } from '../../page';

const meta = {
  title: 'Library/Following/Author updates',
  id: 'pages-library-author-updates',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const id = (n: number) => '0193ca00-0000-7000-8000-' + String(9000 + n).padStart(12, '0');
const owner = id(1);
const writers = [
  communityAuthor,
  { ...communityAuthor, id: id(2), handle: 'mira-west' },
  { ...communityAuthor, id: id(3), handle: 'river', displayName: 'River Lee' },
];
const letters = [
  ['First frost', 'The last boat to the island left with two sacks of seed and an empty crate for the orchard.'],
  [
    'A map of the footpaths',
    'Each family draws the path to the well a little differently. I laid three maps over one another to see where they agreed.',
  ],
  [
    'An extra hour of daylight',
    'The winter timetable is finally here. It gives me another hour with the lighthouse keeper and his journals.',
  ],
  [
    'The keeper’s garden',
    'We found a row of beans growing in the lee of the tower. A slate tile still bore the date of the first planting.',
  ],
  ['When the fog lifts', 'The same headland has three names. This week I asked the ferry crew which one they use.'],
  [
    'The bell at low tide',
    'It took three visits to hear the bell. The wind had to turn before its sound could reach the jetty.',
  ],
  [
    'Crossing the inlet',
    'My notebook begins on a wet Monday, just after dawn. I have six weeks to trace the old ferry route.',
  ],
];
const base = communityThread('discussion');
const rows = letters.map(([title, text], index) => {
  const threadId = id(10 + index);
  const createdAt = new Date(Date.UTC(2026, 10, 27 - index * 7)).toISOString();
  return {
    ...base,
    id: threadId,
    title: 'Island letters · ' + title,
    createdAt,
    subjectIds: [],
    firstPost: {
      ...base.firstPost,
      id: id(20 + index),
      threadId,
      createdAt,
      subjectIds: [],
      revisionId: id(30 + index),
      body: fromPlainText(text!, 'blocks'),
    },
  };
});

function prepare(empty = false) {
  const requests = prepareStoryServerRequests();
  const settings = prepareRoutedReadingFixture(
    owner,
    readingFixture('default', {
      sidebar: {
        ...defaultSidebar,
        authorUpdates: empty
          ? []
          : [{ accountId: communityAuthor.id, threadId: rows[5]!.id }, { accountId: id(2) }, { accountId: id(4) }],
      },
    }),
  );
  const previous = globalThis.fetch;
  const fixture = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin === storyKernelOrigin) {
      const { pathname, searchParams: query } = url;
      if (pathname === '/v1/follows' && query.has('accountKind')) {
        return Response.json({
          next: null,
          follows:
            query.get('accountKind') === 'actor'
              ? [
                  {
                    state: 'following',
                    targetType: 'subject',
                    targetId: id(5),
                    target: communityAuthor,
                    reason: 'explicit',
                    updatedAt: rows[0]!.createdAt,
                  },
                ]
              : [],
        });
      }
      if (pathname === '/v1/accounts' && (query.has('ids') || query.has('handle'))) {
        const ids = query.get('ids')?.split(',');
        return Response.json({
          accounts: writers.filter((author) => (ids ? ids.includes(author.id) : author.handle === query.get('handle'))),
        });
      }
      const writer = writers.find((author) => pathname === '/v1/accounts/' + author.id + '/threads');
      if (writer) {
        if (writer.id === id(2)) return Response.json({ code: 'not_found' }, { status: 404 });
        const source = writer.id === communityAuthor.id ? rows : [];
        const ordered = query.get('order') === 'oldest' ? [...source].reverse() : source;
        const size = Number(query.get('limit'));
        const offset = Number(query.get('cursor') ?? 0);
        return Response.json({
          threads: ordered.slice(offset, offset + size),
          next: offset + size < ordered.length ? String(offset + size) : null,
        });
      }
      const row = rows.find(
        (item) => pathname === '/v1/threads/' + item.id || pathname === '/v1/threads/' + item.id + '/reading-page',
      );
      if (row) {
        if (!pathname.endsWith('/reading-page')) return Response.json({ thread: row });
        const page = authoredReadingPage(row, [], [{ ...communityAuthor, avatar: null }]);
        page.viewer = { kind: 'account', id: owner };
        page.watch = { state: 'unavailable', retryable: true };
        page.currentness.watch = 'unavailable';
        return Response.json(page);
      }
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = fixture;
  return () => {
    if (globalThis.fetch === fixture) globalThis.fetch = previous;
    settings();
    requests();
  };
}

export const IslandLetters: StoryObj<typeof meta> = {
  render: () => (
    <PageStory visitor="Signed In" accountId={owner} path="/feeds/updates" prepareFixture={() => prepare()} />
  ),
};
export const FirstSubscription: StoryObj<typeof meta> = {
  render: () => <PageStory visitor="Signed In" accountId={owner} path="/feeds" prepareFixture={() => prepare(true)} />,
};
