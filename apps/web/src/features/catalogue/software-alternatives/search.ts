import { pickText } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../../../kernel/client';
import { requestLanguages } from '../../../kernel/languages';
import { isLocale } from '../../../paraglide/runtime.js';
import { parseCatalogueSearchPage } from '../../../search/discovery';
import { isWithinGlobalSearchQueryLimit } from '../../../search/query-text-limit';
import { encodedBytes } from '../release-fidelity/encoding';
import { softwareReleaseType } from '../software-releases/model';
import { subjectId } from '../subject-comparison/address';

export type Search = { locale: string; text: string; store: string; cursor?: string };
const limit = 8;

// Only the public catalogue query crosses this boundary. OS and license are reading aids.
export const searchReleases = createServerFn({ method: 'POST' })
  .validator(({ locale, text, store, cursor }: Search) => {
    if (
      !isLocale(locale) ||
      typeof text !== 'string' ||
      !text.isWellFormed() ||
      !isWithinGlobalSearchQueryLimit(text) ||
      typeof store !== 'string' ||
      (store && !subjectId.test(store)) ||
      (cursor !== undefined && (typeof cursor !== 'string' || !cursor || cursor.length > 4096))
    )
      throw new Error('Invalid release search');
    return { locale, text: text.trim(), store, ...(cursor && { cursor }) };
  })
  .handler(async ({ data: { locale, text, store, cursor } }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const type = { type: { in: [softwareReleaseType] } };
    const response = await kernelClient(locale).subjects.$search.post(
      {
        filter: store ? { and: [type, { statement: { property: 'rezics:distributedOn', in: [store] } }] } : type,
        languages: requestLanguages(locale),
        descriptions: true,
        limit,
        ...(text && { text }),
        ...(cursor && { cursor }),
      },
      { fetch: { signal: getRequest().signal, redirect: 'manual' } },
    );
    if (response.status === 409 && cursor) return { state: 'restart' as const };
    const page = response.status === 200 && parseCatalogueSearchPage(response.data);
    if (
      !page ||
      page.subjects.length > limit ||
      page.subjects.some((hit) => hit.type !== softwareReleaseType || !subjectId.test(hit.id)) ||
      (page.next !== null && (!page.next || page.next === cursor || page.next.length > 4096)) ||
      encodedBytes(page) > 1024 * 1024
    )
      throw new Error('Unavailable release search');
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
