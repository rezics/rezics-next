import type { KernelClient } from '@rezics/client';
import { dependencyUnavailable, problem } from '../media/kernel.ts';
import {
  parseNativeSuggestionPage,
  type NativeSuggestionPage,
  type SuggestionResult,
} from './header-search/suggestion-page';
import { withPickerTargets, suggestionParameters, validateSuggestQuery, type SuggestQuery } from './suggestion-query';

/** Read once with the supplied credential and signal. Never retry anonymously. */
export async function readSubjectSuggestions(
  client: KernelClient,
  query: SuggestQuery,
  credential: string | null,
  signal: AbortSignal,
): Promise<NativeSuggestionPage> {
  signal.throwIfAborted();
  const { release: _release, ...nativeQuery } = validateSuggestQuery(query);
  const result = await client.subjects.$suggest.get({
    query: nativeQuery,
    headers: credential === null ? {} : { authorization: credential },
    fetch: { signal },
  });
  signal.throwIfAborted();
  if (result.error || result.status !== 200) {
    const body = result.error?.value as { code?: unknown } | undefined;
    const failure = problem(
      result.status,
      typeof body?.code === 'string' ? body.code : 'dependency_unavailable',
      'Suggestions unavailable',
    );
    const retryAfter = new Headers(result.headers).get('retry-after');
    if (retryAfter !== null) throw Object.assign(failure, { headers: { 'retry-after': retryAfter } });
    throw failure;
  }
  try {
    const page = parseNativeSuggestionPage(result.data);
    return { ...page, subjects: page.subjects.slice(0, query.limit) };
  } catch (error) {
    if (error instanceof TypeError) throw dependencyUnavailable();
    throw error;
  }
}

/** Use the prepared request's reader and add type labels from the requested definitions release. */
export async function suggestSubjects(
  query: string,
  request: Request,
  requestedLocale?: string,
): Promise<SuggestionResult> {
  const { kernelClient, requestLocale } = await import('../kernel/client.ts');
  const { readRelease } = await import('../subject/definitions.ts');
  const { viewerCredential } = await import('../session/request.ts');
  const params = new URL(request.url).searchParams;
  const locale = requestedLocale ?? params.get('locale') ?? requestLocale(request) ?? 'en';
  const current = params.get('picker') === 'relation' ? await readRelease() : undefined;
  const { parameters, targets } = suggestionParameters(query, params, locale, current?.types);
  // The release is cached by digest; a failed read leaves the suggestions without type names.
  const [result, release] = await Promise.all([
    readSubjectSuggestions(kernelClient(locale), parameters, viewerCredential(request), request.signal),
    current ?? readRelease().catch(() => undefined),
  ]);
  if (parameters.release && (!release || release.digest !== parameters.release))
    throw release ? problem(409, 'search_restart_required', 'Search definitions changed') : dependencyUnavailable();
  const types: SuggestionResult['types'] = {};
  for (const subject of result.subjects)
    if (release && Object.hasOwn(release.types, subject.type))
      types[subject.type] = release.types[subject.type]?.labels ?? {};
  return withPickerTargets({ ...result, types }, targets);
}
