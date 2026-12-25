import { publicPostText } from '../../features/pages/document-excerpt';
import type { PublicationThreadsResponse, RealmThreadTagPage } from '@rezics/client';
import { fakeAdmitted } from '../fake-admissions';
import type { FakeRoute } from '../fake-modules';
import { peopleReadingId } from './people-reading';
import { interfaceRealmDiscussionThreads, interfaceRealmId, newestRealmDiscussions } from './realm-home-interface';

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
  discussions: indexes.map((position) => {
    const { id, title, boardId } = interfaceRealmDiscussionThreads[position]!;
    return { id, title, boardId };
  }),
}));
export const translationTag = concepts[4]!;
export const japaneseConcept = { id: peopleReadingId(41), name: 'Japanese' };
// The existing release-fidelity edition is a catalogue hit, but cannot identify a tag.
const japaneseEdition = {
  id: '00000000-0000-4000-8000-00000000a101',
  type: 'bf:Instance',
  labels: { en: 'Japanese paperback' },
  summary: null,
};
const expired = { status: 400, code: 'invalid_cursor' };

// Only the mounted discovery story supplies these global hits. The Realm's threadTags
// read still decides whether a selected Concept has any matching discussions.
let lookups: string[] | undefined;
export function prepareTagSuggestions() {
  const visit: string[] = [];
  lookups = visit;
  return () => {
    if (lookups === visit) lookups = undefined;
  };
}

export function tagSuggestionQueries() {
  return lookups?.slice();
}

// Only the paging visit splits the directory and the selected discussions into three short windows.
const notes = concepts[1]!;
export const pagingNotes = {
  ...notes,
  discussions: [notes.discussions[0]!, translationTag.discussions[1]!, notes.discussions[1]!],
};
const pagingConcepts = concepts.map((concept) => (concept.id === pagingNotes.id ? pagingNotes : concept));
const tagWindows = [
  { cursor: null, rows: pagingConcepts.slice(0, 3) },
  { cursor: 'more_tags', rows: pagingConcepts.slice(3, 5) },
  { cursor: 'last_tags', rows: pagingConcepts.slice(5) },
];
const threadCursors = [null, 'more_topics', 'last_topics'];
let pagingVisit: symbol | undefined;

export function prepareTagPaging() {
  const visit = Symbol();
  pagingVisit = visit;
  return () => {
    if (pagingVisit === visit) pagingVisit = undefined;
  };
}

function pagedTags(params: URLSearchParams) {
  const directory = tagWindows.findIndex(({ cursor }) => cursor === params.get('tagCursor'));
  const selected = pagingConcepts.find(({ id }) => id === params.get('tag'));
  const result = threadCursors.indexOf(params.get('threadCursor'));
  if (directory < 0 || result < 0 || (result > 0 && selected !== pagingNotes)) return expired;
  const page = {
    realmId: interfaceRealmId,
    tags: tagWindows[directory]!.rows.map(({ id, name, discussions }) => ({
      id,
      name,
      minimumTopicCount: discussions.length,
    })),
    nextTagCursor: tagWindows[directory + 1]?.cursor ?? null,
    selection:
      selected === pagingNotes
        ? {
            ...pagingNotes,
            discussions: pagingNotes.discussions.slice(result, result + 1),
            nextThreadCursor: threadCursors[result + 1] ?? null,
          }
        : selected
          ? { ...selected, nextThreadCursor: null }
          : null,
  } satisfies RealmThreadTagPage;
  return { status: 200, ...page };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects:suggest',
    story: ({ request }) => {
      if (!lookups || !fakeAdmitted.includes('realm_thread_tags')) return;
      const params = new URL(request.url).searchParams;
      const query = params.get('q')?.trim() ?? '';
      lookups.push(query);
      const concept = [translationTag, japaneseConcept].find(({ name }) => name === query);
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
      const rows =
        params.has('questionsOnly') || params.has('questionStatus')
          ? []
          : ordered.filter((row) =>
              ((row.title ?? '') + ' ' + publicPostText(row.firstPost)).toLowerCase().includes(query),
            );
      const page = {
        ...(params.has('questionStatus') ? { questions: [] } : {}),
        placeId: interfaceRealmId,
        pinnedThreads: [],
        threads:
          cursor === 'sparse'
            ? []
            : cursor === 'older'
              ? rows.slice(-1)
              : hot && rows.length > 3
                ? rows.slice(0, -1)
                : rows,
        next: cursor === 'sparse' || (!cursor && hot && rows.length > 3) ? 'older' : null,
        rankRefreshedAt: hot || sort === 'active' ? '2026-11-02T12:00:00.000Z' : null,
      } satisfies PublicationThreadsResponse;
      return { status: 200, ...page };
    },
  },
  {
    method: 'GET',
    path: `/v1/realms/${interfaceRealmId}/threadTags`,
    story: ({ request }) => {
      if (!request.headers.has('authorization') || !fakeAdmitted.includes('realm_thread_tags')) return { status: 403 };
      const params = new URL(request.url).searchParams;
      if (pagingVisit) return pagedTags(params);
      const tagCursor = params.get('tagCursor');
      if ((tagCursor && tagCursor !== 'more_tags') || params.has('threadCursor')) return expired;
      const selected = concepts.find(({ id }) => id === params.get('tag'));
      const page = {
        realmId: interfaceRealmId,
        tags: (tagCursor ? concepts.slice(6) : concepts.slice(0, 6)).map(({ id, name, discussions }) => ({
          id,
          name,
          minimumTopicCount: discussions.length,
        })),
        nextTagCursor: tagCursor ? null : 'more_tags',
        selection: selected ? { ...selected, nextThreadCursor: null } : null,
      } satisfies RealmThreadTagPage;
      return { status: 200, ...page };
    },
  },
];
