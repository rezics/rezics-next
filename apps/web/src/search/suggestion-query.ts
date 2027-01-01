import { FILTER_LIMITS, parseSubjectFilter } from '@rezics/filter';
import { conditionTypeExtends } from './condition-targets';
import { requestLanguages } from '../kernel/languages.ts';
import { dependencyUnavailable, problem } from '../media/kernel.ts';
import { validSuggestionText } from './contracts/suggestion-prefix';

export type SuggestQuery = {
  q: string;
  limit: number;
  languages: string[];
  filter?: string;
  picker?: 'subject' | 'work';
  release?: string;
};

const SUGGESTION_LIMIT = 8;

export function validateSuggestQuery(query: SuggestQuery): SuggestQuery {
  if (
    !validSuggestionText(query.q) ||
    !Number.isInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > 10 ||
    query.languages.length < 1 ||
    query.languages.length > 8 ||
    new Set(query.languages).size !== query.languages.length ||
    query.languages.some(
      (language) => language.length > 35 || !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(language),
    ) ||
    (query.filter !== undefined && typeof query.filter !== 'string') ||
    (query.picker !== undefined && (query.filter !== undefined || !['subject', 'work'].includes(query.picker))) ||
    (query.release !== undefined &&
      (typeof query.release !== 'string' || query.release.length < 1 || query.release.length > 256))
  )
    throw problem(400, 'invalid_request', 'Invalid suggestion parameters');
  return query;
}

type PickerTypes = Parameters<typeof conditionTypeExtends>[0];

/** Catalogue target declarations can name structural bases. Search accepts concrete Types only. */
function relationTargets(raw: string | undefined, types: PickerTypes | undefined) {
  let filter;
  try {
    filter = raw && parseSubjectFilter(JSON.parse(raw)).filter;
  } catch {
    throw problem(400, 'invalid_request', 'Invalid relation target');
  }
  if (!filter || !('type' in filter)) throw problem(400, 'invalid_request', 'Expected relation target types');
  if (!types) throw dependencyUnavailable();
  const concrete = new Map<string, string[]>();
  for (const base of filter.type.in) {
    const matching = Object.keys(types).filter((type) => conditionTypeExtends(types, type, base));
    if (!matching.length) throw problem(409, 'search_restart_required', 'Search definitions changed');
    for (const type of matching) {
      const bases = concrete.get(type) ?? [];
      if (!bases.includes(base)) bases.push(base);
      concrete.set(type, bases);
    }
    if (concrete.size > FILTER_LIMITS.in) throw problem(422, 'unsupported_query', 'Too many relation target types');
  }
  return concrete;
}

/** A visible Subject need not carry cover metadata. Membership is proven by the released primary Type. */
export function withPickerTargets<T extends { subjects: readonly { type: string }[] }>(
  page: T,
  targets?: ReadonlyMap<string, string[]>,
) {
  if (!targets) return page;
  const pickerTargets = Object.fromEntries(
    page.subjects.map(({ type }) => {
      const bases = targets.get(type);
      if (!bases) throw dependencyUnavailable();
      return [type, bases];
    }),
  );
  return { ...page, pickerTargets };
}

export function suggestionParameters(
  query: string,
  searchParams: URLSearchParams,
  locale: string,
  types?: PickerTypes,
) {
  const languages = requestLanguages(locale);
  const rawLimit = searchParams.get('limit');
  const filters = searchParams.getAll('filter');
  if (filters.length > 1) throw problem(400, 'invalid_request', 'Use one complete search filter');
  const pickers = searchParams.getAll('picker');
  const picker = pickers[0];
  if (
    pickers.length > 1 ||
    (picker !== undefined && picker !== 'subject' && picker !== 'work' && picker !== 'relation')
  )
    throw problem(400, 'invalid_request', 'Use one picker');
  const releases = [...searchParams.getAll('release'), ...searchParams.getAll('digest')];
  if (releases.length > 1 || (releases.length === 1 && !releases[0]))
    throw problem(400, 'invalid_request', 'Use one definitions release');
  const languagesParam = searchParams.getAll('language');
  const targets = picker === 'relation' ? relationTargets(filters[0], types) : undefined;
  const parameters = validateSuggestQuery({
    q: query,
    limit: rawLimit === null ? SUGGESTION_LIMIT : /^\d+$/.test(rawLimit) ? Number(rawLimit) : NaN,
    languages: languagesParam.length ? languagesParam : languages,
    ...(targets
      ? { filter: JSON.stringify({ type: { in: [...targets.keys()].sort() } }) }
      : filters.length
        ? { filter: filters[0]! }
        : {}),
    ...(picker && picker !== 'relation' ? { picker } : {}),
    ...(releases.length ? { release: releases[0]! } : {}),
  });
  return { parameters, targets };
}
