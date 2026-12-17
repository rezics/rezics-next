import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { KernelClient } from '@rezics/client';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../session/expected-reader';
import { loadDynamicMembers } from './collection-load';
import { loadMineCollectionsForOwner, MineCollectionsReadError } from './mine-collections';
import type { LibrarySubject } from './reads';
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
  try {
    const collections = await loadMineCollectionsForOwner(client, owner, authorization);
    const everything = collections.collections.find(
      (c) => c.membershipKind === 'dynamic' && c.builtinKind === 'everything' && c.curatorAccountId === owner,
    );
    if (!everything || (input.collectionId && input.collectionId !== everything.id)) return { state: 'unavailable' };
    const scope = input.type ? [input.type] : [...assetShelfTypes];
    const page = await loadDynamicMembers(
      client,
      everything.id,
      input.cursor,
      { headers: { authorization } },
      { type: { in: scope } },
    );
    if (page.preparing) return { state: 'preparing' };
    if (page.unavailable || page.filterStatus || page.access) return { state: 'unavailable' };
    const subjects = page.members.flatMap(({ subject }) =>
      subject && isAssetShelf(subject.type) && scope.includes(subject.type) ? [subject] : [],
    );
    return { state: 'ready', collectionId: everything.id, subjects, next: page.next, reset: !!page.cursorRestarted };
  } catch (error) {
    if (error instanceof MineCollectionsReadError && (error.state === 'preparing' || error.state === 'denied'))
      return { state: error.state };
    return { state: 'unavailable' };
  }
}

export const readAssetShelf = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown): ExpectedReader & RequestPage => {
    if (!validExpectedReader(value)) throw new Error('Missing current Library reader');
    const { expectedReader, expectedCredential } = value;
    const input = value as Record<string, unknown>;
    const { type, cursor, collectionId } = input;
    if (type !== undefined && (typeof type !== 'string' || !isAssetShelf(type))) throw new Error('Unknown asset shelf');
    if (
      (cursor !== undefined || collectionId !== undefined) &&
      (typeof cursor !== 'string' ||
        !cursor ||
        cursor.length > 4096 ||
        typeof collectionId !== 'string' ||
        !collectionId ||
        collectionId.length > 128)
    )
      throw new Error('Invalid asset shelf cursor');
    return {
      expectedReader,
      expectedCredential,
      ...(type ? { type } : {}),
      ...(typeof cursor === 'string' && typeof collectionId === 'string' ? { cursor, collectionId } : {}),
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
