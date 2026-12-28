import {
  chapterFacets,
  searchChapters,
  type ChapterQuery,
  type ChapterFacetQuery,
} from '@rezics/client/chapter-discovery';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { ChapterQuerySchema, ChapterFacetQuerySchema } from '@rezics/composition/chapter-discovery';
import { Value } from 'typebox/value';
import { chapterWindow, linkedChapterTitle } from './catalogue-chapters';
import { printedChapterPosition } from './chapter-number';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { readHostedDiscovery } from './discovery';
import { createHostedCatalogueApi, hostedId, type HostedFailure } from './native-api';
import { readHostedSubjectBranch, resolveSubjectBookAction } from './subject-contents-model';

const shared = {
  locale: v.picklist(locales),
  viewer: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(1024))),
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
};
const catalogue = v.strictObject({ catalogueId: hostedId, revisionId: hostedId, sourceRevisionId: hostedId });

type PreparedContentReader =
  | HostedFailure
  | {
      state: 'prepared';
      client: KernelClient;
      authorization: string | null;
      signal: AbortSignal;
    };

async function preparedContentReader(
  locale: string,
  viewer: string | null | undefined,
): Promise<PreparedContentReader> {
  const request = getRequest();
  setResponseHeader('cache-control', 'private, no-store');
  recordPageReadCacheControl(request, 'private, no-store');
  if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'denied' };
  const authorization = viewerCredential(request);
  const subject = sessionSubject(request) ?? null;
  if (carriesSession(request) && (!authorization || !subject)) return { state: 'unavailable' };
  if ((viewer !== undefined && subject !== viewer) || (authorization !== null && !subject)) return { state: 'denied' };
  if (!hasKernelOrigin()) return { state: 'unavailable' };
  request.signal.throwIfAborted();
  return {
    state: 'prepared',
    client: kernelClient(locale, authorization ?? undefined),
    authorization,
    signal: request.signal,
  };
}

export const readHostedSubjectCatalogues = createServerFn({ method: 'GET', strict: false })
  .validator((value: unknown) => v.parse(v.strictObject({ ...shared, subjectId: hostedId }), value))
  .handler(async ({ data }) => {
    try {
      const reader = await preparedContentReader(data.locale, data.viewer);
      if (reader.state !== 'prepared') return reader;
      return await readHostedDiscovery(
        reader.client,
        reader.authorization,
        data.subjectId,
        data.cursor ?? undefined,
        reader.signal,
      );
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' } as const;
    }
  });

export const readHostedSubjectChildren = createServerFn({ method: 'GET', strict: false })
  .validator((value: unknown) =>
    v.parse(v.strictObject({ ...shared, catalogue, parentId: v.nullable(hostedId) }), value),
  )
  .handler(async ({ data }) => {
    try {
      const reader = await preparedContentReader(data.locale, data.viewer);
      if (reader.state !== 'prepared') return reader;
      return await readHostedSubjectBranch(
        reader.client,
        reader.authorization,
        data.catalogue,
        data.parentId,
        data.cursor,
        reader.signal,
      );
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' } as const;
    }
  });

/** Resolve a single action from metadata. Never load a chapter body or walk a tree on Overview. */
export const readSubjectBookAction = createServerFn({ method: 'GET' })
  .validator((value: unknown) =>
    // A native navigation may arrive before the first browser session observation.
    v.parse(
      v.strictObject({
        locale: shared.locale,
        viewer: v.optional(shared.viewer),
        subjectId: hostedId,
        includeEstimates: v.optional(v.literal(true)),
      }),
      value,
    ),
  )
  .handler(async ({ data: { subjectId, locale, viewer, includeEstimates } }) => {
    const reader = await preparedContentReader(locale, viewer);
    if (reader.state !== 'prepared') return null;
    return resolveSubjectBookAction(
      reader.client,
      reader.authorization,
      subjectId,
      locale,
      reader.signal,
      includeEstimates,
    );
  });

