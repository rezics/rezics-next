import { storyKernelOrigin } from '../../../.storybook/kernel-origin';
import { narrationQuestion, type BookScenario } from '../../kernel/fake/book-showcase';
import { ratingsFixtures } from '../../kernel/fake/ratings';
import {
  book,
  bookId,
  bookGroupTotal as total,
  readingGroupNames as clubs,
  numberedClub,
  bookGroupIndex as groupIndex,
} from '../../kernel/fixtures/book-showcase';
import recorded from '../../kernel/recorded/realm.json';
import { QUESTION } from '../../ratings/question-ids';
import { reviewMembership } from './review-membership';

const number = (index: number) => String(index).padStart(5, '0');
export const firstClub = clubs[0]!;
export const lastClub = 'Northlight Reading Club 10000';
export const lastQuestion = 'Voice 10000 · Do the narrators sound distinct?';
export const firstIntroduction = 'Close readings of memory and point of view in contemporary fiction.';
const introductions = [
  firstIntroduction,
  'A monthly discussion of mysteries, clues and endings.',
  'Read in parallel and compare the voice, rhythm and language of different editions.',
  'Maps and illustrations that change how we read a novel.',
];
function community(index: number) {
  const club = numberedClub(index);
  const summary =
    introductions[index - 1] ??
    [
      'A chapter at a time, with an emphasis on unreliable narrators.',
      'Readers comparing coastal cities in fiction.',
      'An evening reading group for speculative fiction.',
    ][index % 3]!;
  return { ...club, summary };
}
const angles = [
  {
    ...narrationQuestion,
    id: bookId(9823),
    realmId: community(4).id,
    label: 'Can you follow the journey on the map?',
    meaning: 'Consider how the maps and illustrations support the text.',
  },
  {
    ...narrationQuestion,
    id: bookId(9824),
    realmId: community(3).id,
    label: 'Does the translation keep the rhythm of the original?',
    meaning: 'Compare the voice of the two narrators in both editions.',
    scale: { min: 0, max: 5, displayStep: 1 },
  },
  narrationQuestion,
  {
    ...narrationQuestion,
    id: bookId(9820),
    realmId: community(2).id,
    label: 'How well does the finale work?',
    meaning: 'Consider how the two journeys fit together in the last chapter.',
    scale: { min: 1, max: 10, displayStep: 1 },
  },
  {
    ...narrationQuestion,
    id: bookId(9821),
    label: 'Pacing',
    meaning: 'How well do the interludes fit the main story?',
  },
  {
    ...narrationQuestion,
    id: bookId(9822),
    label: 'Pacing',
    meaning: 'How naturally does time pass between chapters?',
  },
];
function voice(index: number) {
  return {
    ...narrationQuestion,
    id: bookId(200_000 + index),
    realmId: community(total).id,
    label: 'Voice ' + number(index) + ' · Do the narrators sound distinct?',
  };
}
function point(id: string) {
  const n = Number(id.slice(-12)) - 200_000;
  const index = n >= 1 && n <= total && id === bookId(200_000 + n) ? n : 0;
  return index ? voice(index) : angles.find((row) => row.id === id);
}
const normalize = (text: string) => text.normalize('NFKC').toLowerCase();

/** Generate only the requested window. A prefix seek uses ordered fixture keys even for the last entry. */
function windowOf<T>(
  size: number,
  row: (index: number) => T,
  cursor: string | null,
  limit: number,
  prefix = '',
  label?: (item: T) => string,
) {
  let start = cursor ? Number(cursor.slice('window.'.length)) : 1;
  if (prefix && label && !cursor) {
    let end = size + 1;
    while (start < end) {
      const mid = Math.floor((start + end) / 2);
      if (normalize(label(row(mid))) < prefix) start = mid + 1;
      else end = mid;
    }
  }
  const rows: T[] = [];
  for (let index = start; index <= size && rows.length <= limit; index++) {
    const item = row(index);
    if (label && !normalize(label(item)).startsWith(prefix)) break;
    rows.push(item);
  }
  return { rows: rows.slice(0, limit), next: rows.length > limit ? 'window.' + (start + limit) : null };
}

