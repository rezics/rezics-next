import { pickText } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isPlatformClosedError } from '../../../kernel/platform-closed';
import { requestLanguages } from '../../../kernel/languages';
import { isLocale } from '../../../paraglide/runtime.js';
import { parseCatalogueSearchPage } from '../../../search/discovery';
import { isWithinGlobalSearchQueryLimit } from '../../../search/query-text-limit';
import { searchRecoveryFromResponse, type SearchRecoveryState } from '../../../search/search-recovery';
import { SEARCH_CURSOR_LIMIT } from '../../../search/search-window/history';
import { encodedBytes } from '../release-fidelity/encoding';
import { softwareReleaseType } from '../software-releases/model';
import { subjectId } from '../subject-comparison/address';

export type Search = { owner: string; locale: string; text: string; store: string; cursor?: string };
const limit = 8;

function failure(recovery: SearchRecoveryState) {
  return { state: 'error' as const, recovery };
}

// Only the public catalogue query crosses this boundary. OS and license are reading aids.
export const searchReleases = createServerFn({ method: 'POST', strict: false })
  .validator(({ locale, owner, text, store, cursor }: Search) => {
    if (
      !isLocale(locale) ||
      typeof owner !== 'string' ||
      owner.length > 256 ||
      typeof text !== 'string' ||
      !text.isWellFormed() ||
      !isWithinGlobalSearchQueryLimit(text) ||
      typeof store !== 'string' ||
      (store && !subjectId.test(store)) ||
      (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length > SEARCH_CURSOR_LIMIT))
    )
      throw new Error('Invalid release search');
    return { locale, owner, text: text.trim(), store, ...(cursor && { cursor }) };
  })
  .handler(async ({ data: { locale, owner, text, store, cursor } }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    const { readScopedSearchReader } = await import('../../../search/search-reader');
    const { kernelClient } = await import('../../../kernel/client');
    const reader = await readScopedSearchReader(request);
    if (!reader || reader.owner !== owner) return failure({ status: 'session' });
    const type = { type: { in: [softwareReleaseType] } };
    const response = await kernelClient(locale, reader.authorization)
      .subjects.$search.post(
        {
          filter: store ? { and: [type, { statement: { property: 'rezics:distributedOn', in: [store] } }] } : type,
          languages: requestLanguages(locale),
          descriptions: true,
          limit,
          ...(text && { text }),
          ...(cursor && { cursor }),
        },
        { fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' } },
      )
      .catch((error) => {
        if (isPlatformClosedError(error)) return null;
        throw error;
      });
    if (!response) return failure({ status: 'closed' });
    if (response.error || response.status !== 200)
      return failure(searchRecoveryFromResponse(response, Date.now(), cursor));
    const page = parseCatalogueSearchPage(response.data);
    if (
      !page ||
      page.subjects.length > limit ||
      page.subjects.some((hit) => hit.type !== softwareReleaseType || !subjectId.test(hit.id)) ||
      (page.next !== null && (!page.next || page.next === cursor || page.next.length > SEARCH_CURSOR_LIMIT)) ||
      encodedBytes(page) > 1024 * 1024
    )
      return failure({ status: 'unavailable' });
    return {
      state: 'ready' as const,
      next: page.next,
      freshness: page.freshness?.state ?? 'unavailable',
      rows: page.subjects.map(({ id, labels, descriptions }) => ({
        id,
        title: pickText(labels, locale),
        description: pickText(descriptions ?? {}, locale),
      })),
    };
  });

export type Results = Extract<Awaited<ReturnType<typeof searchReleases>>, { state: 'ready' }>;
