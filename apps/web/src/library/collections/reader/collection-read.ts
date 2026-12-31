import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../../kernel/client';
import type { SessionEnv } from '../../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../../session/request';
import { libraryFullQuery } from '../../read-query';
import { readLibraryResult } from '../../read-result';
import { visibilityOf } from '../collection-records';
import type { CollectionVisibility } from '../../settings-contract';

export type CollectionDestination = { id: string; title: string; revision: number; visibility: CollectionVisibility };

/** Capture a current authorized destination revision and audience, never infer it from navigation or member rows. */
export async function loadCollectionDestination(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  id: string,
  visibility?: 'private',
): Promise<CollectionDestination | null> {
  if (await prepareSession(request, sessionEnv)) return null;
  const authorization = viewerCredential(request);
  const viewer = sessionSubject(request);
  if (!authorization || !viewer) return null;
  const { collection } = readLibraryResult(
    await client.collections({ collectionId: id }).get({
      query: libraryFullQuery(),
      headers: { authorization },
    }),
  );
  const audience = visibilityOf(collection.visibility);
  if (
    !audience ||
    collection.id !== id ||
    collection.curatorAccountId !== viewer ||
    collection.membershipKind !== 'curated' ||
    'builtinKind' in collection ||
    (visibility !== undefined && collection.visibility !== visibility) ||
    !Number.isSafeInteger(collection.revision) ||
    collection.revision < 1
  )
    return null;
  return { id: collection.id, title: collection.title, revision: collection.revision, visibility: audience };
}

export const readCollectionDestination = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (typeof input !== 'string' || !input || input.length > 128) throw new Error('Invalid Collection destination');
    return input;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadCollectionDestination(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });
