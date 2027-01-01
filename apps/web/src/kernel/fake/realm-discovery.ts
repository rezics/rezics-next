import { publicPostText } from '../../features/pages/document-excerpt';
import type { PublicationThreadsResponse, RealmDiscussionSubjectsPage } from '@rezics/client';
import { fakeAdmitted } from '../fake-admissions';
import type { FakeRoute } from '../fake-modules';
import { classicBooks } from '../fixtures/classic-books';
import { answerSettings } from './answer-policy-state';
import { exampleActivity, searchExampleDiscussions } from './discussion-selection';
import { peopleReadingId, readingModel } from './people-reading';
import {
  clubAccessDenied,
  interfaceRealmDiscussionThreads,
  interfaceRealmId,
  isProtectedClub,
  newestRealmDiscussions,
  realmDiscussionReplies,
} from './realm-home-interface';

// Illustrative native windows for the Readers Across Languages route stories.
const concepts = [
  { name: 'Monthly reading', indexes: [1] },
  { name: 'Notes and annotations', indexes: [1, 3] },
  { name: 'Parallel texts', indexes: [4] },
  { name: 'Rereads', indexes: [2, 3] },
  { name: 'Translation', indexes: [0, 4] },
  { name: 'Childhood favourites', indexes: [2] },
  { name: 'Annotated editions', indexes: [1] },
].map(({ name, indexes }, index) => ({
  id: `01a1a800-0000-7000-8000-00000000010${index}`,
  name,
  type: 'skos:Concept',
  discussions: indexes.map((position) => {
    const { id, title, boardId } = interfaceRealmDiscussionThreads[position]!;
    return { id, title, boardId };
  }),
}));
export const translationConcept = concepts[4]!;
const book = classicBooks[0]!;
export const linkedModel = {
  ...readingModel,
  discussions: translationConcept.discussions,
};
const byType = new Map([
  ['rezics:AIModel', [linkedModel]],
  ['schema:Book', [{ id: book.id, name: book.title.en!, type: 'schema:Book', discussions: concepts[3]!.discussions }]],
  [
    'schema:Person',
    [{ id: book.author.id, name: book.author.label.en!, type: 'schema:Person', discussions: concepts[2]!.discussions }],
  ],
  ['skos:Concept', concepts],
]);
const empty: RealmDiscussionSubjectsPage = {
  realmId: interfaceRealmId,
  types: [],
  subjects: [],
  selection: null,
  discussions: [],
  nextDirectoryCursor: null,
  nextThreadCursor: null,
  coverage: 'current',
};
function directoryRows(rows: typeof concepts) {
  return rows.map(({ id, name, type, discussions }) => ({ id, name, type, minimumTopicCount: discussions.length }));
}

export const japaneseConcept = { id: peopleReadingId(41), name: 'Japanese' };
// This edition can receive a question, but does not match the Concept type.
export const japaneseEdition = {
  id: peopleReadingId(983),
  type: 'bf:Instance',
  labels: { en: 'Japanese paperback' },
  summary: null,
};
const expired = { status: 400, code: 'invalid_cursor' };

// Only the mounted discovery story supplies these global hits. The Realm's discussionSubjects
// read still decides whether a selected Concept has any matching discussions.
let lookups: string[] | undefined;
export function prepareSubjectSuggestions() {
  const visit: string[] = [];
  lookups = visit;
  return () => {
    if (lookups === visit) lookups = undefined;
  };
}

export function subjectSuggestionQueries() {
  return lookups?.slice();
}

// Only the paging visit splits the directory and the selected discussions into three short windows.
const notes = concepts[1]!;
export const pagingNotes = {
  ...notes,
  discussions: [notes.discussions[0]!, translationConcept.discussions[1]!, notes.discussions[1]!],
};
const pagingConcepts = concepts.map((concept) => (concept.id === pagingNotes.id ? pagingNotes : concept));
const subjectWindows = [
  { cursor: null, rows: pagingConcepts.slice(0, 3) },
  { cursor: 'more_subjects', rows: pagingConcepts.slice(3, 5) },
  { cursor: 'last_subjects', rows: pagingConcepts.slice(5) },
];
const threadCursors = [null, 'more_topics', 'last_topics'];
let subjectVisit: { state: 'paging' | 'unavailable' | 'sparse' } | undefined;

export function prepareSubjectVisit(state: 'paging' | 'unavailable' | 'sparse') {
  const visit = { state };
  subjectVisit = visit;
  return () => {
    if (subjectVisit === visit) subjectVisit = undefined;
  };
}

function discussionSubjects(params: URLSearchParams) {
  if (subjectVisit?.state === 'unavailable') return { status: 503, code: 'dependency_unavailable' };
  const type = params.get('subjectType');
  if (!type) return { status: 200, ...empty, types: [...byType.keys()] };
  const directoryCursor = params.get('directoryCursor');
  const threadCursor = params.get('threadCursor');
  const rows = byType.get(type) ?? [];
  const selected = rows.find(({ id }) => id === params.get('subjectId'));
  const paging = subjectVisit?.state === 'paging' && type === 'skos:Concept';
  const windows = paging
    ? subjectWindows
    : [
        { cursor: null, rows: rows.slice(0, 6) },
        ...(rows.length > 6 ? [{ cursor: 'more_subjects', rows: rows.slice(6) }] : []),
      ];
  const index = windows.findIndex((window) => window.cursor === directoryCursor);
  const topic = threadCursors.indexOf(threadCursor);
  const sparse = subjectVisit?.state === 'sparse' && selected?.id === linkedModel.id;
  if (sparse && !threadCursor) return { status: 200, ...empty, nextThreadCursor: threadCursors[1] };
  const paged = (paging && selected?.id === pagingNotes.id) || sparse;
  if (index < 0 || topic < 0 || (topic > 0 && !paged)) return expired;
  const page: RealmDiscussionSubjectsPage = {
    ...empty,
    subjects: directoryRows(windows[index]!.rows),
    nextDirectoryCursor: windows[index + 1]?.cursor ?? null,
    selection: selected ? { id: selected.id, name: selected.name, type } : null,
    discussions: paged && !sparse ? pagingNotes.discussions.slice(topic, topic + 1) : (selected?.discussions ?? []),
    nextThreadCursor: paged && !sparse ? (threadCursors[topic + 1] ?? null) : null,
  };
  return { status: 200, ...page };
}

