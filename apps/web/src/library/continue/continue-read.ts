import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../../session/reading-policy';
import { personalRead } from '../../session/reading-policy';
import { contentMediaFailure } from '../../media/content-failure';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { nativeContinueSource } from './continue-adapter';
import { continueAddress } from './continue-address';
import { CONTINUE_LIMIT, continueFailure, type ContinueResult, type ContinueSource } from './continue-source';

export { CONTINUE_LIMIT, continueProgress } from './continue-source';
export type { ContinueEntry, ContinueProgress, ContinueResult, ContinueView } from './continue-source';

const readLibraryContinuePage = createServerFn({ method: 'GET' })
  .validator((input: { cursor?: unknown }) => continueAddress(input))
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    if (data.malformed) return { state: 'unavailable', reason: 'invalid-address' } as const;
    const { env } = await import('cloudflare:workers');
    const { kernelClient, requestLocale } = await import('../../kernel/client');
    const request = getRequest();
    return loadContinueState(kernelClient(requestLocale(request)), request, env as Partial<SessionEnv>, data);
  });

/** Shared private result for Library and its reachable Continue destination. */
export function readContinueEntries(input: { data: { cursor?: unknown } } = { data: {} }) {
  return readLibraryContinuePage(input);
}

export function libraryContinueQuery(locale: string, cursor?: string) {
  return queryOptions({
    ...personalRead,
    queryKey: ['library-continue', locale, cursor ?? ''],
    queryFn: () => readLibraryContinuePage({ data: { cursor } }),
    retry: false,
    refetchOnWindowFocus: false,
  });
}

/** Serializes readiness/failure separately from successful empty for every private page caller. */
export async function loadContinueState(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  input: { cursor?: unknown } = {},
  source: ContinueSource = nativeContinueSource,
): Promise<ContinueResult> {
  const address = continueAddress(input);
  if (address.malformed) return { state: 'unavailable', reason: 'invalid-address' };
  try {
    if (await prepareSession(request, sessionEnv, { refresh: false })) return { state: 'signed-out' };
    const authorization = viewerCredential(request);
    if (!authorization) return { state: 'signed-out' };
    const result = await source(client, authorization, { limit: CONTINUE_LIMIT, ...address }, request.signal);
    return result.state === 'loaded' ? { ...result, entries: result.entries.slice(0, CONTINUE_LIMIT) } : result;
  } catch (error) {
    if (isPlatformClosedError(error)) return { state: 'closed' };
    const failure = contentMediaFailure(error);
    if (failure) return continueFailure(failure.status, new Headers(failure.headers).get('retry-after'), failure.problem);
    return { state: 'unavailable' };
  }
}
