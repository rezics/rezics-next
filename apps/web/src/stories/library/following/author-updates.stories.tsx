import { fromPlainText, type DocumentNode } from '@rezics/document';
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
  { ...communityAuthor, id: id(6), handle: 'mira-north' },
  { ...communityAuthor, id: id(7), handle: 'lightship', displayName: 'Lian Wu' },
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

const logs = [
  [
    'The afternoon crossing',
    'A headwind at the point cost us twenty minutes. We still made the last lock before dusk.',
  ],
  [
    'The keeper’s garden',
    'From the harbour you can only see the top of the wall. This spring a pear tree rose above it.',
  ],
  [
    'The bell at low tide',
    'On the north shore the old bell is barely audible. We used a flag to help the boats find us.',
  ],
].map(([title, text], index) => {
  const threadId = id(40 + index);
  const createdAt = rows[index + 1]!.createdAt;
  return {
    ...rows[0]!,
    id: threadId,
    title: 'Harbour log · ' + title,
    authorId: id(6),
    createdAt,
    firstPost: {
      ...rows[0]!.firstPost,
      id: id(50 + index),
      threadId,
      authorId: id(6),
      revisionId: id(60 + index),
      createdAt,
      body: fromPlainText(text!, 'blocks'),
    },
  };
});

const river = [
  ['The ferry returns', 'The pilot has agreed to take us back at first light.', 16],
  ['A letter from the pilot', 'Her envelope held a tide table and a list of names.', 2],
  ['Looking for the ferry', 'Beyond the bend we found the old landing, still above the water.', -18],
] as const;
const dispatches = river.map(([title, text, day], index) => {
  const threadId = id(70 + index);
  const createdAt = new Date(Date.UTC(2026, 10, day)).toISOString();
  return {
    ...rows[0]!,
    id: threadId,
    title: 'River notes · ' + title,
    authorId: id(3),
    createdAt,
    firstPost: {
      ...rows[0]!.firstPost,
      id: id(80 + index),
      threadId,
      authorId: id(3),
      revisionId: id(90 + index),
      createdAt,
      body: fromPlainText(text, 'blocks'),
    },
  };
});

function bridgeReport(later: boolean) {
  const body = fromPlainText('', 'blocks');
  const content: DocumentNode[] = [
    { type: 'text', text: 'At dawn the bridge is ' },
    { type: 'text', text: 'not', marks: [{ type: 'spoiler' }] },
    { type: 'text', text: ' open to traffic.' },
  ];
  if (later)
    content.push(
      {
        type: 'text',
        text: ' We took the ferry instead and walked past the old mill. The tide was rising, so the survey team checked the west pier again. Until the last bolts were checked the crew could only wait. At noon the ',
      },
      { type: 'text', text: 'bridge', marks: [{ type: 'bold' }] },
      { type: 'text', text: ' is open to pedestrians only. The eastern lane remains closed until Friday.' },
    );
  return { ...body, doc: { ...body.doc, content: [{ ...body.doc.content![0]!, content }] } };
}

function crossingReport() {
  const body = fromPlainText('', 'blocks');
  const paragraph = (...content: DocumentNode[]) => ({ ...fromPlainText('', 'blocks').doc.content![0]!, content });
  const words = (text: string): DocumentNode => ({ type: 'text', text });
  return {
    ...body,
    doc: {
      ...body.doc,
      content: [
        paragraph(words('Morning log. A surveyor at the café reported the old landing was clear for boats.')),
        paragraph(
          words('The pilot marked the old'),
          { ...words(' landing was blocked. The old landing'), marks: [{ type: 'spoiler' }] },
          words(' landing on a map.'),
        ),
        paragraph(
          words(
            'At midday two skiffs set out for the far bank. We compared our charts and tied up by the cafe\u0301. A yellow flag on the west pier warned us to keep away. The pilot asked us to check the water level under the ',
          ),
          { ...words('old'), marks: [{ type: 'bold' }] },
          words(' landing before unloading.'),
        ),
        paragraph(words('Correction from the café 👩🏽‍🔧. The OLD   LANDING is closed. Use the east pier until Friday.')),
      ],
    },
  };
}

function prepare(
  empty = false,
  inbox = false,
  queue = false,
  long = false,
  search: boolean | 'headlines' | 'passages' | 'correction' | 'morning' | 'moved' | 'gazette' = false,
  desk = false,
) {
  const harbour = search ? logs.map((row, i) => (i === 1 ? { ...row, title: rows[3]!.title } : row)) : logs;
  const gazette = search === 'gazette';
  const total = gazette ? 300 : 200;
  const reports = Array.from(
    { length: gazette ? total : search === 'passages' ? 4 : search ? 18 : long ? total : 0 },
    (_, i) => {
      const threadId = id(100 + i);
      const createdAt = new Date(Date.UTC(2027, 5, 20 - i + (total - 200))).toISOString();
      const row = dispatches[0]!;
      return {
        ...row,
        id: threadId,
        createdAt,
        title: 'River notes · Crossing ' + (total - i),
        firstPost: {
          ...row.firstPost,
          threadId,
          createdAt,
          id: id(400 + i),
          revisionId: id(700 + i),
          body: fromPlainText(
            search && i === 0
              ? 'We counted the nests along both banks before dawn. A pair of herons circled the island twice and landed in the old willow. I thought we were the only ones on the water until I heard the ferry at the old landing.'
              : 'Upstream trip ' + (total - i) + '. We counted the nests along the bank before dawn.',
            'blocks',
          ),
        },
      };
    },
  );
  // Three older dispatches put Crossing 274 on queue page 19 for @river.
  if (gazette) {
    const letter = reports[26]!;
    letter.title = 'River notes · The old Moerbank landing';
    letter.firstPost.body = fromPlainText(
      'On the old ferry timetable, Moorbank was still printed as Moerbank. The landing closed that winter.',
      'blocks',
    );
  }
  // Visit the two stories in the same browser. Only the opening revision changes.
  if (search === 'morning' || search === 'moved') {
    const ferry = reports[0]!;
    ferry.title = 'River notes · Morning ferry';
    ferry.firstPost.body = fromPlainText('The morning ferry leaves from the west dock at eight.', 'blocks');
    if (search === 'moved') {
      ferry.firstPost.revisionId = id(900);
      ferry.firstPost.body = fromPlainText(
        'Correction. The morning ferry now leaves from the east pier at eight.',
        'blocks',
      );
    }
  }
  // A writer used the same subject line twice on one day. Only one letter was saved for class.
  const riverLetters =
    search === 'headlines'
      ? dispatches.map((row, index) => {
          if (index === 0) return row;
          const createdAt = dispatches[2]!.createdAt;
          return {
            ...row,
            title: 'River notes · The lock keeper’s garden',
            createdAt,
            firstPost: { ...row.firstPost, createdAt },
          };
        })
      : dispatches;
  // Both letters sit outside the latest five. Only the older one has a literal, visible match.
  const journal = [
    ...reports,
    ...riverLetters.map((row, index) =>
      search === 'correction' && index === 2
        ? { ...row, firstPost: { ...row.firstPost, body: crossingReport() } }
        : search === 'passages' && index > 0
          ? { ...row, firstPost: { ...row.firstPost, body: bridgeReport(index === 2) } }
          : row,
    ),
  ];
  const requests = prepareStoryServerRequests();
  const settings = prepareRoutedReadingFixture(
    owner,
    readingFixture('default', {
      sidebar: {
        ...defaultSidebar,
        authorUpdates: empty
          ? []
          : queue
            ? [
                { accountId: communityAuthor.id, threadId: rows[4]!.id },
                { accountId: id(6), threadId: logs[2]!.id },
                { accountId: search && search !== 'passages' ? id(2) : id(7) },
                { accountId: id(3) },
              ]
            : inbox
              ? [
                  { accountId: communityAuthor.id, threadId: rows[5]!.id },
                  { accountId: id(6), threadId: logs[2]!.id },
                  { accountId: id(2) },
                  { accountId: id(4) },
                  { accountId: id(3) },
                  { accountId: id(7), threadId: rows[4]!.id },
                ]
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
              ? (desk ? [writers[4]!, writers[0]!, writers[2]!] : [communityAuthor]).map((target, index) => ({
                  state: 'following',
                  targetType: 'subject',
                  targetId: index ? id(1200 + index) : id(5),
                  target,
                  reason: 'explicit',
                  updatedAt: rows[0]!.createdAt,
                }))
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
        const source =
          writer.id === communityAuthor.id
            ? rows
            : writer.id === id(6)
              ? harbour
              : queue && writer.id === id(3)
                ? journal
                : [];
        // Two empty pages separate the neighbour from the marker, including across requests.
        if (inbox && source === rows && query.get('order') === 'newest') {
          const cursor = query.get('cursor');
          if (cursor === '5' || cursor === 'gap') {
            return Response.json({ threads: [], next: cursor === '5' ? 'gap' : 'resume' });
          }
        }
        const ordered = query.get('order') === 'oldest' ? [...source].reverse() : source;
        const size = Number(query.get('limit'));
        const offset = query.get('cursor') === 'resume' ? 5 : Number(query.get('cursor') ?? 0);
        return Response.json({
          threads: ordered.slice(offset, offset + size),
          next: offset + size < ordered.length ? String(offset + size) : null,
        });
      }
      const row = [...rows, ...harbour, ...journal].find(
        (item) => pathname === '/v1/threads/' + item.id || pathname === '/v1/threads/' + item.id + '/reading-page',
      );
      if (row) {
        if (!pathname.endsWith('/reading-page')) return Response.json({ thread: row });
        const page = authoredReadingPage(
          row,
          [],
          [{ ...writers.find((author) => author.id === row.authorId)!, avatar: null }],
        );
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

export const HarbourInbox: StoryObj<typeof meta> = {
  render: () => (
    <PageStory visitor="Signed In" accountId={owner} path="/feeds" prepareFixture={() => prepare(false, true)} />
  ),
};

export const ReadingQueue: StoryObj<typeof meta> = {
  render: () => (
    <PageStory visitor="Signed In" accountId={owner} path="/feeds" prepareFixture={() => prepare(false, false, true)} />
  ),
};

export const WinterBacklog: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path="/feeds"
      prepareFixture={() => prepare(false, false, true, true)}
    />
  ),
};

export const SearchSubscriptions: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path="/feeds"
      prepareFixture={() => prepare(false, false, true, false, true)}
    />
  ),
};

export const RememberedHeadline: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path="/feeds"
      prepareFixture={() => prepare(false, false, true, false, 'headlines')}
    />
  ),
};

export const BridgeReports: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path="/feeds"
      prepareFixture={() => prepare(false, false, true, false, 'passages')}
    />
  ),
};

export const LandingCorrection: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path="/feeds"
      prepareFixture={() => prepare(false, false, true, false, 'correction')}
    />
  ),
};

export const MorningFerry: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path="/feeds"
      prepareFixture={() => prepare(false, false, true, false, 'morning')}
    />
  ),
};

export const MovedFerry: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path="/feeds"
      prepareFixture={() => prepare(false, false, true, false, 'moved')}
    />
  ),
};

export const RiverGazette: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path="/feeds"
      prepareFixture={() => prepare(false, false, true, false, 'gazette')}
    />
  ),
};

export const LettersDesk: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={owner}
      path="/feeds/updates"
      prepareFixture={() => prepare(true, false, true, true, false, true)}
    />
  ),
};
