import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { preparedPrivateReaderOrigin } from '../private-reader-origin';
import { communityReportTarget, type CommunityReportTarget } from '../reports-read';

export type ReportQueueTarget = CommunityReportTarget | { kind: 'board'; id: string };

const queueAdviceTimeout = 10_000;
const queueResourceType = { board: 'content.board', realm: 'community.realm' } as const;

export type CommunityModerationAdvice<Target extends ReportQueueTarget = CommunityReportTarget> = {
  targets: Target[];
  banRealmId: string | null;
  discussionRealmId?: string;
};

export async function readCommunityModerationAdvice<Target extends ReportQueueTarget>(
  client: KernelClient,
  authorization: string,
  targets: readonly Target[],
  signal?: AbortSignal,
): Promise<CommunityModerationAdvice<Target>> {
  const resources = targets.map((target) => ({
    type: queueResourceType[target.kind],
    id: target.id,
  }));
  const admitted: CommunityModerationAdvice<Target> = { targets: [], banRealmId: null };
  try {
    const result = await readWithin(
      (requestSignal) =>
        client.viewerActions.post(
          { resources },
          { headers: { authorization }, fetch: { cache: 'no-store', signal: requestSignal } },
        ),
      signal,
      queueAdviceTimeout,
    );
    const advice = result.data?.resources;
    if (result.status !== 200 || result.error || !Array.isArray(advice) || advice.length !== targets.length)
      return admitted;
    for (const target of targets) {
      const matches = advice.filter(
        (resource) => resource?.type === queueResourceType[target.kind] && resource.id === target.id,
      );
      if (matches.length !== 1) continue;
      const resource = matches[0]!;
      if (!('viewerActions' in resource) || !Array.isArray(resource.viewerActions)) continue;
      if (
        resource.viewerActions.some(
          (entry) =>
            entry?.action === 'moderation:read_reports' &&
            Array.isArray(entry.operations) &&
            entry.operations.includes(`${target.kind}.reports`),
        )
      )
        admitted.targets.push(target);
      if (
        target.kind === 'realm' &&
        resource.viewerActions.some(
          (entry) =>
            entry?.action === 'moderation:read_reports' &&
            Array.isArray(entry.operations) &&
            entry.operations.includes('publication_place.reports'),
        )
      )
        admitted.discussionRealmId = target.id;
      if (
        target.kind === 'realm' &&
        resource.viewerActions.some(
          (entry) =>
            entry?.action === 'realm:ban' && Array.isArray(entry.operations) && entry.operations.includes('realm.bans'),
        )
      )
        admitted.banRealmId = target.id;
    }
    return admitted;
  } catch (error) {
    if (signal?.aborted) throw error;
    return { targets: [], banRealmId: null };
  }
}

export async function readReportQueueTargets<Target extends ReportQueueTarget>(
  client: KernelClient,
  authorization: string,
  targets: readonly Target[],
  signal?: AbortSignal,
): Promise<Target[]> {
  return (await readCommunityModerationAdvice(client, authorization, targets, signal)).targets;
}

export const loadCommunityQueueTargets = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    if (!Array.isArray(value) || value.length < 1 || value.length > 2) throw new Error('Invalid community scope');
    const targets = value.map(communityReportTarget);
    if (targets.some((target) => !target) || new Set(targets.map((target) => target?.kind)).size !== targets.length)
      throw new Error('Invalid community scope');
    return targets.filter((target): target is CommunityReportTarget => !!target);
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = viewerCredential(request);
    const readerOrigin = await preparedPrivateReaderOrigin(request, authorization);
    if (!authorization || !readerOrigin) {
      const unavailable: CommunityModerationAdvice = { targets: [], banRealmId: null };
      return { readerOrigin: null, ...unavailable };
    }
    const advice = await readCommunityModerationAdvice(kernelClient(), authorization, data, request.signal);
    return { readerOrigin, ...advice };
  });
