import { parseFilter, readGameGenreFilter, walkFilter, type FilterDocument } from '@rezics/filter';
import type { Fixtures, KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';
import { gameStorySubjects, gameSummary } from '../fixtures/game-showcase';
import { releaseDateFacts, visualNovelSubjects } from './game-genre-selector';
import defaultFixtures from '../fixtures.json' with { type: 'json' };
import { isRecord } from './languages';
import { fixtureSearch } from './search';

const defaults = defaultFixtures as unknown as Fixtures;
const works = new Set(['schema:VideoGame', 'schema:SoftwareApplication']);
const story = {
  ...defaults,
  subjects: [
    ...defaults.subjects,
    ...gameStorySubjects
      .filter(({ type }) => works.has(type) || type === 'wd:Q20631656')
      .map((entry) => ({ ...entry, cover: gameSummary(entry.id).cover })),
  ],
};

async function search(request: Request, fixtures: Fixtures): Promise<KernelRecording | undefined> {
  const body: unknown = await request.json().catch(() => undefined);
  if (!isRecord(body) || !isRecord(body.filter) || body.representation !== undefined) return;
  let filter: FilterDocument;
  try {
    filter = parseFilter(body.filter);
  } catch {
    return;
  }
  const genre = readGameGenreFilter(filter);
  const unsupported = { status: 422, code: 'unsupported_query' };
  const types = 'type' in filter && filter.type.in.every((type) => works.has(type)) ? filter.type.in : undefined;
  if (!genre && !types) {
    for (const part of walkFilter(filter))
      if ('saved' in part && part.saved.startsWith('visual-novel/')) return unsupported;
    return;
  }
  if (
    body.cursor !== undefined ||
    body.scope !== undefined ||
    (body.sort !== undefined && body.sort !== 'name' && body.sort !== 'relevance' && body.sort !== 'id') ||
    (body.text !== undefined && typeof body.text !== 'string')
  )
    return unsupported;
  const subjects = genre
    ? visualNovelSubjects(fixtures, genre)
    : fixtures.subjects.filter(({ type }) => types!.includes(type));
  const page = fixtureSearch({ ...fixtures, subjects }, { ...body, filter: undefined });
  if (body.properties !== undefined) {
    if (
      !genre ||
      genre === 'all' ||
      !Array.isArray(body.properties) ||
      body.properties.length !== 1 ||
      body.properties[0] !== 'schema:datePublished'
    )
      return unsupported;
    const byId = new Map(subjects.map((subject) => [subject.id, subject]));
    return {
      status: 200,
      subjects: page.subjects.map((hit) => ({
        ...hit,
        facts: { 'schema:datePublished': releaseDateFacts(byId.get(hit.id)!) },
      })),
      next: page.next,
      as_of: page.as_of,
    };
  }
  return { status: 200, subjects: page.subjects, next: page.next, as_of: page.as_of };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: ({ request }) => search(request, story),
    fixture: ({ request, fixtures }) => search(request, fixtures),
  },
];
