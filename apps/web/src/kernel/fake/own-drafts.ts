import { fromPlainText } from '@rezics/document';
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
export const ownDraftStoryBody = 'The exact selected draft body stays in this private inspection.';

export function ownDraftStoryEntry(overrides: Partial<OwnDraftEntry> = {}): OwnDraftEntry {
  return {
    id: postId,
    threadId,
    firstPostId: postId,
    revisionId,
    authorId: accountId,
    kind: 'discussion',
    documentKind: 'opening',
    title: 'A note on restoring an old discussion',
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

type Scenario = 'inventory' | 'empty' | 'resume-retry' | 'viewer-mismatch';
type Fixture = { scenario: Scenario; resumeFailed: boolean };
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

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/accounts\/([^/]+)\/drafts(?:\/([^/]+))?$/,
    story: ({ request, match }) => {
      const fixture = active;
      if (!fixture || request.headers.get('authorization') !== 'Bearer recorded-story-token') return;
      if (storyAccountId() !== accountId || match?.[1] !== accountId) return notFound;

      const entry = ownDraftStoryEntry();
      if (!match[2]) {
        const page = ownDraftStoryPage(fixture.scenario === 'empty' ? [] : [entry]);
        const viewer =
          fixture.scenario === 'viewer-mismatch' ? { ...page.viewer, accountId: differentViewer } : page.viewer;
        return { status: 200, ...page, viewer, headers: responseHeaders };
      }

      const query = new URL(request.url).searchParams;
      if (
        match[2] !== postId ||
        query.get('threadId') !== threadId ||
        fixture.scenario === 'empty' ||
        fixture.scenario === 'viewer-mismatch'
      )
        return notFound;
      if (fixture.scenario === 'resume-retry' && !fixture.resumeFailed) {
        fixture.resumeFailed = true;
        return { status: 503, code: 'dependency_unavailable', headers: responseHeaders };
      }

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
        sha256: 'a'.repeat(64),
        voteCitation: null,
        createdAt: entry.savedAt,
        revisedAt: entry.savedAt,
        body: fromPlainText(ownDraftStoryBody, 'blocks'),
      } satisfies OwnDraftNativePost;
      return { status: 200, post, headers: { ...responseHeaders, etag: JSON.stringify(revisionId) } };
    },
  },
];
