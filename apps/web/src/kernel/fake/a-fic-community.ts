import { normalizeDocument, serializeDocument } from '@rezics/document';
import {
  ficDocument,
  ficTitle,
  isFicAttachment,
  presentFicPost,
  type FicAttachment,
  type FicDisclosure,
} from '@rezics/operations/fic-post';
import type { FicItem } from '@rezics/operations/fic';
import type { FakeRoute } from '../fake-modules';
import accounts from '../recorded/accounts.json';
import { storyAccountId } from './identities';
import {
  clubAccessDenied,
  interfaceCursors,
  interfaceInventory,
  interfaceRealmDiscussionThreads,
  interfaceRealmHome,
  interfaceRealmId,
  prepareProtectedClub,
  withdrawClubAccess,
} from './realm-home-interface';
import { prepareLinkedReplies } from './authored-replies';
import { authoredReadingPage, prepareLinkedDiscussion } from './thread-reading-page';

const id = (n: number) => '01a1a800-0000-7000-8000-' + String(91000 + n).padStart(12, '0');
const reader = accounts.accounts[0]!;
const friend = { ...reader, id: id(1), handle: 'jun', displayName: 'Jun Park' };
const other = { ...reader, id: id(15), handle: 'lina', displayName: 'Lina Gomez' };
const authors = [reader, friend, other];
const otherGroup = id(16);
const realmId = interfaceRealmId;
const threadId = id(2);
const createdAt = '2026-11-27T16:31:00.000Z';
const canon = { version: 'Harbour letters · Book one', unit: 'chapter', chapter: 8 } as const;

export const ficSocial = {
  request: id(3),
  suggestion: id(4),
  secondSuggestion: id(17),
  revisionId: id(6),
  realmId,
  threadId,
  friend: friend.id,
  reader: reader.id,
};
export function savedSuggestion(chapter: number): FicItem {
  return {
    id: id(12),
    revision: 1,
    createdAt,
    updatedAt: createdAt,
    label: 'Friday reading group',
    postIds: [id(4)],
    canon: { ...canon, chapter },
    readings: [{ status: 'reading', chapter: 2, startedAt: '2026-11-27' }],
  };
}

type Record = {
  postId: string;
  threadId: string;
  authorId: string;
  revisionId: string;
  createdAt: string;
  parentId?: string;
  fic: FicAttachment;
};
type Visit = { records: Map<string, Record>; changed: boolean; sparse: boolean; serial: number };
let visit: Visit | undefined;

export function prepareFicCommunity(state?: 'withdrawn' | 'changed' | 'both' | 'remaining' | 'sparse') {
  const release = prepareProtectedClub();
  const author = authors.find((item) => item.id === storyAccountId()) ?? reader;
  const releaseReplies = prepareLinkedReplies(
    { id: author.id, handle: author.handle, displayName: author.displayName, avatar: null },
    [threadId],
  );
  const realmRevisionId = interfaceRealmHome(true).realm.headRevisionId;
  const request: Record = {
    threadId,
    postId: id(3),
    revisionId: id(5),
    authorId: reader.id,
    createdAt,
    fic: {
      realmId,
      realmRevisionId,
      words: {
        kind: 'request',
        text: 'Do you know a short story where the two partners make up? Friendship only. I still have to read volume two.',
      },
    },
  };
  const suggestion: Record = {
    threadId,
    postId: id(4),
    revisionId: id(6),
    authorId: friend.id,
    createdAt: '2026-11-28T10:04:00.000Z',
    parentId: id(3),
    fic: {
      realmId,
      realmRevisionId,
      parentRevisionId: id(5),
      waiting: canon,
      words: {
        kind: 'recommendation',
        title: 'One More Sunny Day',
        mention: reader.id,
        relationship: 'Lin and Shen · Friendship',
        language: 'English',
        completion: 'complete',
        text: 'You wanted them to make peace without a speech. They spend this whole story fixing one umbrella.',
      },
      remark: {
        after: 3,
        text: 'Did you notice the little boat they painted back on the handle? It was on the first page.',
      },
    },
  };
  const fixture = {
    records: new Map([request, suggestion].map((post) => [post.postId, post])),
    changed: state === 'changed',
    sparse: state === 'sparse',
    serial: 20,
  };
  if (state === 'both' || state === 'remaining') {
    const second: Record = {
      postId: ficSocial.secondSuggestion,
      threadId: id(18),
      revisionId: id(14),
      authorId: other.id,
      createdAt: '2026-11-30T12:00:00.000Z',
      fic: {
        realmId: otherGroup,
        realmRevisionId,
        waiting: { ...canon, chapter: 6 },
        words: {
          kind: 'recommendation',
          title: 'One More Sunny Day',
          text: 'You asked for something to read on the train. This fits into a short trip.',
          language: 'English',
        },
      },
    };
    fixture.records.set(second.postId, second);
    if (state === 'remaining') fixture.records.delete(suggestion.postId);
  }
  visit = fixture;
  if (state === 'withdrawn') withdrawClubAccess();
  return () => {
    if (visit === fixture) visit = undefined;
    releaseReplies();
    release();
  };
}
function admitted(request: Request) {
  return (
    request.headers.has('authorization') &&
    authors.some((author) => author.id === storyAccountId()) &&
    !clubAccessDenied(request)
  );
}
const absent = { status: 404, code: 'not_found' };
const conflict = { status: 412, code: 'precondition_failed' };

