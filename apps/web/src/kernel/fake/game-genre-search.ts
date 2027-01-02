import { parseFilter, readGameGenreFilter, walkFilter, type FilterDocument } from '@rezics/filter';
import type { Fixtures, KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';
import { gameStorySubjects, gameSummary } from '../fixtures/game-showcase';
import { releaseDateFacts, selected, visualNovelSubjects } from './game-genre-selector';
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
      !Array.isArray(body.properties) ||
      (genre && (genre === 'all' || body.properties.length !== 1 || body.properties[0] !== 'schema:datePublished'))
    )
      return unsupported;
    const byId = new Map(fixtures.subjects.map((subject) => [subject.id, subject]));
    const properties: string[] = body.properties;
    return {
      status: 200,
      subjects: page.subjects.map((hit) => ({
        ...hit,
        facts: Object.fromEntries(
          properties.map((property) => {
            const subject = byId.get(hit.id)!;
            if (property === 'schema:datePublished') return [property, releaseDateFacts(subject)];
            return [
              property,
              selected(subject, property)
                .flatMap(({ value }) => {
                  const target = value.type === 'value' && typeof value.content === 'string' && byId.get(value.content);
                  return target ? [{ kind: 'item', id: target.id, labels: target.labels }] : [];
                })
                .slice(0, 3),
            ];
          }),
        ),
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
