import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { locales } from '../../paraglide/runtime.js';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { createHostedCatalogueApi, hostedId, hostedEstimatesSchema, type HostedEstimates } from './native-api';
import { bookPublicationFromNative, HOSTED_BOOK_PAGE_LIMIT, mapHostedBookOccurrence } from './native-mapper';
import { hostedBookViewerSchema } from './native-read';
import { hostedBookAddressHref } from './address';

const input = v.strictObject({
  catalogueId: hostedId,
  revisionId: hostedId,
  locale: v.picklist(locales),
  viewer: hostedBookViewerSchema,
});

export type OpeningObservation = {
  sourceRevisionId: string;
  estimates: HostedEstimates;
  observedAt: number;
};
export type OpeningContentsResult =
  | { release: string; observation?: OpeningObservation; firstChapter?: { href: string; title: string } }
  | { unavailable: true }
  | null;

/** No link is normal before publication or after withdrawal. Only a failed read offers a retry. */
export const readOpeningContents = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(input, value))
  .handler(async ({ data }): Promise<OpeningContentsResult> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    try {
      if (await prepareSession(request, env as Partial<SessionEnv>)) return null;
      const authorization = viewerCredential(request);
      const subject = sessionSubject(request);
      if (carriesSession(request) && !authorization) return null;
      if (
        data.viewer.kind === 'session'
          ? !authorization || subject !== data.viewer.subject
          : authorization || subject !== undefined
      )
        return null;
      if (!hasKernelOrigin()) return { unavailable: true };

      // A signed-in author's private access cannot establish public contents.
      const client = kernelClient(data.locale);
      const { signal } = request;
      const root = await createHostedCatalogueApi(client, null, signal).children(data.catalogueId, {
        kind: 'publication',
        limit: String(HOSTED_BOOK_PAGE_LIMIT),
      });
      if (root.state !== 'ready') return root.state === 'unavailable' ? { unavailable: true } : null;
      const { catalogueId, revisionId, sourceRevisionId, items, nextCursor } = root.value;
      const publication = bookPublicationFromNative(root.value);
      if (
        catalogueId !== data.catalogueId ||
        !publication ||
        !sourceRevisionId ||
        // An admitted continuation can lead past a whole page of unavailable chapters.
        (!nextCursor && !items.some((row) => row.availability === 'available')) ||
        items.some(
          (row, index) => row.parentId !== null || (index > 0 && row.position <= items[index - 1]!.position),
        ) ||
        new Set(items.map((row) => row.occurrenceId)).size !== items.length ||
        nextCursor === ''
      )
        return null;

      // Close on the current publication. A frozen historical release can still resolve after withdrawal.
      signal.throwIfAborted();
      const current = await client.hostedCatalogues({ id: catalogueId }).get({
        query: { kind: 'publication', includeTitle: '1', includeEstimates: '1' },
        fetch: { signal, cache: 'no-store', redirect: 'manual' },
      });
      if (current.status === 429 || current.status >= 500) return { unavailable: true };
      if (
        signal.aborted ||
        current.status !== 200 ||
        current.error ||
        current.response.headers.get('rezics-manuscript-opening') !== data.revisionId ||
        current.data?.catalogueId !== catalogueId ||
        current.data.kind !== 'publication' ||
        current.data.revisionId !== revisionId ||
        current.data.sourceRevisionId !== sourceRevisionId
      )
        return null;
      const estimates = v.safeParse(hostedEstimatesSchema, current.data.estimates);
      // Never skip an unavailable first placement, descend into a part or bypass a story route.
      const first = items[0];
      const start =
        data.viewer.kind === 'anonymous' && current.data.gamebookEntryId === undefined && first?.position === 0
          ? mapHostedBookOccurrence(first, publication, null)
          : null;
      return {
        release: revisionId,
        ...(start?.kind === 'chapter' &&
          'documentId' in start.chapter.selection.body && {
            firstChapter: { title: start.title, href: hostedBookAddressHref(start.chapter, data.locale) },
          }),
        ...(estimates.success && {
          observation: { sourceRevisionId, estimates: estimates.output, observedAt: Date.now() },
        }),
      };
    } catch (error) {
      return request.signal.aborted || isPlatformClosedError(error) ? null : { unavailable: true };
    }
  });
