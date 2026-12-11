import type { ReadingPageResponse } from '@rezics/client';
import type { NativeRealmHomePage } from '../../community/realm-home-native';
import { parseSearchResourceScope, removeSearchResourceScope } from '../../search/advanced-scope';
import type { FakeRoute } from '../fake-modules';
import boardRecording from '../recorded/board-realm.json';
import realmRecording from '../recorded/board-realm-realm.json';
import threadRecording from '../recorded/board-realm-thread.json';
import workRecording from '../recorded/subject.json';
import { chosenLabels, isRecord, languageList } from './languages';

// The public home pairs recorded identities and discussions with an illustrative mounted home response.
export const littlePrinceRealm = {
  ...realmRecording.realm,
  state: 'active',
  address: 'little-prince-readers',
  visibility: 'public',
  ownershipState: 'owned',
  orphanedAt: null,
  claimEligibleAt: null,
  governanceReadOnly: false,
  votes: { upvote: 1, downvote: -1 },
  presentation: { avatarMediaId: null, bannerMediaId: null, rules: null },
} satisfies NativeRealmHomePage['realm'];

const board = boardRecording.board;
const thread = { ...threadRecording.thread, placeId: littlePrinceRealm.realmId } as ReadingPageResponse['thread'];
export const littlePrinceWork = workRecording.subject;
const boards = {
  items: [
    {
      ...board,
      visibility: 'published',
      availability: 'available',
      purpose: 'discussion',
      recent: {
        state: 'current',
        complete: true,
        threads: [
          {
            thread,
            target: { kind: 'thread', id: thread.id, boardId: board.id },
            comments: { state: 'unavailable' },
            interaction: {
              target: { kind: 'thread', id: thread.id },
              counts: { state: 'unavailable' },
              viewer: { state: 'not-applicable' },
            },
            actions: { react: 'sign-in', reply: 'sign-in', share: 'available' },
          },
        ],
      },
    },
  ],
  next: null,
} as const;

function summary(languages: readonly string[]) {
  const [language, value] = Object.entries(chosenLabels(littlePrinceWork.labels, languages))[0] ?? [
    'en',
    littlePrinceWork.labels.en,
  ];
  const { cover } = workRecording.summary;
  return {
    ...workRecording.summary,
    label: { language, value },
    cover: {
      ...cover,
      variants: cover.variants.flatMap<{ format: 'avif' | 'webp'; width: number }>(({ format, width }) =>
        format === 'avif' || format === 'webp' ? [{ format, width }] : [],
      ),
    },
  };
}

function publications(languages: readonly string[]): NativeRealmHomePage['publications'] {
  return {
    items: [
      {
        publication: {
          realmId: littlePrinceRealm.realmId,
          subjectId: littlePrinceWork.id,
          publicationId: '01a17ce8-282b-7755-ab4a-69f913ad07e4',
          verdict: 'adopt',
          subjectRevisionId: null,
          publishedAt: littlePrinceRealm.createdAt,
        },
        summary: summary(languages),
      },
    ],
    next: null,
  };
}

function home(languages: readonly string[]): NativeRealmHomePage {
  const { realmId, contextId, title, summary } = littlePrinceRealm;
  return {
    realm: littlePrinceRealm,
    presentation: {
      realmId,
      contextId,
      name: title,
      description: summary,
      avatar: { state: 'none', value: null },
      banner: { state: 'none', value: null },
      rules: { state: 'none', value: null },
      members: { state: 'unknown', count: null, version: null },
    },
    discussions: {
      state: 'current',
      complete: true,
      pinRevision: '0',
      threads: boards.items[0].recent.threads.map((row) => ({ ...row, pinned: false })),
    },
    publications: publications(languages),
    viewer: { state: 'anonymous' },
    actions: { state: 'sign-in' },
  };
}

const realmPath = `/v1/realms/${littlePrinceRealm.realmId}`;
const languagesOf = (request: Request) => new URL(request.url).searchParams.getAll('languages');

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/realmAddresses/${littlePrinceRealm.address}`,
    story: () => ({ status: 200, realmId: littlePrinceRealm.realmId }),
  },
  {
    method: 'GET',
    path: realmPath,
    story: () => ({ status: 200, realm: littlePrinceRealm }),
  },
  {
    method: 'GET',
    path: `${realmPath}/home`,
    story: ({ request }) => ({ status: 200, ...home(languagesOf(request)) }),
  },
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const body: unknown = await request.json();
      if (!isRecord(body) || body.representation !== undefined) return;
      const filter = JSON.stringify(body.filter);
      const { scope } = parseSearchResourceScope(filter);
      if (scope?.kind !== 'realm' || scope.id !== littlePrinceRealm.realmId) return;
      if (body.sort === 'rating' || body.cursor || removeSearchResourceScope(filter))
        return { status: 503, code: 'unavailable' };
      const text = typeof body.text === 'string' ? body.text.trim().toLocaleLowerCase() : '';
      const { id, type, labels } = littlePrinceWork;
      const match = Object.values(labels).some((label) => label.toLocaleLowerCase().includes(text));
      return {
        status: 200,
        subjects: match ? [{ id, type, labels, summary: summary(languageList(body.languages)) }] : [],
        next: null,
        as_of: littlePrinceRealm.createdAt,
      };
    },
  },
];
