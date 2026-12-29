import { requestLanguages } from '../kernel/languages.ts';
import { problem } from '../media/kernel.ts';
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

export function suggestionParameters(query: string, searchParams: URLSearchParams, locale: string) {
  const languages = requestLanguages(locale);
  const rawLimit = searchParams.get('limit');
  const filters = searchParams.getAll('filter');
  if (filters.length > 1) throw problem(400, 'invalid_request', 'Use one complete search filter');
  const pickers = searchParams.getAll('picker');
  const picker = pickers[0];
  if (pickers.length > 1 || (picker !== undefined && picker !== 'subject' && picker !== 'work'))
    throw problem(400, 'invalid_request', 'Use one subject or work picker');
  const releases = [...searchParams.getAll('release'), ...searchParams.getAll('digest')];
  if (releases.length > 1 || (releases.length === 1 && !releases[0]))
    throw problem(400, 'invalid_request', 'Use one definitions release');
  const languagesParam = searchParams.getAll('language');
  return validateSuggestQuery({
    q: query,
    limit: rawLimit === null ? SUGGESTION_LIMIT : /^\d+$/.test(rawLimit) ? Number(rawLimit) : NaN,
    languages: languagesParam.length ? languagesParam : languages,
    ...(filters.length ? { filter: filters[0]! } : {}),
    ...(picker ? { picker } : {}),
    ...(releases.length ? { release: releases[0]! } : {}),
  });
}