export function ficPlacementResource(request: Request, id: string) {
  const post = visit?.records.get(id);
  if (!post || !admitted(request) || (post.parentId && !visit?.records.has(post.parentId))) return;
  return {
    family: 'post',
    id,
    title: ficTitle,
    threadId: post.threadId,
    post: { authorId: post.authorId, createdAt: post.createdAt, isReply: !!post.parentId },
  };
}

const base = interfaceRealmDiscussionThreads[1]!;
async function neutral(record: Record) {
  const body = normalizeDocument(ficDocument(record.fic.words.mention));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serializeDocument(body)));
  const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return {
    ...base.firstPost,
    id: record.postId,
    threadId: record.threadId,
    body,
    sha256,
    authorId: record.authorId,
    parentId: record.parentId ?? null,
    revisionId: record.revisionId,
    createdAt: record.createdAt,
  };
}
async function opening(record: Record) {
  return {
    ...base,
    id: record.threadId,
    title: ficTitle,
    authorId: record.authorId,
    subjectIds: [],
    createdAt: record.createdAt,
    publishedAt: record.createdAt,
    firstPost: await neutral(record),
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/publication-places/' + realmId + '/threads',
    story: async ({ request }) => {
      const params = new URL(request.url).searchParams;
      if (!visit || params.get('query') !== ficTitle || params.get('kind') !== 'discussion') return;
      if (!admitted(request)) return absent;
      const rows = Array.from(visit.records.values()).filter((post) => post.fic.realmId === realmId);
      const start = params.get('cursor');
      const empty = visit.sparse && !start;
      if (start && start !== 'earlier-openings') return { status: 400, code: 'invalid_cursor' };
      const threads = empty
        ? []
        : await Promise.all(
            rows
              .filter((row) => !row.parentId)
              .reverse()
              .map(async (row) => {
                const latest = rows.filter((post) => post.threadId === row.threadId && !!post.parentId).at(-1);
                return {
                  ...(await opening(row)),
                  activity: latest
                    ? { replyStatus: 'unaccepted', latestReply: { postId: latest.postId, at: latest.createdAt } }
                    : { replyStatus: 'no-replies' },
                };
              }),
          );
      return { status: 200, placeId: realmId, pinnedThreads: [], threads, next: empty ? 'earlier-openings' : null };
    },
  },
  {
    method: 'GET',
    path: '/v1/realms/' + otherGroup + '/home',
    story: ({ request }) => {
      if (!visit?.records.has(ficSocial.secondSuggestion)) return;
      if (!admitted(request)) return absent;
      const page = interfaceRealmHome(true);
      const title = 'Sunday book club';
      if (page.actions.state !== 'current') return absent;
      const root = '/v1/realms/' + otherGroup;
      return {
        status: 200,
        ...page,
        realm: { ...page.realm, realmId: otherGroup, title, address: 'sunday-book-club' },
        actions: {
          ...page.actions,
          enter: { ...page.actions.enter, path: root },
          leave: { ...page.actions.leave, path: root + '/membership' },
        },
        discussions: { state: 'current', complete: true, pinRevision: '0', threads: [] },
        publications: { items: [], next: null },
        presentation: { ...page.presentation, realmId: otherGroup, name: title },
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/threads/' + threadId + '/reply-lock',
    story: ({ request }) => {
      if (!visit) return;
      return admitted(request)
        ? { status: 200, __responseBody: { version: null, reason: null, canManage: false } }
        : absent;
    },
  },
  {
    method: 'GET',
    path: '/v1/me/realms',
    story: ({ request }) => {
      if (!visit) return;
      return admitted(request) ? { status: 200, ...interfaceInventory(interfaceCursors.member) } : absent;
    },
  },
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      if (!visit) return;
      const params = new URL(request.url).searchParams;
      const matches = authors.filter(
        (author) => params.get('ids')?.split(',').includes(author.id) || params.get('handle') === author.handle,
      );
      if (matches.length) return { status: 200, accounts: matches, next: null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/posts\/([^/]+)\/fic$/,
    story: ({ request, match }) => {
      if (!visit) return;
      const record = visit.records.get(match![1]!);
      if (!admitted(request) || !record || (record.parentId && !visit.records.has(record.parentId))) return absent;
      const params = new URL(request.url).searchParams;
      const view = params.get('view');
      const revisionId = params.get('revisionId');
      const query: FicDisclosure | undefined =
        view === 'card'
          ? { view }
          : (view === 'details' || view === 'remark') && revisionId
            ? { view, revisionId }
            : undefined;
      if (!query) return absent;
      if (visit.changed && view === 'details') {
        visit.changed = false;
        record.revisionId = id(19);
        record.fic.waiting = { ...canon, chapter: 12 };
      }
      const body = presentFicPost(record, record.fic, query);
      return body ? { status: 200, __responseBody: body } : absent;
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)\/posts\/([^/]+)\/location$/,
    story: ({ request, match }) => {
      if (!visit || !visit.records.has(match![2]!)) return;
      return admitted(request) ? { status: 200, cursor: null } : absent;
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/threads\/([^/]+)(\/reading-page)?$/,
    story: async ({ request, match }) => {
      if (!visit) return;
      const records = Array.from(visit.records.values()).filter((item) => item.threadId === match![1]);
      const first = records.find((item) => !item.parentId);
      if (!first) return;
      if (!admitted(request)) return absent;
      const thread = await opening(first);
      if (!match![2]) return { status: 200, thread };
      const page = authoredReadingPage(
        thread,
        await Promise.all(records.filter((item) => item.parentId).map(neutral)),
        authors.map(({ id, displayName, handle }) => ({ id, displayName, handle, avatar: null })),
      );
      page.viewer = { kind: 'account', id: storyAccountId() };
      const sources = [page.thread.firstPost, ...page.replies.items].flatMap((post, pageIndex) => {
        const mention = visit?.records.get(post.id)?.fic.words.mention;
        if (!mention || post.availability !== 'available') return [];
        return [
          {
            pageIndex,
            postId: post.id,
            threadId: post.threadId,
            revisionId: post.revisionId,
            sha256: post.sha256,
            references: [mention],
            overflow: false,
          },
        ];
      });
      page.mentions = {
        state: 'current',
        retryable: false,
        overflow: false,
        sources,
        identities: authors
          .filter((item) => sources.some((source) => source.references.includes(item.id)))
          .map((item) => ({ id: item.id, state: 'active', handle: item.handle })),
      };
      prepareLinkedDiscussion(request, page);
      return { status: 200, __responseBody: page };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/(?:threads|threads\/([^/]+)\/posts|posts\/([^/]+)\/revisions)$/,
    story: async ({ request, match }) => {
      const active = visit;
      if (!active) return;
      const body = (await request.clone().json()) as {
        placeId?: string;
        parentId?: string;
        fic?: FicAttachment;
        body: unknown;
        title?: string;
      };
      const fic = body.fic;
      if (!fic) return;
      if (
        !admitted(request) ||
        !isFicAttachment(fic) ||
        fic.realmId !== realmId ||
        fic.realmRevisionId !== interfaceRealmHome(true).realm.headRevisionId
      )
        return absent;
      const prior = match![2] ? active.records.get(match![2]) : undefined;
      const parent = body.parentId ? active.records.get(body.parentId) : undefined;
      if (
        match![2] &&
        (!prior ||
          prior.authorId !== storyAccountId() ||
          request.headers.get('if-match') !== JSON.stringify(prior.revisionId))
      )
        return conflict;
      if (match![1] && (!parent || parent.threadId !== match![1] || parent.revisionId !== fic.parentRevisionId))
        return conflict;
      if (!prior && !parent && (body.placeId !== realmId || body.title !== ficTitle)) return conflict;
      const post: Record = {
        threadId: prior?.threadId ?? parent?.threadId ?? id(++active.serial),
        postId: prior?.postId ?? id(++active.serial),
        authorId: storyAccountId(),
        revisionId: id(++active.serial),
        createdAt: prior?.createdAt ?? new Date().toISOString(),
        fic,
        ...(parent ? { parentId: parent.postId } : prior?.parentId ? { parentId: prior.parentId } : {}),
      };
      active.records.set(post.postId, post);
      return parent || prior
        ? { status: prior ? 200 : 201, post: await neutral(post) }
        : { status: 201, thread: await opening(post) };
    },
  },
  {
    method: 'DELETE',
    path: /^\/v1\/posts\/([^/]+)$/,
    story: ({ request, match }) => {
      if (!visit) return;
      const item = visit.records.get(match![1]!);
      if (!item) return;
      if (!admitted(request) || item.authorId !== storyAccountId()) return absent;
      visit.records.delete(item.postId);
      return { status: 204 };
    },
  },
];
