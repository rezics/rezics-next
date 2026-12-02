import { isPlatformClosedError } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { readWithin } from '../../../kernel/read-deadline';
import { searchReadTimeout } from '../../../search/search-read-timeout';
import {
  profileActivityPageSize,
  profileActivityText,
  profileActivityTextLimit,
  type ProfileActivitySearchResult,
} from './model';

const input = v.strictObject({
  accountId: v.pipe(v.string(), v.uuid()),
  handle: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  locale: v.pipe(v.string(), v.minLength(1), v.maxLength(35)),
  owner: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  view: v.picklist(['posts', 'comments', 'discussion']),
  text: v.pipe(v.string(), v.maxLength(profileActivityTextLimit * 2)),
  cursor: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});

export const readProfileActivitySearch = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<ProfileActivitySearchResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const text = profileActivityText(data.text);
    if (text === undefined || (!text && data.view !== 'comments')) return { state: 'invalid' };
    const request = getRequest();
    const { readScopedSearchReader } = await import('../../../search/scoped-search-reader');
    const { kernelClient } = await import('../../../kernel/client');
    try {
      return await readWithin(
        async (signal): Promise<ProfileActivitySearchResult> => {
          const viewer = await readScopedSearchReader(request);
          if (!viewer || viewer.owner !== data.owner) return { state: 'unavailable' };
          const result = await kernelClient(data.locale, viewer.authorization)
            .accounts({ accountId: data.accountId })
            .$searchContributions.post(
              {
                handle: data.handle,
                view: data.view,
                ...(text ? { text } : {}),
                limit: profileActivityPageSize,
                ...(data.cursor ? { cursor: data.cursor } : {}),
              },
              { fetch: { signal, cache: 'no-store' } },
            );
          if (result.status === 409) return { state: 'restart' };
          if (result.status === 400) return { state: 'invalid' };
          if (result.status === 403 || result.status === 404) return { state: 'denied' };
          if (result.error || result.status !== 200) return { state: 'unavailable' };
          return { state: 'ready', hits: result.data.hits, next: result.data.next };
        },
        request.signal,
        searchReadTimeout,
      );
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
    }
  });