function realmAnswersEnabled() {
  return (answerSettings.get(interfaceRealmId)?.mode ?? 'off') !== 'off';
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects:suggest',
    story: ({ request }) => {
      if (!lookups || !fakeAdmitted.includes('realm.discussion_subjects')) return;
      const params = new URL(request.url).searchParams;
      const query = params.get('q')?.trim() ?? '';
      lookups.push(query);
      const concept = [translationConcept, japaneseConcept].find(({ name }) => name === query);
      if (!concept) return;
      const limit = Number(params.get('limit'));
      if (!Number.isInteger(limit) || limit < 1 || limit > 10 || params.has('filter')) return;
      const hit = { id: concept.id, type: 'skos:Concept', labels: { en: concept.name }, summary: null };
      return {
        status: 200,
        as_of: new Date().toISOString(),
        subjects: (concept === japaneseConcept ? [japaneseEdition, hit] : [hit]).slice(0, limit),
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/polls`,
    story: ({ request }) => {
      if (!request.headers.has('authorization') || !fakeAdmitted.includes('community_poll_directory'))
        return { status: 403 };
      const status = new URL(request.url).searchParams.get('status');
      if (status !== 'open' && status !== 'closed') return { status: 400 };
      return { status: 200, items: [], next: null };
    },
  },
  {
    method: 'GET',
    path: `/v1/publication-places/${interfaceRealmId}/threads`,
    story: ({ request }) => {
      const params = new URL(request.url).searchParams;
      if (params.get('kind') !== 'discussion') return;
      if (clubAccessDenied(request)) return { status: 404 };
      const answersEnabled = realmAnswersEnabled();
      const status = params.get('replyStatus');
      if (!answersEnabled && status === 'answered') return { status: 400, code: 'invalid_request' };
      const signedIn = request.headers.has('authorization');
      const sort = params.get('sort');
      const hot = sort === 'hot';
      const cursor = params.get('cursor');
      if (cursor && !['sparse', 'older'].includes(cursor)) return expired;
      const ordered = hot
        ? interfaceRealmDiscussionThreads
        : sort === 'oldest'
          ? newestRealmDiscussions.toReversed()
          : newestRealmDiscussions;
      const query = params.get('query')?.toLowerCase() ?? '';
      const rows = ordered
        .filter((row) => !params.has('questionsOnly') || row.question)
        .filter((row) => ((row.title ?? '') + ' ' + publicPostText(row.firstPost)).toLowerCase().includes(query))
        .map((row) => ({ ...row, activity: exampleActivity(realmDiscussionReplies(row.id, signedIn).at(-1)) }))
        .filter((row) => !status || row.activity.replyStatus === status);
      if (sort === 'recent') {
        const at = (row: (typeof rows)[number]) => row.activity.latestReply?.at ?? row.publishedAt ?? row.createdAt;
        rows.sort((a, b) => at(b).localeCompare(at(a)));
      }
      const threads =
        cursor === 'sparse'
          ? []
          : cursor === 'older'
            ? rows.slice(-1)
            : hot && rows.length > 3
              ? rows.slice(0, -1)
              : rows;
      const page = {
        ...(answersEnabled
          ? { questions: threads.map(({ id, activity }) => ({ threadId: id, status: activity.replyStatus })) }
          : {}),
        placeId: interfaceRealmId,
        pinnedThreads: [],
        threads,
        next: cursor === 'sparse' || (!cursor && hot && rows.length > 3) ? 'older' : null,
        rankRefreshedAt: hot || sort === 'active' ? '2026-11-02T12:00:00.000Z' : null,
      } satisfies PublicationThreadsResponse;
      return { status: 200, ...page };
    },
  },
  {
    method: 'POST',
    path: `/v1/publication-places/${interfaceRealmId}/discussion-search`,
    story: ({ request }) => {
      if (clubAccessDenied(request)) return { status: 404 };
      const signedIn = request.headers.has('authorization');
      return searchExampleDiscussions(
        request,
        newestRealmDiscussions,
        (row, { questionsOnly, replyStatus }) => {
          if (questionsOnly && !row.question) return;
          const replies = realmDiscussionReplies(row.id, signedIn);
          if (replyStatus && replyStatus !== exampleActivity(replies.at(-1)).replyStatus) return;
          return replies;
        },
        realmAnswersEnabled(),
      );
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/posts\/([^/]+)\/revisions\/([^/]+)$/,
    story: ({ request, match }) => {
      const signedIn = request.headers.has('authorization');
      const post = newestRealmDiscussions
        .flatMap((row) => [row.firstPost, ...realmDiscussionReplies(row.id, signedIn)])
        .find(({ id }) => id === match?.[1]);
      if (!post) return;
      if (clubAccessDenied(request) || post.revisionId !== match?.[2]) return { status: 404 };
      return { status: 200, post, headers: { etag: JSON.stringify(post.revisionId) } };
    },
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/publicDiscussionSubjects`,
    story: ({ request }) => {
      if (isProtectedClub()) return { status: 404 };
      if (!fakeAdmitted.includes('realm_discussion_directory')) return { status: 403 };
      const page = discussionSubjects(new URL(request.url).searchParams);
      if (!('discussions' in page)) return page;
      return { ...page, discussions: page.discussions.map(({ id, title }) => ({ id, title })) };
    },
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/discussionSubjects`,
    story: ({ request }) => {
      if (clubAccessDenied(request)) return { status: 404 };
      if (!request.headers.has('authorization') || !fakeAdmitted.includes('realm.discussion_subjects'))
        return { status: 403 };
      const params = new URL(request.url).searchParams;
      return discussionSubjects(params);
    },
  },
];
