import type { KernelClient } from '@rezics/client';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { parseSubjectFilter, type SubjectFilter } from '@rezics/filter';
import { dependencyUnavailable, problem } from '../media/kernel';
import type { Release } from '../subject/definitions';
import { conditionTypeExtends } from './condition-concept-model';
import type { SuggestQuery } from './suggestions';

export type PickerScope = Pick<SuggestQuery, 'filter' | 'release' | 'picker'>;

export function pickerReadFailure(result: {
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

export function restartPicker(): never {
  throw problem(409, 'search_restart_required', 'Search definitions changed');
}

function quotationSources(release: Release) {
  const targets = release.properties['schema:about']?.targets;
  if (!targets?.length) throw dependencyUnavailable();
  return (type: string) => targets.some((base) => conditionTypeExtends(release.types, type, base));
}

/** Only the two unfiltered picker modes may narrow a closed Search to the public catalogue. */
async function pickerScope(
  client: KernelClient,
  query: PickerScope,
  release: Release,
  id: string | undefined,
  signal: AbortSignal,
) {
  const filter = parsePredicate(query.filter);
  if (filter && query.picker) throw problem(400, 'invalid_request', 'Conflicting picker scope');
  const types = filter && 'type' in filter ? filter.type.in : undefined;
  // A Subject read proves visibility and Type. It cannot prove a resource or statement predicate.
  if (id !== undefined && filter && !types) throw problem(422, 'unsupported_query', 'A scoped search is required');
  if (types?.some((type) => !Object.hasOwn(release.types, type))) restartPicker();
  const publicBooks =
    types &&
    new Set(types).size === types.length &&
    types.every((type) => BOOK_CATALOGUE_TYPES.some((book) => book === type));
  if (!publicBooks && (id !== undefined || query.picker)) {
    const access = await client.platform.exposure.get({ fetch: { signal, cache: 'no-store' } });
    signal.throwIfAborted();
    if (access.error || access.status !== 200) pickerReadFailure(access);
    if (!Array.isArray(access.data?.admitted)) throw dependencyUnavailable();
    if (!access.data.admitted.includes('search')) {
      if (!query.picker) throw problem(403, 'platform_closed', 'Search is closed');
      return { type: { in: BOOK_CATALOGUE_TYPES } };
    }
  }
  if (query.picker !== 'work' || id !== undefined) return filter;
  // Match Kernel's concrete quotation sources, including inherited parts.
  const works = Object.keys(release.types).filter(quotationSources(release));
  if (!works.length) throw dependencyUnavailable();
  return { type: { in: works } };
}

/** Recheck the current release and Search admission for both an exact Subject and a continued search. */
export async function preparePickerRead(
  client: KernelClient,
  query: PickerScope,
  id: string | undefined,
  signal: AbortSignal,
  readRelease: () => Promise<Release>,
) {
  signal.throwIfAborted();
  const release = await readRelease();
  signal.throwIfAborted();
  if (!release.digest) throw dependencyUnavailable();
  if (query.release && release.digest !== query.release) restartPicker();
  const filter = await pickerScope(client, query, release, id, signal);
  const targets = filter && 'type' in filter ? filter.type.in : undefined;
  // Match the concrete Types in the native Subject predicate, independently of cover metadata.
  const admitted =
    query.picker === 'work' && !filter
      ? quotationSources(release)
      : (type: string) => !targets || targets.some((target) => target === type);
  signal.throwIfAborted();
  const fetch = { signal, cache: 'no-store', redirect: 'manual' } as const;
  return { release, filter, admitted, fetch };
}
