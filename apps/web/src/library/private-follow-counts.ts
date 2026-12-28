import { ownFollowTarget } from './account-follow-target';
import type { KernelClient } from '@rezics/client';
import { queryOptions } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { personalRead } from '../session/reading-policy';
import { MediaProblem } from '../media/kernel';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { followCountsSearch, type FollowCountsSearch } from './follow-count-address';
import { failure, readCount, type FollowCountState } from './follow-count-result';
import { uuid } from './follow-count-shape';
import { readTargetFollowCount } from './target-follow-count';

export type FollowCountsRead = {
  context: FollowCountsSearch;
  outgoing: FollowCountState;
  target: FollowCountState | null;
  own?: { result: FollowCountState; handle?: string };
};
export type FollowCountsViewer = { subject: string; csrfToken: string | null };
export type FollowCountsPage = FollowCountsRead & { viewer: FollowCountsViewer | null; locale?: string };
export type FollowCountsReader = (input: { data: FollowCountsSearch }) => Promise<FollowCountsPage>;

/** One own GET and at most one contextual GET. Native follow_count.target alone decides management authority. */
export async function readFollowCounts(
  client: KernelClient,
  authorization: string,
  input: FollowCountsSearch,
): Promise<FollowCountsRead> {
  const context = followCountsSearch(input);
  const target =
    context.targetType && context.targetId ? { targetType: context.targetType, targetId: context.targetId } : undefined;
  const options = { headers: { authorization }, fetch: { cache: 'no-store' as const, redirect: 'manual' as const } };
  const [outgoing, targetCount] = await Promise.all([
    readCount(() => client.followCounts.outgoing.get(options)),
    target ? readTargetFollowCount(client, authorization, target) : null,
  ]);
  return { context, outgoing, target: targetCount };
}

async function accountFollowers(client: KernelClient, authorization: string, subject: string) {
  try {
    const current = await ownFollowTarget(client, subject);
    if (current) {
      const result = await readTargetFollowCount(client, authorization, {
        targetType: 'subject',
        targetId: current.targetId,
      });
      return result.state === 'ready' ? { result, handle: current.handle } : { result };
    }
  } catch {
    // An unavailable profile must not erase the independent outgoing observation.
  }
  return { result: { state: 'unavailable' as const } };
}

export async function loadPrivateFollowCounts(
  client: KernelClient | null,
  request: Request,
  env: Partial<SessionEnv>,
  input: FollowCountsSearch,
): Promise<FollowCountsPage> {
  const { requestLocale } = await import('../kernel/client');
  const context = followCountsSearch(input);
  let viewer: FollowCountsViewer | null = null;
  const locale = requestLocale(request) ?? 'en';
  try {
    if (await prepareSession(request, env))
      return { locale, viewer, context, outgoing: { state: 'signed-out' }, target: null };
    const authorization = viewerCredential(request);
    const subject = sessionSubject(request);
    const csrfToken = requestCsrfToken(request);
    if (!authorization || !subject) return { locale, viewer, context, outgoing: { state: 'signed-out' }, target: null };
    viewer = { subject, csrfToken };
    if (client) {
      const [counts, own] = await Promise.all([
        readFollowCounts(client, authorization, context),
        !context.targetType && !context.invalidContext && uuid.test(subject)
          ? accountFollowers(client, authorization, subject)
          : null,
      ]);
      return { locale, viewer, ...counts, ...(own ? { own } : {}) };
    }
  } catch (error) {
    if (error instanceof MediaProblem)
      return {
        locale,
        viewer,
        context,
        outgoing: failure(error.problem.status, error.problem, new Headers(error.headers).get('retry-after')),
        target: null,
      };
  }
  return { locale, viewer, context, outgoing: { state: 'unavailable' }, target: null };
}

export const readPrivateFollowCountsPage = createServerFn({ method: 'GET' })
  .validator(followCountsSearch)
  .handler(async ({ data }): Promise<FollowCountsPage> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const { kernelClient } = await import('../kernel/client');
    // An unconfigured runtime must never use development recordings as private count truth.
    const client = (env as { KERNEL_ORIGIN?: string }).KERNEL_ORIGIN ? kernelClient() : null;
    const page = await loadPrivateFollowCounts(client, getRequest(), env as Partial<SessionEnv>, data);
    const retryAfter = [page.outgoing, page.target, page.own?.result].find(
      (state) => state && 'retryAfter' in state && state.retryAfter,
    );
    if (retryAfter && 'retryAfter' in retryAfter && retryAfter.retryAfter)
      setResponseHeader('retry-after', retryAfter.retryAfter);
    return page;
  });

/** Browser-only read, optionally partitioned by mounted admission; no retries, polling or stale account fallback. */
export function privateFollowCountsQuery(
  viewer: FollowCountsViewer,
  input: FollowCountsSearch,
  read: FollowCountsReader = readPrivateFollowCountsPage,
  lifetime?: { key: string; isCurrent: () => boolean; locale?: string },
) {
  const context = followCountsSearch(input);
  const retired: FollowCountsPage = {
    viewer: null,
    context,
    outgoing: { state: 'unavailable' },
    target: null,
    ...(lifetime?.locale ? { locale: lifetime.locale } : {}),
  };
  return queryOptions({
    ...personalRead,
    queryKey: [
      'library-private-follow-counts',
      viewer.subject,
      context.targetType ?? '',
      context.targetId ?? '',
      !!context.invalidContext,
      ...(lifetime ? [lifetime.key] : []),
    ],
    queryFn: async ({ signal }): Promise<FollowCountsPage> => {
      signal.throwIfAborted();
      if (!viewer.subject.trim() || (lifetime && !lifetime.isCurrent())) return retired;
      const page = await read({ data: context });
      signal.throwIfAborted();
      if (lifetime && !lifetime.isCurrent()) return retired;
      const actualContext = followCountsSearch(page.context);
      if (
        (lifetime?.locale !== undefined && page.locale !== lifetime.locale) ||
        page.viewer?.subject !== viewer.subject ||
        actualContext.targetType !== context.targetType ||
        actualContext.targetId !== context.targetId ||
        !!actualContext.invalidContext !== !!context.invalidContext
      )
        return {
          viewer: null,
          context,
          ...(lifetime?.locale ? { locale: lifetime.locale } : {}),
          outgoing: page.viewer === null && page.outgoing.state !== 'ready' ? page.outgoing : { state: 'unavailable' },
          target: null,
        };
      return page;
    },
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
