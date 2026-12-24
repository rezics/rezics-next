import type { FakeRoute } from '../fake-modules';
import collections from '../recorded/library-collections.json';
import book from '../recorded/subject-page.json';
import { game, gameSummary } from '../fixtures/game-showcase';
import { likeReader } from './like-choice';
import { collectionStoryMembers } from './collection-stories';
import { bookReviewMembers, mediaReviewMembers } from '../fixtures/collection-showcase';
import { fixtureId, fixtureWindow } from './collection-search-window';

// The owner list reports occurrences. Retrying the same command must not increment the count twice.
let visit: Map<string, { keys: Set<string>; visibility: string; publishOnAdd: boolean }> | undefined;

type OwnerResponse = 'counts' | 'denied' | 'library' | 'game' | 'first';
function detailedVisit(response: OwnerResponse | undefined) {
  return response === 'library' || response === 'game' || response === 'first';
}
let ownerResponse: OwnerResponse | undefined;

const club = [
  ['Harbour club', 'schema:VideoGame', 'Play together on Sundays.'],
  ['Adaptations', null, 'Compare the original with the screen version.'],
  ['Harbour club', 'schema:Book', 'Read in chapter order.'],
  ['Books in translation', 'schema:Book', null],
  ['For a rainy day', null, null],
  ...Array.from({ length: 22 }, (_, i) => [`Reading log · ${2026 - i}`, 'schema:Book', null] as const),
] as const;
function shelf(
  title: string,
  presentationKind: string | null,
  description: string | null,
  index: number,
  visibility: string,
) {
  return {
    ...collections.collections[0]!,
    id: fixtureId('collection', 7200 + index),
    title,
    description,
    presentationKind,
    presentationKindSource: presentationKind ? 'owner' : 'mixed',
    visibility,
    curatorAccountId: likeReader,
    curator: { ...collections.collections[0]!.curator, id: likeReader },
  };
}
const library = club.map(([title, presentationKind, description], index) =>
  shelf(title, presentationKind, description, index, index === 1 ? 'public' : 'private'),
);
const creations = new Map<string, string>();
export async function createSubjectCollectionFixture(request: Request) {
  if (!detailedVisit(ownerResponse) || !visit || !request.headers.has('authorization')) return;
  const key = request.headers.get('idempotency-key');
  if (!key) return { status: 400, code: 'invalid_request' };
  const replay = creations.get(key);
  if (replay) return { status: 201, collection: { id: replay } };
  const { title, presentationKind, description, visibility } = (await request.json()) as {
    title: string;
    presentationKind: string | null;
    description: string | null;
    visibility: string;
  };
  const row = shelf(title, presentationKind, description, library.length, visibility);
  library.push(row);
  visit.set(row.id, { keys: new Set<string>(), visibility, publishOnAdd: false });
  creations.set(key, row.id);
  return { status: 201, collection: { id: row.id } };
}
const original = collectionStoryMembers.find((row) => row.subjectId === book.subject)!;
function placement(index: number, locale = 'en') {
  if (ownerResponse === 'game')
    return {
      id: fixtureId('occurrence', index),
      subjectId: game.id,
      subject: gameSummary(game.id, locale),
      note: null,
      addedAt: original.addedAt,
    };
  return { ...original, id: fixtureId('occurrence', index), note: null };
}
function contents(index: number, locale: string) {
  const items =
    index >= club.length
      ? []
      : index === 0
        ? mediaReviewMembers(locale).filter((item) => item.subject?.type === 'schema:VideoGame')
        : index === 1
          ? [
              { ...original, note: 'Start with the original.' },
              ...mediaReviewMembers(locale).slice(0, 3),
              { ...original, note: 'Read again after watching the adaptation.' },
            ]
          : index === 3
            ? [original, ...bookReviewMembers(locale).slice(0, 2)]
            : bookReviewMembers(locale);
  const keys = visit?.get(library[index]!.id)?.keys;
  return [
    ...items.map((row, i) => ({ ...row, id: fixtureId('occurrence', 72000 + index * 100 + i) })),
    ...[...(keys ?? [])].map((_, i) => placement(80000 + index * 100 + i, locale)),
  ];
}

