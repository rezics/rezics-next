import type { KernelClient } from '@rezics/client';
import type { QueryClient } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { withVerificationDeadline } from '../../account-verification/deadline';
import { configuredKernelOrigin, kernelClient } from '../../kernel/client';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { preparePrivateReaderRead, type PrivateReaderRead } from '../private-reader-lifetime';
import { preparedPrivateReaderOrigin } from '../private-reader-origin';
import {
  decodePublicationSignalsPage,
  parsePublicationSignalsInput,
  publicationSignalsReadKey,
  type PublicationSignalsInput,
  type PublicationSignalsPage,
} from './model';

export type PublicationSignalsRead = PrivateReaderRead & { page: PublicationSignalsPage };
export type PublicationSignalsReader = (
  input: PublicationSignalsInput,
  signal: AbortSignal,
) => Promise<PublicationSignalsRead>;

export async function readNativePublicationSignals(
  client: KernelClient,
  authorization: string,
  input: PublicationSignalsInput,
  signal: AbortSignal,
): Promise<PublicationSignalsPage> {
  try {
    return await withVerificationDeadline(async (deadline): Promise<PublicationSignalsPage> => {
      // The requested cursor is the visible page's anchor. Never refill a nonempty native window.
      const visited = new Set<string>();
      let position = input;
      for (let followed = 0; ; followed++) {
        deadline.throwIfAborted();
        if (position.cursor !== undefined) visited.add(position.cursor);
        const response = await client['publication-places']({
          placeId: input.placeId,
        }).moderation.publicationSignals.get({
          headers: { authorization },
          query: {
            kind: input.publicationKind ?? 'discussion',
            ...(position.cursor === undefined ? {} : { cursor: position.cursor }),
            ...(input.state === undefined ? {} : { state: input.state }),
          },
          fetch: { cache: 'no-store', redirect: 'manual', signal: deadline },
        });
        if ([401, 403, 404].includes(response.status)) return { state: 'denied' };
        if (response.status === 400 || response.status === 409) return { state: 'stale' };
        if (response.status !== 200) return { state: 'unavailable' };
        const page = decodePublicationSignalsPage(response.data, position);
        if (page.state !== 'ready' || page.nextCursor === null) return page;
        if (visited.has(page.nextCursor)) return { state: 'unavailable' };
        if (page.items.length || followed === 3) return page;
        position = { ...input, cursor: page.nextCursor };
      }
    }, signal);
  } catch {
    return { state: 'unavailable' };
  }
}

export const loadPublicationSignals = createServerFn({ method: 'GET' })
  .validator(parsePublicationSignalsInput)
  .handler(async ({ data }): Promise<PublicationSignalsRead> => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    try {
      await prepareSession(request, env as Partial<SessionEnv>);
      const authorization = viewerCredential(request);
      const readerOrigin = await preparedPrivateReaderOrigin(request, authorization);
      if (!readerOrigin || !authorization) return { page: { state: 'denied' } };
      if (!configuredKernelOrigin()) return { readerOrigin, page: { state: 'unavailable' } };
      return {
        readerOrigin,
        page: await readNativePublicationSignals(kernelClient(), authorization, data, request.signal),
      };
    } catch {
      return { page: { state: 'unavailable' } };
    }
  });

const nativeRead: PublicationSignalsReader = (data, signal) => loadPublicationSignals({ data, signal });

export async function preparePublicationSignalsRead(
  client: QueryClient,
  input: PublicationSignalsInput,
  signal: AbortSignal,
  read: PublicationSignalsReader = nativeRead,
) {
  const page = await preparePrivateReaderRead(
    client,
    publicationSignalsReadKey(input),
    () => read(input, signal),
    signal,
  );
  if (page.readerBinding.retired) return { ...page, page: { state: 'denied' as const } };
  if (page.page.state === 'ready' && !page.readerOrigin) return { ...page, page: { state: 'unavailable' as const } };
  return page;
}
