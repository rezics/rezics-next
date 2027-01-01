import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { editionDocumentDigest } from '../../content-editions/edition-model';
import type { OwnDraftEntry, OwnDraftNativePost, OwnDraftPageData } from '../../threads/own-drafts/model';
import type { FakeRoute } from '../fake-modules';
import { storyAccountId } from './identities';

export const ownDraftStoryIds = {
  accountId: '0192f3a0-6c1e-7b2a-9d4e-000000000001',
  threadId: '0192f3a0-6c1e-7b2a-9d4e-000000000002',
  postId: '0192f3a0-6c1e-7b2a-9d4e-000000000003',
  boardId: '0192f3a0-6c1e-7b2a-9d4e-000000000004',
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000005',
  subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000006',
} as const;
const { accountId, threadId, postId, boardId, revisionId, subjectId } = ownDraftStoryIds;
export const ownDraftStoryBody =
  'In my copy, the fox asks the prince to come back at the same time every day. Does your translation say why?';

export function ownDraftStoryEntry(overrides: Partial<OwnDraftEntry> = {}): OwnDraftEntry {
  return {
    id: postId,
    threadId,
    firstPostId: postId,
    revisionId,
    authorId: accountId,
    kind: 'discussion',
    documentKind: 'opening',
    title: 'How does the fox describe a ritual in your translation?',
    savedAt: '2026-10-28T09:42:00.000Z',
    licence: 'LicenseRef-rezics-terms',
    language: 'en',
    subjectIds: [subjectId],
    mediaIds: [],
    board: { id: boardId, title: 'Everyday Questions', realmId: null },
    actions: {
      resume: `/v1/accounts/${accountId}/drafts/${postId}?threadId=${threadId}`,
      edit: `/v1/posts/${postId}/revisions`,
      publish: `/v1/posts/${postId}/revisions`,
      erase: `/v1/posts/${postId}`,
    },
    ...overrides,
  };
}

export function ownDraftStoryPage(
  drafts: readonly OwnDraftEntry[],
  state: OwnDraftPageData['state'] = 'ready',
  next: string | null = null,
): OwnDraftPageData {
  return { state, viewer: { accountId, authnEpoch: 7 }, drafts, next };
}

type Scenario = 'indexing' | 'older' | 'inventory' | 'same-minute' | 'empty' | 'resume-retry' | 'viewer-mismatch';
type Fixture = { scenario: Scenario; prepared?: boolean; resumeFailed: boolean };
let active: Fixture | undefined;

export function prepareOwnDrafts(scenario: Scenario) {
  return () => {
    const fixture = { scenario, resumeFailed: false };
    active = fixture;
    return () => {
      if (active === fixture) active = undefined;
    };
  };
}

const responseHeaders = { 'cache-control': 'private, no-store' };
const notFound = { status: 404, code: 'not_found', headers: responseHeaders };
const differentViewer = '0192f3a0-6c1e-7b2a-9d4e-000000000301';

// The account resume and the independently read current head must have identical document IDs and bytes.
const opening = { entry: ownDraftStoryEntry(), body: fromPlainText(ownDraftStoryBody, 'blocks') };
const examples = [
  opening,
  ...(
    [
      ['Two sunsets on the same day', 'Could we compare the sunset illustrations on Friday?', '40:00'],
      ['Two sunsets on the same day', 'Which edition has the watercolour of the chair?', '40:00'],
      ['Two sunsets on the same day', 'I have two different page layouts to show at the meeting.', '40:00'],
      ['The lamp at dusk', 'Did the island change in later editions?', '38:34'],
      ['The lamp at dusk', 'I am still looking for the original sketch.', '38:01'],
    ] as const
  ).map(([title, text, time], index) => {
    const id = (suffix: number) => `0192f3a0-6c1e-7b2a-9d4e-0000000006${index}${suffix}`;
    const entry = ownDraftStoryEntry({
      id: id(1),
      threadId: id(2),
      firstPostId: id(1),
      revisionId: id(3),
      title,
      savedAt: `2026-10-28T09:${time}.000Z`,
      ...(index === 2 ? { board: { id: id(4), title: 'Reading group', realmId: id(5) } } : {}),
      actions: {
        resume: `/v1/accounts/${accountId}/drafts/${id(1)}?threadId=${id(2)}`,
        edit: `/v1/posts/${id(1)}/revisions`,
        publish: `/v1/posts/${id(1)}/revisions`,
        erase: `/v1/posts/${id(1)}`,
      },
    });
    return { entry, body: fromPlainText(text, 'blocks') };
  }),
];
const available = () => (active?.scenario === 'same-minute' || active?.scenario === 'older' ? examples : [opening]);
async function openingResponse({ entry, body }: typeof opening) {
  const post = {
    id: entry.id,
    threadId: entry.threadId,
    authorId: entry.authorId,
    revisionId: entry.revisionId,
    parentId: null,
    route: 0,
    boardId: entry.board.id,
    subjectIds: entry.subjectIds,
    licence: entry.licence,
    visibility: 'draft',
    availability: 'available',
    mediaIds: entry.mediaIds,
    securityRevision: 'illustrative-security-revision',
    sha256: await editionDocumentDigest(body),
    voteCitation: null,
    createdAt: entry.savedAt,
    revisedAt: entry.savedAt,
    body,
  } satisfies OwnDraftNativePost;
  return { status: 200, post, headers: { ...responseHeaders, etag: JSON.stringify(entry.revisionId) } };
}

