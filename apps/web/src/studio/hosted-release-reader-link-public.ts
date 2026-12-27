import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { hostedId } from './hosted-contract';
import type { HostedReleaseReaderAdmission } from './hosted-release-reader-link';
import { publicHostedReleaseAdmission } from './hosted-release-reader-link-admission';

/** One anonymous metadata read, without author credentials, outline hydration or chapter resolution. */
export const readPublicHostedRelease = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(v.strictObject({ catalogueId: hostedId, releaseRevisionId: hostedId }), input))
  .handler(async ({ data }): Promise<boolean> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (!hasKernelOrigin()) return false;
    return publicHostedReleaseAdmission(kernelClient(), data, request.signal);
  });

export const admitPublicHostedRelease: HostedReleaseReaderAdmission = (data, signal) =>
  readPublicHostedRelease({ data, signal });

/** Requested only for a chosen original. Neither owner metadata nor a working title proves public access. */
export const readPublicOpeningTitle = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        catalogueId: hostedId,
        openingRevisionId: hostedId,
        hasRelease: v.boolean(),
        expectedPublicationId: v.exactOptional(hostedId),
      }),
      input,
    ),
  )
  .handler(async ({ data }): Promise<string | null | { changed: true }> => {
    setResponseHeader('cache-control', 'private, no-store');
    if (!hasKernelOrigin()) return null;
    const { catalogueId, openingRevisionId, hasRelease } = data;
    const book = kernelClient().hostedCatalogues({ id: catalogueId });
    const fetch = { signal: getRequest().signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' } as const;
    if (hasRelease) {
      const result = await book.get({ query: { kind: 'publication', includeTitle: '1' }, fetch });
      const release = result.data;
      if (
        result.status !== 200 ||
        result.error ||
        release?.catalogueId !== catalogueId ||
        release.kind !== 'publication' ||
        !v.is(hostedId, release.sourceRevisionId) ||
        !v.is(hostedId, release.revisionId)
      )
        return null;
      const opening = result.response.headers.get('rezics-manuscript-opening');
      // A withdrawal can tolerate missing labels, but cannot proceed past an observed replacement.
      if (
        data.expectedPublicationId &&
        (data.expectedPublicationId !== release.revisionId ||
          (v.is(hostedId, opening) && opening !== openingRevisionId))
      )
        return { changed: true };
      return opening === openingRevisionId ? (release.title ?? null) : null;
    }
    // Before chapter one there is no publication description. Project only the public title to Studio.
    const result = await book.opening.get({ fetch });
    const opening = result.data;
    if (
      result.status !== 200 ||
      result.error ||
      opening?.catalogueId !== catalogueId ||
      opening.documentId !== catalogueId ||
      opening.revisionId !== openingRevisionId
    )
      return null;
    return opening.title;
  });
