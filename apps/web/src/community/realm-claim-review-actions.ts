import type { QueryClient } from '@tanstack/react-query';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { sessionQuery } from '../session/query';
import { realmClaimCallerSessionSource } from './realm-claim-caller-lifetime';
import {
  validateRealmClaimApproval,
  validateRealmClaimReviewRead,
  type RealmClaimApprovalInput,
  type RealmClaimReviewInput,
} from './realm-claim-review';
import { approveRealmClaimReview, readRealmClaimReview, type RealmClaimReviewEnv } from './realm-claim-review-native';

export const readRealmClaimReviewPage = createServerFn({ method: 'GET' })
  .validator((input: RealmClaimReviewInput) => validateRealmClaimReviewRead(input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return readRealmClaimReview(kernelClient(), getRequest(), env as RealmClaimReviewEnv, data);
  });

export async function loadRealmClaimReview(client: QueryClient, realmId: string) {
  const queryKey = sessionQuery.queryKey;
  const beforeState = client.getQueryState(queryKey);
  const before = beforeState?.dataUpdateCount;
  const sourceId = typeof window === 'undefined' ? undefined : realmClaimCallerSessionSource(client).id;
  const subject = client.getQueryData<{ subject?: string | null }>(queryKey)?.subject ?? undefined;
  const read = await readRealmClaimReviewPage({ data: { realmId } });
  const afterState = client.getQueryState(queryKey);
  const after = afterState?.dataUpdateCount;
  const afterSubject = client.getQueryData<{ subject?: string | null }>(queryKey)?.subject ?? undefined;
  const sessionStable =
    before !== undefined &&
    before === after &&
    beforeState?.dataUpdatedAt === afterState?.dataUpdatedAt &&
    typeof subject === 'string' &&
    subject === afterSubject;
  return {
    ...read,
    callerRealmId: realmId,
    callerSessionSourceId: sourceId,
    callerSessionSubject: sessionStable ? subject : undefined,
    // Query state markers survive hydration without copying a CSRF credential into loader data.
    callerSessionDataUpdateCount: sessionStable ? before : -1,
    callerSessionDataUpdatedAt: sessionStable ? beforeState!.dataUpdatedAt : -1,
  };
}

export const submitRealmClaimApproval = createServerFn({ method: 'POST' })
  .validator((input: RealmClaimApprovalInput) => validateRealmClaimApproval(input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return approveRealmClaimReview(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });
