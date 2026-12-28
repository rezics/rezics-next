import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { dynamicCollectionTitle } from './reader/dynamic-collection';
import { libraryFullQuery } from '../read-query';
import { readLibraryResult } from '../read-result';

const input = v.object({
  id: v.pipe(v.string(), v.uuid()),
  viewer: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(256))),
  locale: v.picklist(locales),
});

/** Project only the requested Collection name. A choice never authorizes a subsequent membership read. */
export const readCollectionChoice = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    let authorization: string | undefined;
    if (data.viewer !== null) {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
      authorization = viewerCredential(request) ?? undefined;
      if (!authorization || sessionSubject(request) !== data.viewer) return null;
    }
    const result = await kernelClient(data.locale)
      .collections({ collectionId: data.id })
      .get({
        query: libraryFullQuery(),
        ...(authorization ? { headers: { authorization } } : {}),
        fetch: { signal: request.signal, cache: 'no-store' },
      });
    if (result.error || !result.data) return null;
    const { collection } = readLibraryResult(result);
    if (collection.id !== data.id) return null;
    if (collection.membershipKind === 'curated' && 'builtinKind' in collection) {
      if (collection.builtinKind !== 'favorites' || !data.viewer || collection.curatorAccountId !== data.viewer)
        return null;
    }
    const handle = 'curator' in collection ? collection.curator?.handle : null;
    return {
      id: collection.id,
      title: dynamicCollectionTitle(collection, data.locale),
      detail: handle ? '@' + handle : null,
    };
  });
