import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { KernelClient } from '@rezics/client';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../session/expected-reader';
import { loadLibraryMatches, matchContinuation } from './library-match-page';
import type { LibrarySubject } from './subject-summary';
import { assetShelfTypes, isAssetShelf, type AssetShelfType } from './asset-shelf';

export type AssetShelfPage =
  | { state: 'ready'; collectionId: string; subjects: LibrarySubject[]; next: string | null; reset: boolean }
  | { state: 'preparing' | 'unavailable' | 'denied' };
type RequestPage = { type?: AssetShelfType; cursor?: string; collectionId?: string };

// "Everything" includes native labels and Copies even if a Type has no Entry state.
// Never fill a page by reading the whole collection or joining against undisclosed items.
export async function loadAssetShelf(
  client: KernelClient,
  owner: string,
  authorization: string,
  input: RequestPage,
): Promise<AssetShelfPage> {
  const scope = input.type ? [input.type] : [...assetShelfTypes];
  const page = await loadLibraryMatches(client, owner, authorization, { ...input, filter: { type: { in: scope } } });
  if (page.state !== 'ready') return { state: page.state === 'unsupported' ? 'unavailable' : page.state };
  const subjects = page.subjects.flatMap((subject) =>
    subject && isAssetShelf(subject.type) && scope.includes(subject.type) ? [subject] : [],
  );
  return { ...page, subjects };
}

export const readAssetShelf = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown): ExpectedReader & RequestPage => {
    if (!validExpectedReader(value)) throw new Error('Missing current Library reader');
    const { expectedReader, expectedCredential } = value;
    const input = value as Record<string, unknown>;
    const { type, cursor, collectionId } = input;
    if (type !== undefined && (typeof type !== 'string' || !isAssetShelf(type))) throw new Error('Unknown asset shelf');
    return {
      expectedReader,
      expectedCredential,
      ...(type ? { type } : {}),
      ...matchContinuation(cursor, collectionId),
    };
  })
  .handler(async ({ data }): Promise<AssetShelfPage> => {
    const { env } = await import('cloudflare:workers');
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, data);
    if (!authorization) return { state: 'denied' };
    return loadAssetShelf(kernelClient(), data.expectedReader, authorization, data);
  });
