import { collectionCapabilities } from '../../library/collections/collection-capabilities';
import { musicPlaylists } from './music-showcase';
import type { FakeRoute } from '../fake-modules';
import collections from '../recorded/library-collections.json';
import book from '../recorded/subject-page.json';
import { game, gameSummary } from '../fixtures/game-showcase';
import { likeReader } from './like-choice';
import { collectionStoryMembers, namesakeBook } from './collection-stories';
import { bookReviewMembers, mediaReviewMembers, reviewMember } from '../fixtures/collection-showcase';
import { fixtureId, fixtureWindow } from './collection-search-window';

// The owner list reports occurrences. Retrying the same command must not increment the count twice.
let visit: Map<string, { placements: Map<string, string>; visibility: string; publishOnAdd: boolean }> | undefined;

type OwnerResponse = 'lost-reply' | 'counts' | 'denied' | 'library' | 'game' | 'first' | 'music';
function detailedVisit(response: OwnerResponse | undefined) {
  return (
    response === 'lost-reply' ||
    response === 'music' ||
    response === 'library' ||
    response === 'game' ||
    response === 'first'
  );
}
let ownerResponse: OwnerResponse | undefined;

const club = [
  ['Harbour club', 'schema:VideoGame', 'Play together on Sundays.'],
  ['Adaptations', null, 'Compare the original with the screen version.'],
  ['Harbour club', 'schema:Book', 'Read in chapter order.'],
  ['Harbour club', 'schema:Book', 'Compare the translations.'],
  ['For a rainy day', null, null],
  ...Array.from({ length: 22 }, (_, i) => [`Winter picks · ${2026 - i}`, 'rezics:AnimeRelease', null] as const),
] as const;
function shelf(
  title: string,
  presentationKind: string | null,
  description: string | null,
  index: number,
  visibility: string,
  capabilities: unknown = [],
) {
  return {
    ...collections.collections[0]!,
    id: fixtureId('collection', 7200 + index),
    title,
    description,
    capabilities: collectionCapabilities(capabilities),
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
  const { title, presentationKind, description, visibility, capabilities } = (await request.json()) as {
    capabilities?: unknown;
    title: string;
    presentationKind: string | null;
    description: string | null;
    visibility: string;
  };
  const row = shelf(title, presentationKind, description, library.length, visibility, capabilities);
  library.push(row);
  visit.set(row.id, { placements: new Map<string, string>(), visibility, publishOnAdd: false });
  creations.set(key, row.id);
  return { status: 201, collection: { id: row.id } };
}
function musicSubject(id: string | undefined) {
  if (ownerResponse === 'music')
    return [...musicPlaylists.playlist, ...musicPlaylists.compositions].find((item) => item.id === id);
}
function supportedSubject(id: string | undefined): id is string {
  return (
    !!musicSubject(id) ||
    id === book.subject ||
    (detailedVisit(ownerResponse) && (id === namesakeBook.id || id === game.id))
  );
}
const original = collectionStoryMembers.find((row) => row.subjectId === book.subject)!;
function placement(index: number, subjectId: string, locale = 'en') {
  const subject = musicSubject(subjectId);
  if (subject)
    return {
      id: fixtureId('occurrence', index),
      target: { family: 'subject', id: subjectId },
      subjectId,
      subject,
      note: null,
      addedAt: original.addedAt,
    };
  if (subjectId === namesakeBook.id)
    return { ...reviewMember(namesakeBook, 7241, locale), id: fixtureId('occurrence', index), note: null };
  if (subjectId === game.id)
    return {
      id: fixtureId('occurrence', index),
      target: { family: 'subject', id: game.id },
      subjectId: game.id,
      subject: gameSummary(game.id, locale),
      note: null,
      addedAt: original.addedAt,
    };
  return { ...original, id: fixtureId('occurrence', index), note: null };
}
function initialMembers(index: number, locale: string) {
  if (ownerResponse === 'music' && index === club.length)
    return musicPlaylists.playlist.slice(0, 3).map((subject, i) => placement(7300 + i, subject.id, locale));
  if (index >= club.length) return [];
  if (index === 0) return mediaReviewMembers(locale).filter((item) => item.subject?.type === 'schema:VideoGame');
  if (index === 1)
    return [
      { ...original, note: 'Start with the original.' },
      ...mediaReviewMembers(locale).slice(0, 3),
      { ...original, note: 'Read again after watching the adaptation.' },
    ];
  if (index === 2) return [reviewMember(namesakeBook, 7241, locale), ...bookReviewMembers(locale).slice(1, 3)];
  if (index === 3) return [original, ...bookReviewMembers(locale).slice(0, 2)];
  if (index === 4) return mediaReviewMembers(locale);
  return mediaReviewMembers(locale).filter((item) => item.subject?.type === 'rezics:AnimeRelease');
}
function contents(index: number, locale: string) {
  const items = initialMembers(index, locale);
  const added = visit?.get(library[index]!.id)?.placements.values();
  return [
    ...items.map((row, i) => ({ ...row, id: fixtureId('occurrence', 72000 + index * 100 + i) })),
    ...[...(added ?? [])].map((id, i) => placement(80000 + index * 100 + i, id, locale)),
  ];
}

export function prepareSubjectCollections(publishOnAdd = false, response?: OwnerResponse) {
  library.length = club.length;
  if (response === 'music')
    library.push(
      shelf(
        'Low Water, twice',
        'schema:MusicRecording',
        'Add another take of the opening piece.',
        library.length,
        'public',
      ),
    );
  creations.clear();
  const current = new Map(
    (response === 'first' ? [] : detailedVisit(response) ? library : collections.collections).map(
      ({ id, visibility }) => [id, { placements: new Map<string, string>(), visibility, publishOnAdd }] as const,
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
    path: /^\/v1\/subjects\/([^/]+)\/collections$/,
    story: ({ match }) => {
      const target = match?.[1];
      if (!visit || !supportedSubject(target)) return;
      if (detailedVisit(ownerResponse)) {
        const rows = library.flatMap((row, index) => {
          if (visit?.get(row.id)?.visibility !== 'public') return [];
          const multiplicity = contents(index, 'en').filter((item) => item.subjectId === target).length;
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
            multiplicity: 1 + visit.get(row.id)!.placements.size,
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
        const type = query.get('destinationType');
        const limit = Number(query.get('limit') ?? 20);
        // All three Harbour club lists are older than the first recent window.
        const recent = [library[1]!, ...library.slice(4), library[0]!, library[2]!, library[3]!]
          .filter((item) => commands.has(item.id))
          .sort(
            (a, b) => Number(!!commands.get(b.id)?.placements.size) - Number(!!commands.get(a.id)?.placements.size),
          );
        const promoted =
          type && !prefix
            ? [
                ...recent.filter((item) => item.presentationKind === type).slice(0, 2),
                ...recent.filter((item) => item.presentationKind === null).slice(0, 1),
              ].slice(0, limit - 1)
            : [];
        const matched = prefix
          ? recent
              .filter((item) => item.title.toLowerCase().startsWith(prefix))
              .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
          : [...promoted, ...recent.filter((item) => !promoted.includes(item))];
        const page = fixtureWindow(
          { key: `chooser-${type}-${prefix}`, size: matched.length },
          query.get('cursor'),
          limit,
          (i) => {
            const row = matched[i]!;
            const members = contents(library.indexOf(row), 'en');
            return {
              ...row,
              visibility: commands.get(row.id)!.visibility,
              memberCount: members.length,
              ...(query.get('preview') === '3'
                ? {
                    previewStatus: 'ready',
                    previewMembers: members.slice(0, 3).map(({ subject, subjectId }) => ({
                      target: { family: 'subject' as const, id: subjectId },
                      subject,
                      subjectId,
                    })),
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
        memberCount: row.memberCount + commands.get(row.id)!.placements.size,
      }));
      if (ownerResponse === 'counts') {
        const empty = rows[0]!;
        const incomplete = { curatorAccountId: likeReader, curator: empty.curator, visibility: 'private' };
        return {
          status: 200,
          next: null,
          collections: [
            { ...incomplete, id: '01a17a3b-6ef3-71cc-80d0-f4ccb5814bda', title: 'Missing classification' },
            { ...empty, memberCount: commands.get(empty.id)!.placements.size },
            { ...rows[1]!, membershipKind: 'curated', memberCount: undefined },
          ],
        };
      }
      const prefix = new URL(request.url).searchParams.get('title')?.normalize('NFKC').toLowerCase() ?? '';
      return { status: 200, next: null, collections: rows.filter((row) => row.title.toLowerCase().startsWith(prefix)) };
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
      const body = (await request.json()) as { target?: { family: string; id: string }; expectedVisibility?: string };
      if (!key || body.target?.family !== 'subject' || !supportedSubject(body.target.id))
        return { status: 400, code: 'invalid_request' };
      if (commands.placements.has(key) && commands.placements.get(key) !== body.target.id)
        return { status: 409, code: 'conflict' };
      if (!commands.placements.has(key)) {
        if (commands.publishOnAdd) commands.visibility = 'public';
        if (commands.visibility !== body.expectedVisibility) return { status: 409, code: 'conflict' };
        commands.placements.set(key, body.target.id);
        // Only a replay of this placement can return its receipt after the first reply was lost.
        if (ownerResponse === 'lost-reply') return { status: 503, code: 'unavailable' };
      }
      const index = detailedVisit(ownerResponse)
        ? library.findIndex((row) => row.id === match?.[1])
        : 100 + collections.collections.findIndex((row) => row.id === match?.[1]);
      const { id, subjectId, note, addedAt } = placement(
        80000 + index * 100 + [...commands.placements.keys()].indexOf(key),
        body.target.id,
      );
      return { status: 201, member: { id, subjectId, target: body.target, note, addedAt } };
    },
  },
];
