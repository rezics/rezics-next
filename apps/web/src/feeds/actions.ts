import { isSidebarSettings } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { dynamicCollectionTitle } from '../library/dynamic-collection';
import { libraryListQuery, readLibraryResult, StaleCursorError } from '../library/reads';
import { locales } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import type { FeedDefinition, FeedPage } from './model';

const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const subject = v.pipe(v.string(), v.uuid());
const locale = v.picklist(locales);
const step = v.optional(v.nullable(cursor));
const bookPosition = v.pipe(
  v.strictObject({
    source: subject,
    links: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(8192))),
    catalogues: v.pipe(v.array(v.strictObject({ subject, cursor })), v.maxLength(3)),
  }),
  v.check(({ links, catalogues }) => !!links || catalogues.length > 0),
);
const rule = v.custom<FeedDefinition>((value) =>
  isSidebarSettings({ sections: [], favorites: [], hidden: [], directories: {}, feeds: [value] }),
);

async function context(input: { subject: string; locale: string }) {
  setResponseHeader('cache-control', 'private, no-store');
  const { env } = await import('cloudflare:workers');
  const request = getRequest();
  if (await prepareSession(request, env as Partial<SessionEnv>)) throw new Error('Session unavailable');
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== input.subject) throw new Error('Feed viewer changed');
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)]);
  return {
    client: kernelClient(input.locale, authorization),
    publicClient: kernelClient(input.locale),
    authorization,
    signal,
    locale: input.locale,
  };
}

export const loadFeed = createServerFn({ method: 'POST' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        subject,
        locale,
        feed: rule,
        preview: v.boolean(),
        cursor: v.strictObject({
          follows: step,
          organizations: step,
          members: step,
          books: v.optional(v.pipe(v.array(bookPosition), v.minLength(1), v.maxLength(4))),
        }),
      }),
      input,
    ),
  )
  .handler(async ({ data }): Promise<FeedPage | null | 'stale'> => {
    const reader = await context(data).catch(() => null);
    if (!reader) return null;
    const { readFeedPage, FeedAccessChanged } = await import('./read');
    const { follows, organizations, members, books } = data.cursor;
    return readFeedPage(
      reader,
      data.feed,
      {
        ...(follows !== undefined ? { follows } : {}),
        ...(organizations !== undefined ? { organizations } : {}),
        ...(members !== undefined ? { members } : {}),
        ...(books ? { books } : {}),
      },
      data.preview,
    ).catch((error: unknown) => {
      if (error instanceof FeedAccessChanged) return null;
      if (error instanceof StaleCursorError) return 'stale' as const;
      throw error;
    });
  });

export const feedCollections = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(v.strictObject({ subject, locale, cursor: v.nullable(cursor) }), input))
  .handler(async ({ data }) => {
    const { client, signal } = await context(data);
    const result = await client.collections.get({
      query: {
        ...libraryListQuery(data.cursor ?? undefined, 30),
        curatorAccountId: data.subject,
        ownerManagement: true,
      },
      fetch: { cache: 'no-store', redirect: 'manual', signal },
    });
    if (result.status !== 200) throw new Error('Collections unavailable');
    const page = readLibraryResult(result);
    return {
      next: page.next,
      items: page.collections.map((collection) => ({
        id: collection.id,
        title: dynamicCollectionTitle(
          {
            title: collection.title ?? null,
            ...('builtinKind' in collection && collection.builtinKind ? { builtinKind: collection.builtinKind } : {}),
            ...('builtinLabels' in collection && collection.builtinLabels
              ? { builtinLabels: collection.builtinLabels }
              : {}),
          },
          data.locale,
        ),
      })),
    };
  });