export function prepareSubjectCollections(publishOnAdd = false, response?: OwnerResponse) {
  library.length = club.length;
  creations.clear();
  const current = new Map(
    (response === 'first' ? [] : detailedVisit(response) ? library : collections.collections).map(
      ({ id, visibility }) => [id, { keys: new Set<string>(), visibility, publishOnAdd }] as const,
    ),
  );
  visit = current;
  ownerResponse = response;
  return () => {
    if (visit === current) {
      visit = undefined;
      ownerResponse = undefined;
    }
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/subjects/${book.subject}/collections`,
    story: () => {
      if (!visit) return;
      if (detailedVisit(ownerResponse)) {
        const rows = library.flatMap((row, index) => {
          if (!visit?.has(row.id) || row.visibility !== 'public') return [];
          const multiplicity = contents(index, 'en').filter((item) => item.subjectId === book.subject).length;
          return multiplicity
            ? [{ id: row.id, title: row.title, curatorAccountId: likeReader, curator: row.curator, multiplicity }]
            : [];
        });
        return { status: 200, next: null, count: { value: rows.length, exact: true }, collections: rows };
      }
      const row = collections.collections.find((item) => item.visibility === 'public')!;
      return {
        status: 200,
        next: null,
        count: { value: 1, exact: true },
        collections: [
          {
            id: row.id,
            title: row.title,
            curatorAccountId: likeReader,
            curator: { ...row.curator, id: likeReader },
            multiplicity: 1 + visit.get(row.id)!.keys.size,
          },
        ],
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => {
      const commands = visit;
      if (
        !commands ||
        !request.headers.has('authorization') ||
        new URL(request.url).searchParams.get('curatorAccountId') !== likeReader
      )
        return;
      if (ownerResponse === 'denied') return { status: 403, code: 'forbidden' };
      if (detailedVisit(ownerResponse)) {
        const query = new URL(request.url).searchParams;
        const prefix = query.get('title')?.normalize('NFKC').toLowerCase() ?? '';
        const matched = library.filter((item) => commands.has(item.id) && item.title.toLowerCase().startsWith(prefix));
        if (prefix) matched.sort((a, b) => a.title.localeCompare(b.title));
        const page = fixtureWindow(
          { key: `chooser-${prefix}`, size: matched.length },
          query.get('cursor'),
          Number(query.get('limit') ?? 20),
          (i) => {
            const row = matched[i]!;
            const members = contents(library.indexOf(row), 'en');
            return {
              ...row,
              memberCount: members.length,
              ...(query.get('preview') === '3'
                ? {
                    previewStatus: 'ready',
                    previewMembers: members.slice(0, 3).map(({ subject, subjectId }) => ({ subject, subjectId })),
                  }
                : {}),
            };
          },
        );
        if (!page) return { status: 409, code: 'stale_cursor' };
        return {
          status: 200,
          collections: page.rows,
          next: page.next,
          ownerAccountId: likeReader,
          ownerManagement: 'owner',
        };
      }
      const rows = collections.collections.map((row) => ({
        ...row,
        curatorAccountId: likeReader,
        curator: { ...row.curator, id: likeReader },
        visibility: commands.get(row.id)!.visibility,
        memberCount: row.memberCount + commands.get(row.id)!.keys.size,
      }));
      if (ownerResponse === 'counts') {
        const empty = rows[0]!;
        const incomplete = { curatorAccountId: likeReader, curator: empty.curator, visibility: 'private' };
        return {
          status: 200,
          next: null,
          collections: [
            { ...incomplete, id: '01a17a3b-6ef3-71cc-80d0-f4ccb5814bda', title: 'Missing classification' },
            { ...empty, memberCount: commands.get(empty.id)!.keys.size },
            { ...rows[1]!, membershipKind: 'curated', memberCount: undefined },
          ],
        };
      }
      return { status: 200, next: null, collections: rows };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/collections\/([^/]+)(\/members)?$/,
    story: ({ request, match }) => {
      if (!detailedVisit(ownerResponse)) return;
      const index = library.findIndex((row) => row.id === match?.[1]);
      if (index < 0 || !visit?.has(library[index]!.id)) return;
      const row = library[index]!;
      if (row.visibility === 'private' && !request.headers.has('authorization'))
        return { status: 404, code: 'not_found' };
      const members = contents(index, request.headers.get('accept-language')?.split(',')[0] ?? 'en');
      if (!match?.[2]) return { status: 200, collection: { ...row, memberCount: members.length } };
      const page = fixtureWindow(
        { key: `items-${index}`, size: members.length },
        new URL(request.url).searchParams.get('cursor'),
        6,
        (i) => members[i]!,
      );
      return page ? { status: 200, members: page.rows, next: page.next } : { status: 409, code: 'stale_cursor' };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/collections\/([^/]+)\/members$/,
    story: async ({ request, match }) => {
      const commands = visit?.get(match?.[1] ?? '');
      if (!commands || !request.headers.has('authorization')) return;
      const key = request.headers.get('idempotency-key');
      const body = (await request.json()) as { subjectId?: string; expectedVisibility?: string };
      if (!key || body.subjectId !== (ownerResponse === 'game' ? game.id : book.subject))
        return { status: 400, code: 'invalid_request' };
      if (!commands.keys.has(key)) {
        if (commands.publishOnAdd) commands.visibility = 'public';
        if (commands.visibility !== body.expectedVisibility) return { status: 409, code: 'conflict' };
        commands.keys.add(key);
      }
      const index = detailedVisit(ownerResponse)
        ? library.findIndex((row) => row.id === match?.[1])
        : 100 + collections.collections.findIndex((row) => row.id === match?.[1]);
      const { id, subjectId, note, addedAt } = placement(80000 + index * 100 + [...commands.keys].indexOf(key));
      return { status: 201, member: { id, subjectId, note, addedAt } };
    },
  },
];
