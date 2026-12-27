import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../session/expected-reader';
import { parseFilter } from '@rezics/filter';
import type { KernelClient } from '@rezics/client';
import type { FilterDocument } from '@rezics/filter';
import { loadDynamicMembers } from './collections/reader/collection-load';
import { loadMineCollectionsForOwner, MineCollectionsReadError } from './collections/directory/mine-collections';
import type { LibrarySubject } from './reads';

export type LibraryMatchPage =
  | { state: 'ready'; collectionId: string; subjects: (LibrarySubject | null)[]; next: string | null; reset: boolean }
  | { state: 'denied' | 'unavailable' | 'preparing' | 'unsupported' };

export type LibraryMatchRequest = { filter: FilterDocument; cursor?: string; collectionId?: string };

/** The Everything source includes private labels and copies even if a work has no entry state.
 * Bind each continuation to the current owner's native identity. Never substitute public members. */
export async function loadLibraryMatches(
  client: KernelClient,
  owner: string,
  authorization: string,
  input: LibraryMatchRequest,
): Promise<LibraryMatchPage> {
  try {
    const collections = await loadMineCollectionsForOwner(client, owner, authorization);
    const everything = collections.collections.find(
      (c) => c.membershipKind === 'dynamic' && c.builtinKind === 'everything' && c.curatorAccountId === owner,
    );
    if (!everything || (input.collectionId && input.collectionId !== everything.id)) return { state: 'unavailable' };
    const page = await loadDynamicMembers(
      client,
      everything.id,
      input.cursor,
      { headers: { authorization } },
      input.filter,
    );
    if (page.preparing) return { state: 'preparing' };
    if (page.filterStatus === 'unsupported') return { state: 'unsupported' };
    if (page.unavailable || page.filterStatus || page.access) return { state: 'unavailable' };
    return {
      state: 'ready',
      collectionId: everything.id,
      subjects: page.members.map(({ subject }) => subject),
      next: page.next,
      reset: !!page.cursorRestarted,
    };
  } catch (error) {
    if (error instanceof MineCollectionsReadError && (error.state === 'preparing' || error.state === 'denied'))
      return { state: error.state };
    return { state: 'unavailable' };
  }
}

export function matchContinuation(cursor: unknown, collectionId: unknown): { cursor?: string; collectionId?: string } {
  if (
    (cursor !== undefined || collectionId !== undefined) &&
    (typeof cursor !== 'string' ||
      !cursor ||
      cursor.length > 4096 ||
      typeof collectionId !== 'string' ||
      !collectionId ||
      collectionId.length > 128)
  )
    throw new Error('Invalid Library cursor');

  return typeof cursor === 'string' && typeof collectionId === 'string' ? { cursor, collectionId } : {};
}

/** Keep private criteria in the request body. Only the current prepared reader can resolve the native source. */
export const readLibraryMatches = createServerFn({ method: 'POST', strict: false })
  .validator((value: unknown): ExpectedReader & LibraryMatchRequest => {
    if (!validExpectedReader(value)) throw new Error('Missing current Library reader');
    const { expectedReader, expectedCredential } = value;
    const { filter, cursor, collectionId } = value as Record<string, unknown>;
    return {
      expectedReader,
      expectedCredential,
      filter: parseFilter(filter),
      ...matchContinuation(cursor, collectionId),
    };
  })
  .handler(async ({ data }): Promise<LibraryMatchPage> => {
    const { env } = await import('cloudflare:workers');
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, data);
    if (!authorization) return { state: 'denied' };
    return loadLibraryMatches(kernelClient(), data.expectedReader, authorization, data);
  });