function admitsOpening(request: Request) {
  return (
    active &&
    active.scenario !== 'empty' &&
    active.scenario !== 'viewer-mismatch' &&
    storyAccountId() === accountId &&
    request.headers.get('authorization') === 'Bearer recorded-story-token'
  );
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/posts\/([^/]+)$/,
    story: ({ request, match }) => {
      if (!active) return;
      const current = available().find(({ entry }) => entry.id === match?.[1]);
      if (!current) return;
      return admitsOpening(request) ? openingResponse(current) : notFound;
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)$/,
    story: async ({ request, match }) => {
      if (!active) return;
      const current = available().find(({ entry }) => entry.threadId === match?.[1]);
      if (!current) return;
      if (!admitsOpening(request)) return notFound;
      const { post } = await openingResponse(current);
      const { threadId, title, kind, board } = current.entry;
      return {
        status: 200,
        thread: {
          id: threadId,
          title,
          kind,
          firstPost: post,
          boardId: board.id,
          placeId: board.realmId ?? PAGE_GLOBAL_CONTEXT,
        },
        headers: responseHeaders,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/accounts\/([^/]+)\/drafts(?:\/([^/]+))?$/,
    story: ({ request, match }) => {
      const fixture = active;
      if (!fixture || request.headers.get('authorization') !== 'Bearer recorded-story-token') return;
      if (storyAccountId() !== accountId || match?.[1] !== accountId) return notFound;

      const entry = ownDraftStoryEntry();
      if (!match[2]) {
        if (fixture.scenario === 'older' || fixture.scenario === 'indexing') {
          const cursor = new URL(request.url).searchParams.get('cursor');
          if (cursor && cursor !== 'older' && cursor !== 'gap') return notFound;
          const page =
            cursor === 'older'
              ? ownDraftStoryPage([entry])
              : cursor === 'gap' || fixture.prepared
                ? ownDraftStoryPage([], 'ready', 'older')
                : fixture.scenario === 'indexing'
                  ? ownDraftStoryPage([], 'preparing')
                  : ownDraftStoryPage([examples[1]!.entry], 'ready', 'gap');
          if (fixture.scenario === 'indexing') fixture.prepared = true;
          return { status: 200, ...page, headers: responseHeaders };
        }
        const page = ownDraftStoryPage(fixture.scenario === 'empty' ? [] : available().map(({ entry }) => entry));
        const viewer =
          fixture.scenario === 'viewer-mismatch' ? { ...page.viewer, accountId: differentViewer } : page.viewer;
        return { status: 200, ...page, viewer, headers: responseHeaders };
      }

      const query = new URL(request.url).searchParams;
      const current = available().find(({ entry }) => entry.id === match[2]);
      if (
        !current ||
        query.get('threadId') !== current.entry.threadId ||
        fixture.scenario === 'empty' ||
        fixture.scenario === 'viewer-mismatch'
      )
        return notFound;
      if (fixture.scenario === 'resume-retry' && !fixture.resumeFailed) {
        fixture.resumeFailed = true;
        return { status: 503, code: 'dependency_unavailable', headers: responseHeaders };
      }

      return openingResponse(current);
    },
  },
];