/** The mock speaks the native protocols, including point reads that check the selected pair. */
export function prepareBookRatingDirectory(scenario: BookScenario) {
  const previous = globalThis.fetch;
  const sparse = scenario === 'rating-directory-sparse';
  const large = scenario === 'rating-directory' || sparse;
  const size = large ? total : clubs.length;
  const captured = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const { origin, pathname: path, searchParams: params } = new URL(req.url);
    if (origin !== storyKernelOrigin) return previous(input, init);
    const cursor = params.get('cursor');
    const primary = '/v1/subjects/' + book.id + '/ratings';
    if (path === primary + '/populations' && params.get('question') === QUESTION) {
      const { rows, next } = windowOf(size, community, cursor, 20);
      return Response.json({ populations: rows.map(({ id }) => ({ population: id, count: 82 })), next });
    }
    if (path === '/v1/realms:labels' && req.method === 'POST') {
      const { ids } = (await req.clone().json()) as { ids: string[] };
      const visible = ids.map(groupIndex).filter((index) => index > 0 && index <= size);
      if (visible.length === ids.length) return Response.json({ realms: visible.map(community) });
    }
    if (path === '/v1/subjects:search' && req.method === 'POST') {
      const body = (await req.clone().json()) as {
        text?: string;
        filter?: { kind?: { in?: string[] } };
        limit?: number;
        cursor?: string;
      };
      if (body.filter?.kind?.in?.[0] === 'realm' && body.text) {
        const term = normalize(body.text);
        const match = /^(?:northlight(?: reading(?: club)?)?\s*)?(\d*)$/.exec(term);
        const query = match ? 'northlight reading club ' + match[1] : term;
        const found = clubs
          .map((_, index) => community(index + 1))
          .filter((row) => normalize(row.title).includes(term));
        const batch =
          large && (match || 'northlight reading club '.startsWith(term))
            ? windowOf(
                total - clubs.length,
                (index) => community(index + clubs.length),
                body.cursor ?? null,
                body.limit ?? 10,
                query,
                (row) => row.title,
              )
            : { rows: found, next: null };
        return Response.json({
          hits: batch.rows.map((group) => ({
            key: {
              owner: 'community',
              kind: 'realm',
              id: group.id,
              route: Number.parseInt(group.id.slice(24, 28), 16),
            },
            summary: { kind: 'realm', value: group },
          })),
          kinds: { values: [], next: null },
          next: batch.next,
          as_of: '2026-11-10T12:00:00.000Z',
        });
      }
    }
    if (path.startsWith('/v1/realmAddresses/')) {
      const address = path.split('/').pop()!;
      const index = address === 'tide-archive' ? 1 : Number(address.replace(/^northlight-/, ''));
      if (index >= 1 && index <= size && community(index).address === address)
        return Response.json({ realmId: community(index).id });
    }
    if (path.startsWith('/v1/realms/')) {
      const id = path.slice('/v1/realms/'.length);
      const index = groupIndex(id);
      if (index >= 1 && index <= size) {
        const group = community(index);
        return Response.json({
          realm: {
            ...recorded.realm,
            realmId: id,
            title: group.title,
            address: group.address,
            summary: group.summary,
            state: 'active',
          },
        });
      }
    }
    if (path === '/v1/follows' && req.headers.has('authorization') && params.get('targetType') === 'realm' && large) {
      const { rows, next } = windowOf(size, community, cursor, 20);
      return Response.json({
        follows: rows.map(({ id }) => ({
          targetId: id,
          targetType: 'realm',
          state: 'following',
          target: { id },
          destination: { kind: 'realm', realmId: id },
        })),
        next,
      });
    }
    if (path === '/v1/me/realms' && req.headers.has('authorization')) {
      const { rows, next } = windowOf(size, community, cursor, 20);
      return Response.json({
        items: rows.map((row) => {
          const item = reviewMembership(row.id, row.title);
          return { ...item, current: { ...item.current, description: row.summary } };
        }),
        next,
      });
    }
    if (path === '/v1/rating-questions/work') {
      const prefix = normalize(params.get('prefix') ?? '');
      // The first scan can contain only sources the current reader cannot see.
      if (sparse && !prefix && !cursor) return Response.json({ rows: [], next: 'window.1' });
      const limit = Math.min(Number(params.get('limit') ?? 20), 20);
      const page = windowOf(
        angles.length + (large ? total : 0),
        (index) => angles[index - 1] ?? voice(index - angles.length),
        cursor,
        limit,
        prefix,
        (row) => row.label,
      );
      return Response.json({
        rows: page.rows.map((question) => ({
          question: { ...question, canonicalLabel: question.label, labelRevision: 1 },
          community: community(groupIndex(question.realmId)),
        })),
        next: page.next,
      });
    }
    if (path === '/v1/rating-questions' && params.get('grain') === 'work' && params.has('realm')) {
      const index = groupIndex(params.get('realm')!);
      const prefix = normalize(params.get('prefix') ?? '');
      const limit = Math.min(Number(params.get('limit') ?? 20), 20);
      if (index === total && large) {
        const found = windowOf(total, voice, cursor, limit, prefix, (row) => row.label);
        return Response.json({ ratingQuestions: found.rows, next: found.next });
      }
      if (index)
        return Response.json({
          ratingQuestions: angles.filter(
            (row) => row.realmId === community(index).id && normalize(row.label).startsWith(prefix),
          ),
          next: null,
        });
    }
    if (path.startsWith('/v1/rating-questions/')) {
      const row = point(path.slice('/v1/rating-questions/'.length));
      if (row && row.id !== narrationQuestion.id) return Response.json(row);
    }
    if (path === primary && params.getAll('population').length === 1) {
      const population = params.get('population')!;
      const question = params.get('question')!;
      const index = groupIndex(population);
      if (index && (question === QUESTION || point(question)?.realmId === population)) {
        const members = ratingsFixtures['subject-ratings-realms'].aggregate.figures[2]!;
        const figure =
          question === QUESTION
            ? { ...members, population }
            : { population, count: 0, freshness: { asOf: null, updating: false } };
        return Response.json({ subject: book.id, question, figures: [figure] });
      }
    }
    return previous(input, init);
  }) as typeof fetch;
  globalThis.fetch = captured;
  return () => {
    if (globalThis.fetch === captured) globalThis.fetch = previous;
  };
}
