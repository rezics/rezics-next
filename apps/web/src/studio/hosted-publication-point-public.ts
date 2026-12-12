import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { createHostedCatalogueApi } from '../books/reader/native-api';
import { bookSelectionFromNative, decodeHostedBookDocument } from '../books/reader/native-mapper';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { hostedId, type HostedTarget } from './hosted-contract';

export type PublicPointPin = { title: string; target: HostedTarget; selectedLanguage: string | null };

const address = v.strictObject({ catalogueId: hostedId, releaseRevisionId: hostedId, occurrenceId: hostedId });

/** Resolve the default chapter anonymously. Passing a revision selector could admit an older release. */
export const readPublicPointPin = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(address, input))
  .handler(async ({ data }): Promise<PublicPointPin | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    if (!hasKernelOrigin()) return null;
    const { catalogueId, occurrenceId, releaseRevisionId } = data;
    const api = createHostedCatalogueApi(kernelClient(), null, getRequest().signal);
    const result = await api.resolve(catalogueId, occurrenceId, { kind: 'publication' });
    if (result.state !== 'ready') return null;
    const { occurrence, kind, revisionId, sourceRevisionId } = result.value;
    if (
      result.value.catalogueId !== catalogueId ||
      kind !== 'publication' ||
      revisionId !== releaseRevisionId ||
      sourceRevisionId === null ||
      occurrence.occurrenceId !== occurrenceId ||
      occurrence.availability !== 'available' ||
      occurrence.kind !== 'chapter'
    )
      return null;
    const selection = bookSelectionFromNative(occurrence, catalogueId);
    if (!selection || !(await decodeHostedBookDocument(result.value, selection))) return null;

    // A release may have changed while the chapter was being read and verified.
    const current = await api.catalogue(catalogueId, { kind: 'publication' });
    if (
      current.state !== 'ready' ||
      current.value.catalogueId !== catalogueId ||
      current.value.kind !== 'publication' ||
      current.value.revisionId !== releaseRevisionId ||
      current.value.sourceRevisionId !== sourceRevisionId
    )
      return null;
    return { title: occurrence.title, target: occurrence.target, selectedLanguage: selection.bodyLanguage ?? null };
  });
