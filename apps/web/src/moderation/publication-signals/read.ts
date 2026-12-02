import type { QueryClient } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { withVerificationDeadline } from '../../account-verification/deadline';
import { configuredKernelOrigin } from '../../kernel/client';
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

/** Bind the BFF to the native route while the generated Client is refreshed by its writer. */
export async function readNativePublicationSignals(
  origin: string,
  authorization: string,
  input: PublicationSignalsInput,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<PublicationSignalsPage> {
  try {
    return await withVerificationDeadline(async (deadline) => {
      const url = new URL(`/v1/boards/${encodeURIComponent(input.boardId)}/moderation/publicationSignals`, origin);
      if (input.cursor) url.searchParams.set('cursor', input.cursor);
      const response = await fetcher(url, {
        headers: { authorization },
        cache: 'no-store',
        redirect: 'manual',
        signal: deadline,
      });
      if ([401, 403, 404].includes(response.status)) return { state: 'denied' };
      if (response.status === 400 || response.status === 409) return { state: 'stale' };
      if (response.status !== 200) return { state: 'unavailable' };
      return decodePublicationSignalsPage(await response.json(), input);
    }, signal);
  } catch {
    return { state: 'unavailable' };
  }
}

export const loadBoardPublicationSignals = createServerFn({ method: 'GET' })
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
      const origin = configuredKernelOrigin();
      if (!origin) return { readerOrigin, page: { state: 'unavailable' } };
      return {
        readerOrigin,
        page: await readNativePublicationSignals(origin, authorization, data, request.signal),
      };
    } catch {
      return { page: { state: 'unavailable' } };
    }
  });

const nativeRead: PublicationSignalsReader = (data, signal) => loadBoardPublicationSignals({ data, signal });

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
