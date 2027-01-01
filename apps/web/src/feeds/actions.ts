import { BOOK_CHARACTER_BANDS } from '@rezics/filter';
import { SESSION_HEADER, isSidebarSettings } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { dynamicCollectionTitle } from '../library/collections/reader/dynamic-collection';
import { libraryListQuery } from '../library/read-query';
import { readLibraryResult, StaleCursorError } from '../library/read-result';
import { locales } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { validZoneCursor, zoneConfiguredRoute } from '../zones/visit';
import { SEARCH_CURSOR_LIMIT } from '../search/visited-pages';
import { interestKey } from './topic-selection';
import { bookFacetProperties, type TopicQuery, type TopicPage, type BookFacets } from './topics';
import type { FeedDefinition, FeedPage } from './model';
import { placeLimit } from './issue-passage';

const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const subject = v.pipe(v.string(), v.uuid());
const locale = v.picklist(locales);
const step = v.optional(v.nullable(cursor));
const bookKey = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));
const gameLink = v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(8192)));
const gamePosition = v.pipe(
  v.strictObject({ source: bookKey, versions: gameLink, addons: gameLink }),
  v.check(({ versions, addons }) => !!versions || !!addons),
);
const bookPosition = v.pipe(
  v.strictObject({
    source: bookKey,
    links: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(8192))),
    catalogues: v.pipe(v.array(v.strictObject({ subject: bookKey, cursor })), v.maxLength(3)),
  }),
  v.check(({ links, catalogues }) => !!links || catalogues.length > 0),
);
const rule = v.custom<FeedDefinition>((value) =>
  isSidebarSettings({ sections: [], favorites: [], hidden: [], directories: {}, feeds: [value] }),
);

async function context(input: { subject: string; locale: string }) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const { env } = await import('cloudflare:workers');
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
          games: v.optional(v.pipe(v.array(gamePosition), v.minLength(1), v.maxLength(4))),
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
    const { follows, organizations, members, books, games } = data.cursor;
    return readFeedPage(
      reader,
      data.feed,
      {
        ...(follows !== undefined ? { follows } : {}),
        ...(organizations !== undefined ? { organizations } : {}),
        ...(members !== undefined ? { members } : {}),
        ...(books ? { books } : {}),
        ...(games ? { games } : {}),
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

const nodeId = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,64}$/));
const listAddress = v.strictObject({
  id: subject,
  route: v.pipe(
    v.string(),
    v.check((route) => zoneConfiguredRoute(route) === route),
  ),
  node: nodeId,
  group: v.exactOptional(nodeId),
});
const selectionRequest = {
  subject,
  locale,
  revision: v.exactOptional(v.pipe(v.string(), v.regex(/^[1-9][0-9]*$/))),
  cursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(4864))),
};
const topicRequest = v.strictObject({
  ...selectionRequest,
  terms: v.pipe(
    v.array(
      v.strictObject({
        property: v.picklist(['schema:keywords', 'schema:genre']),
        scheme: subject,
        concept: subject,
      }),
    ),
    v.maxLength(2),
    v.check((terms) => new Set(terms.map(interestKey)).size === terms.length),
  ),
  zone: v.exactOptional(listAddress),
  characterBands: v.exactOptional(
    v.pipe(
      v.array(v.picklist(BOOK_CHARACTER_BANDS)),
      v.minLength(1),
      v.maxLength(BOOK_CHARACTER_BANDS.length),
      v.check((bands) => new Set(bands).size === bands.length),
    ),
  ),
});
const validTopic = ({ zone, terms, characterBands }: TopicQuery) => (characterBands ? !!zone : terms.length > 0);

export const loadTopic = createServerFn({ method: 'POST' })
  .validator(
    v.parser(
      v.union([
        v.pipe(
          topicRequest,
          v.check((value) => validTopic(value)),
        ),
        v.strictObject({ ...selectionRequest, zone: listAddress }),
      ]),
    ),
  )
  .handler(async ({ data }): Promise<TopicPage> => {
    if ((data.zone && data.cursor && !validZoneCursor(data.cursor)) || (!data.zone && data.revision))
      return { state: 'unavailable' };
    const kernelSession = getRequest().headers.get(SESSION_HEADER);
    const reader = await context(data).catch(() => null);
    if (!reader) return { state: 'denied' };
    const { readTopic } = await import('./topic-read');
    return readTopic({ ...reader, ...(kernelSession ? { kernelSession } : {}) }, data, data.cursor, data.revision);
  });

function anonymousBooks(locale: string) {
  setResponseHeader('cache-control', 'private, no-store');
  const signal = AbortSignal.any([getRequest().signal, AbortSignal.timeout(12_000)]);
  return { client: kernelClient(locale), locale, signal };
}

