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
import { readHostedDiscovery, solePublication } from './discovery';
import { hostedId, type HostedFailure } from './native-api';
import { bodySearch, hostedBookHref } from './address';
import { checkpointBody, readHostedCheckpoint } from './checkpoint-api';
import { hostedSubjectChapterHref, readHostedSubjectBranch } from './subject-contents-model';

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

async function preparedContentReader(locale: string, viewer: string | null): Promise<PreparedContentReader> {
  const request = getRequest();
  setResponseHeader('cache-control', 'private, no-store');
  recordPageReadCacheControl(request, 'private, no-store');
  if (await prepareSession(request, env as Partial<SessionEnv>)) return { state: 'denied' };
  const authorization = viewerCredential(request);
  const subject = sessionSubject(request) ?? null;
  if (carriesSession(request) && (!authorization || !subject)) return { state: 'unavailable' };
  if (subject !== viewer || (authorization !== null && !subject)) return { state: 'denied' };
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
    v.parse(v.strictObject({ locale: shared.locale, viewer: shared.viewer, subjectId: hostedId }), value),
  )
  .handler(async ({ data: { subjectId, locale, viewer } }) => {
    const reader = await preparedContentReader(locale, viewer);
    if (reader.state !== 'prepared') return null;
    const { client, authorization, signal } = reader;
    const found = await readHostedDiscovery(client, authorization, subjectId, undefined, signal);
    if (found.state !== 'ready') return null;
    const { items, nextCursor } = found.value;
    const choose = { chapter: null, resume: false };
    if (!items.some((item) => item.sourceRevisionId)) return nextCursor ? choose : null;
    if (authorization) {
      const saved = await readHostedCheckpoint(client, authorization, subjectId, signal).catch(() => null);
      if (saved?.state === 'ready' && saved.value.state === 'saved') {
        const { address, resume } = saved.value;
        if (resume.availability !== 'available') return choose;
        if (items.some((item) => item.catalogueId === address.catalogueId && item.sourceRevisionId)) {
          return {
            chapter: hostedBookHref(address.catalogueId, locale, {
              view: 'chapter',
              subject: subjectId,
              release: address.publicationRevisionId,
              occurrence: address.occurrenceId,
              bodyLanguage: address.bodyLanguage,
              ...bodySearch(checkpointBody(address)),
            }),
            resume: true,
          };
        }
        return choose;
      }
    }
    const catalogue = solePublication(found.value);
    if (!catalogue) return choose;
    const root = await readHostedSubjectBranch(client, authorization, catalogue, null, null, signal);
    if (root.state !== 'ready') return choose;
    const first = root.value.items.find((row) => row.availability === 'available');
    if (!first) return root.value.nextCursor ? choose : null;
    if (first.kind !== 'chapter') return choose;
    return { chapter: hostedSubjectChapterHref(subjectId, catalogue, first, null, locale), resume: false };
  });
