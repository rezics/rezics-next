import type { KernelClient } from '@rezics/client';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { parseSubjectFilter, type SubjectFilter } from '@rezics/filter';
import { dependencyUnavailable, problem } from '../media/kernel';
import type { Release } from '../subject/definitions';
import { conditionTypeExtends } from './condition-concept-model';
import { parseCatalogueSearchPage } from './discovery';
import { parsePickerPage, type PickerPage } from './header-search/suggestion-page';
import { SEARCH_CURSOR_LIMIT } from './search-window/history';
import type { SuggestQuery } from './suggestions';

type MatchRequest = {
  locale: string;
  signal: AbortSignal;
  id: string | undefined;
  cursor: string | undefined;
};

function failed(result: {
  status: number;
  headers?: HeadersInit | undefined;
  error?: { value: unknown } | null;
}): never {
  const body = result.error?.value as { code?: unknown } | undefined;
  const error = problem(
    result.status,
    typeof body?.code === 'string' ? body.code : 'dependency_unavailable',
    'Subject lookup unavailable',
  );
  const retry = new Headers(result.headers).get('retry-after');
  if (retry !== null) throw Object.assign(error, { headers: { 'retry-after': retry } });
  throw error;
}

function parsePredicate(filter?: string): SubjectFilter['filter'] | undefined {
  if (filter === undefined) return;
  try {
    return parseSubjectFilter(JSON.parse(filter)).filter;
  } catch {
    throw problem(400, 'invalid_request', 'Invalid picker filter');
  }
}

function restart(): never {
  throw problem(409, 'search_restart_required', 'Search definitions changed');
}

function quotationSources(release: Release) {
  const targets = release.properties['schema:about']?.targets;
  if (!targets?.length) throw dependencyUnavailable();
  return (type: string) => targets.some((base) => conditionTypeExtends(release.types, type, base));
}

/** Only the two unfiltered picker modes may narrow a closed Search to the public catalogue. */
async function pickerScope(client: KernelClient, query: SuggestQuery, release: Release, { id, signal }: MatchRequest) {
  const filter = parsePredicate(query.filter);
  if (filter && query.picker) throw problem(400, 'invalid_request', 'Conflicting picker scope');
  const types = filter && 'type' in filter ? filter.type.in : undefined;
  // A Subject read proves visibility and Type. It cannot prove a resource or statement predicate.
  if (id && filter && !types) throw problem(422, 'unsupported_query', 'A scoped search is required');
  if (types?.some((type) => !Object.hasOwn(release.types, type))) restart();
  const publicBooks =
    types &&
    new Set(types).size === types.length &&
    types.every((type) => BOOK_CATALOGUE_TYPES.some((book) => book === type));
  if (!publicBooks && (id || query.picker)) {
    const access = await client.platform.exposure.get({ fetch: { signal, cache: 'no-store' } });
    signal.throwIfAborted();
    if (access.error || access.status !== 200) failed(access);
    if (!Array.isArray(access.data?.admitted)) throw dependencyUnavailable();
    if (!access.data.admitted.includes('search')) {
      if (!query.picker) throw problem(403, 'platform_closed', 'Search is closed');
      return { type: { in: BOOK_CATALOGUE_TYPES } };
    }
  }
  if (query.picker !== 'work' || id) return filter;
  // Match Kernel's concrete quotation sources, including inherited parts.
  const works = Object.keys(release.types).filter(quotationSources(release));
  if (!works.length) throw dependencyUnavailable();
  return { type: { in: works } };
}

/** One exact Semantic point or one native Search page. Neither depends on the contents of the prefix. */
export async function readPickerMatches(
  client: KernelClient,
  query: SuggestQuery,
  request: MatchRequest,
  readRelease: () => Promise<Release>,
): Promise<PickerPage> {
  const { locale, signal, id, cursor } = request;
  signal.throwIfAborted();
  if (cursor !== undefined && (!cursor || cursor.length > SEARCH_CURSOR_LIMIT || id))
    throw problem(400, 'invalid_request', 'Invalid picker continuation');
  const release = await readRelease();
  signal.throwIfAborted();
  if (!release.digest) throw dependencyUnavailable();
  if (query.release && release.digest !== query.release) restart();
  const filter = await pickerScope(client, query, release, request);
  const targets = filter && 'type' in filter ? filter.type.in : undefined;
  // Match the concrete Types in the native Subject predicate, independently of cover metadata.
  const admitted =
    query.picker === 'work' && !filter
      ? quotationSources(release)
      : (type: string) => !targets || targets.some((target) => target === type);
  signal.throwIfAborted();
  const fetch = { signal, cache: 'no-store', redirect: 'manual' } as const;
  if (id) {
    const withheld = { subjects: [], types: {}, next: null };
    const result = await client.subjects({ id }).get({
      query: { language: locale, includeViewerActions: false, includeDocuments: false, includeCountMaintenance: false },
      fetch,
    });
    signal.throwIfAborted();
    if (result.status === 404 || result.status === 308) return withheld;
    if (result.error || result.status !== 200) failed(result);
    const subject = result.data?.subject;
    if (!subject) throw dependencyUnavailable();
    if (subject.id.toLowerCase() !== id) return withheld;
    // The revision can predate the active release. Check its primary type against today's field definition.
    if (!Object.hasOwn(release.types, subject.type)) restart();
    if (!admitted(subject.type)) return withheld;
    return parsePickerPage(
      {
        subjects: [{ id, type: subject.type, labels: subject.labels, summary: result.data.summary ?? null }],
        types: { [subject.type]: release.types[subject.type]?.labels ?? {} },
        next: null,
      },
      id,
    );
  }

  const result = await client.subjects.$search.post(
    {
      text: query.q,
      languages: query.languages,
      limit: query.limit,
      descriptions: true,
      ...(filter && { filter }),
      ...(cursor && { cursor }),
    },
    { fetch },
  );
  signal.throwIfAborted();
  if (result.error || result.status !== 200) failed(result);
  const page = parseCatalogueSearchPage(result.data);
  if (!page || page.subjects.length > query.limit) throw dependencyUnavailable();
  const types: PickerPage['types'] = {};
  const subjects = page.subjects.map(({ id, type, labels, summary, facts }) => {
    if (!Object.hasOwn(release.types, type)) restart();
    if (!admitted(type)) throw dependencyUnavailable();
    types[type] = release.types[type]?.labels ?? {};
    const details =
      facts &&
      Object.fromEntries(
        Object.entries(facts).map(([property, values]) => [
          property,
          values.map((value) => (value.kind === 'time' ? { kind: 'time', year: value.year } : value)),
        ]),
      );
    return { id, type, labels, summary, ...(details && { facts: details }) };
  });
  return parsePickerPage({ subjects, types, next: page.next }, undefined, cursor);
}
