import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { readWithin } from '../kernel/read-deadline';
import { searchReadTimeout } from './search-read-timeout';
import { loadRealmAuthor } from './realm-author-source';
import { parseRealmAuthor, type RealmAuthorResult } from './realm-author';

export const readRealmAuthor = createServerFn({ method: 'GET' })
  .validator(
    v.parser(
      v.strictObject({
        locale: v.pipe(v.string(), v.minLength(1), v.maxLength(35)),
        owner: v.pipe(v.string(), v.maxLength(256)),
        realm: v.pipe(v.string(), v.minLength(1), v.maxLength(64)),
        author: v.pipe(v.string(), v.maxLength(64)),
        scope: v.exactOptional(v.literal('self')),
        kind: v.picklist(['reply', 'review', 'discussion']),
        order: v.exactOptional(v.literal('oldest')),
        cursor: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
      }),
    ),
  )
  .handler(async ({ data }): Promise<RealmAuthorResult> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    const { kernelClient } = await import('../kernel/client');
    const { readScopedSearchReader } = await import('./search-reader');
    const parsed = parseRealmAuthor(data);
    if (!parsed.valid || (!parsed.fields.scope && !parsed.fields.author) || !parsed.fields.realm)
      return { state: 'unavailable' };
    return readWithin(
      async (signal) => {
        const viewer = await readScopedSearchReader(request);
        if (!viewer || viewer.owner !== data.owner) return { state: 'unavailable' } as const;
        if (parsed.fields.scope && !viewer.authorization) return { state: 'unavailable' } as const;
        return loadRealmAuthor(
          kernelClient(data.locale, viewer.authorization),
          data.locale,
          parsed.fields,
          signal,
          viewer.principal,
        );
      },
      request.signal,
      searchReadTimeout,
    );
  });