export const loadGuestZoneTopic = createServerFn({ method: 'GET' })
  .validator(
    v.parser(
      v.pipe(
        v.omit(topicRequest, ['subject']),
        v.check((value) => validTopic(value)),
      ),
    ),
  )
  .handler(async ({ data }): Promise<TopicPage> => {
    if (!data.zone || !data.revision || (data.cursor && !validZoneCursor(data.cursor))) return { state: 'unavailable' };
    const reader = anonymousBooks(data.locale);
    const { readTopic } = await import('./topic-read');
    return readTopic(reader, data, data.cursor, data.revision);
  });

export const loadBookFacets = createServerFn({ method: 'GET' })
  .validator(
    v.parser(
      v.strictObject({
        locale,
        property: v.exactOptional(v.picklist(bookFacetProperties)),
      }),
    ),
  )
  .handler(async ({ data }): Promise<BookFacets> => {
    const reader = anonymousBooks(data.locale);
    const { readBookFacets } = await import('./topic-read');
    return readBookFacets(reader, data.property);
  });

export const loadCataloguePreview = createServerFn({ method: 'POST' })
  .validator(
    v.parser(
      v.strictObject({
        locale,
        language: v.exactOptional(v.pipe(v.string(), v.minLength(2), v.maxLength(35))),
        cursor: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(SEARCH_CURSOR_LIMIT))),
        selection: v.union([
          v.strictObject({
            kind: v.literal('text'),
            query: v.pipe(
              v.string(),
              v.check(
                (text) =>
                  text.length > 0 &&
                  text.trim() === text &&
                  [...text].length <= 48 &&
                  text.isWellFormed() &&
                  !/[\p{Cc}\p{Bidi_Control}]/u.test(text),
              ),
            ),
          }),
          v.strictObject({
            kind: v.literal('all'),
            bookPreviewDay: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(100_000_000)),
          }),
          v.strictObject({ kind: v.literal('rating') }),
          v.strictObject({
            kind: v.literal('facet'),
            facet: v.strictObject({ property: v.picklist(['schema:keywords', 'schema:genre']), concept: subject }),
          }),
        ]),
      }),
    ),
  )
  .handler(async ({ data }): Promise<TopicPage> => {
    const reader = anonymousBooks(data.locale);
    const { readCataloguePreview } = await import('./topic-read');
    if (data.cursor && data.selection.kind !== 'all' && data.selection.kind !== 'text') return { state: 'unavailable' };
    return readCataloguePreview(reader, data.selection, data.language, data.cursor);
  });

export const updateAuthors = createServerFn({ method: 'POST' })
  .validator(
    v.parser(
      v.strictObject({
        subject,
        locale,
        lookup: v.union([
          v.strictObject({ ids: v.pipe(v.array(subject), v.minLength(1), v.maxLength(17)) }),
          v.strictObject({ handle: v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9_-]{0,63}$/)) }),
        ]),
      }),
    ),
  )
  .handler(async ({ data }) => {
    const { publicClient, signal } = await context(data);
    const { firstIdentityRows, isMentionHandle } = await import('../kernel/mention-handles');
    const lookup = data.lookup;
    const result = await publicClient.accounts.get({
      query: 'ids' in lookup ? { ids: lookup.ids.join(',') } : lookup,
      fetch: { signal, cache: 'no-store', redirect: 'manual' },
    });
    if (result.status !== 200 || result.error || !result.data) throw new Error('Authors unavailable');
    return [...firstIdentityRows(result.data.accounts).values()].flatMap((account) => {
      if (account.state !== 'active' || !isMentionHandle(account.handle)) return [];
      if ('ids' in lookup ? !lookup.ids.includes(account.id) : account.handle.toLowerCase() !== lookup.handle)
        return [];
      return [{ id: account.id, handle: account.handle, name: account.displayName }];
    });
  });

export const loadAuthorUpdates = createServerFn({ method: 'POST' })
  .validator(
    v.parser(
      v.strictObject({
        subject,
        locale,
        accountId: subject,
        search: v.optional(
          v.union([
            v.strictObject({
              phrase: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(96)),
              places: v.optional(
                v.pipe(
                  v.array(
                    v.strictObject({
                      threadId: subject,
                      revisionId: subject,
                      position: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
                    }),
                  ),
                  v.maxLength(placeLimit),
                ),
              ),
            }),
            v.strictObject({ titleOnly: v.literal(true) }),
          ]),
        ),
        selection: v.union([
          v.strictObject({ threadId: subject }),
          v.strictObject({ order: v.picklist(['newest', 'oldest']), cursor: v.nullable(cursor) }),
        ]),
      }),
    ),
  )
  .handler(async ({ data }) => {
    const { client, signal } = await context(data);
    const { readAuthorUpdates } = await import('./social');
    return readAuthorUpdates(client, data.accountId, data.locale, data.selection, signal, data.search);
  });