export const readCatalogueChapterWindow = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        locale: shared.locale,
        viewer: shared.viewer,
        id: v.pipe(v.string(), v.uuid()),
        context: v.pipe(v.string(), v.uuid()),
        inverse: v.boolean(),
        before: v.optional(v.boolean()),
        seek: v.optional(
          v.strictObject({
            position: v.pipe(v.string(), v.maxLength(1500), v.regex(/^(?:[+-]?[0-9]+(?:[.][0-9]+)?|~)$/)),
            subject: v.optional(v.pipe(v.string(), v.uuid())),
            statement: v.optional(v.pipe(v.string(), v.uuid())),
          }),
        ),
        spoiler: v.picklist([0, 1, 2]),
        cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(8192))),
      }),
      input,
    ),
  )
  .handler(async ({ data }) => {
    const reader = await preparedContentReader(data.locale, data.viewer);
    if (reader.state !== 'prepared') return null;
    return chapterWindow(reader.client, data, reader.signal);
  });

export const readLinkedChapter = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({ locale: shared.locale, viewer: shared.viewer, href: v.pipe(v.string(), v.maxLength(1024)) }),
      input,
    ),
  )
  .handler(async ({ data }) => {
    const reader = await preparedContentReader(data.locale, data.viewer);
    if (reader.state !== 'prepared') return null;
    return linkedChapterTitle(createHostedCatalogueApi(reader.client, reader.authorization, reader.signal), data.href);
  });

const discoveryReader = { locale: shared.locale, viewer: shared.viewer, id: v.pipe(v.string(), v.uuid()) };

/** Resolve a printed stopping point without sending titles, adjacent chapters or a future cast. */
export const readChapterStops = createServerFn({ method: 'POST' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        ...discoveryReader,
        context: v.pipe(v.string(), v.uuid()),
        position: v.pipe(v.string(), v.maxLength(96), v.regex(/^[+-]?[0-9]+(?:[.][0-9]+)?$/)),
        cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(8192))),
      }),
      input,
    ),
  )
  .handler(async ({ data }) => {
    const reader = await preparedContentReader(data.locale, data.viewer);
    if (reader.state !== 'prepared') return null;
    const position = printedChapterPosition(data.position)!;
    const page = await chapterWindow(
      reader.client,
      {
        ...data,
        inverse: false,
        spoiler: 0,
        seek: { position },
      },
      reader.signal,
    );
    if (!page) return null;
    const items = page.items.flatMap((row) =>
      printedChapterPosition(row.position) === position
        ? [{ subject: row.id, statement: row.statement, position }]
        : [],
    );
    return { items, next: items.length === page.items.length ? page.next : null };
  });

export const readChapterMatches = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) =>
    v.parse(
      v.strictObject({
        ...discoveryReader,
        publicCatalogue: v.optional(v.literal(true)),
        query: v.custom<ChapterQuery>((input) => Value.Check(ChapterQuerySchema, input)),
      }),
      value,
    ),
  )
  .handler(async ({ data }) => {
    if (data.publicCatalogue) {
      // The public comparison must still see the anonymous directory in a signed-in browser.
      setResponseHeader('cache-control', 'private, no-store');
      const { query } = data;
      if (
        data.viewer !== null ||
        query.context !== PAGE_GLOBAL_CONTEXT ||
        query.scope.kind !== 'catalogue' ||
        query.spoilerThreshold !== 0 ||
        !hasKernelOrigin()
      )
        return null;
      return searchChapters(kernelClient(data.locale), data.id, query, getRequest().signal);
    }
    const reader = await preparedContentReader(data.locale, data.viewer);
    if (reader.state !== 'prepared') return null;
    return searchChapters(reader.client, data.id, data.query, reader.signal);
  });

export const readChapterFacets = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown) =>
    v.parse(
      v.strictObject({
        ...discoveryReader,
        query: v.custom<ChapterFacetQuery>((input) => Value.Check(ChapterFacetQuerySchema, input)),
      }),
      value,
    ),
  )
  .handler(async ({ data }) => {
    const reader = await preparedContentReader(data.locale, data.viewer);
    if (reader.state !== 'prepared') return null;
    return chapterFacets(reader.client, data.id, data.query, reader.signal);
  });
