import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { KernelClient } from '@rezics/client';
import { VerificationReadError } from '../../settings/contract/verification';
import { readVerificationStatus } from '../../settings/adapters/verification';
import { readErasureStatus } from '../../accounts/erasure-progress/data';
import { loadLifecycle, type Page as LifecyclePage } from '../../accounts/lifecycle-controls/data';
import { accountSelector, resolveAccount } from '../../accounts/identity-lookup';
import { isMentionHandle } from '../../kernel/mention-handles';

export type AccountDetail = {
  id: string;
  kind: 'actor' | 'organization';
  displayName: string | null;
  handle: string | null;
  automated: boolean;
  verifiedAs: string | null;
  views: ('posts' | 'discussion' | 'reviews' | 'collections' | 'realms')[];
  currentState: Extract<LifecyclePage, { status: 'ready' }>['currentState'] | null;
  deleted: boolean;
  verification: boolean;
  erasure: boolean;
  recover?: boolean;
  unavailable: ('access' | 'erasure' | 'verification' | 'profile')[];
};
export type AccountResult = { status: 'ready'; account: AccountDetail } | { status: 'missing' | 'unavailable' };

/** Only native point reads can supply an identity, a private state or a destination. */
export async function readAccountDetail(
  client: KernelClient,
  kernelOrigin: string,
  authorization: string,
  viewerId: string,
  input: string,
  signal: AbortSignal,
): Promise<AccountResult> {
  const query = accountSelector(input);
  if (!query) return { status: 'missing' };
  const identity = await resolveAccount(client, authorization, query, signal);
  const accountId = identity?.id ?? ('ids' in query ? query.ids : null);
  if (!accountId) return { status: 'missing' };
  const handle = identity?.state === 'active' && isMentionHandle(identity.handle) ? identity.handle : null;
  const [lifecycle, erasure, verification, profile, recover] = await Promise.all([
    loadLifecycle(client, authorization, accountId, undefined, signal),
    readErasureStatus(kernelOrigin, authorization, { accountId, viewerId }, undefined, signal),
    readVerificationStatus(client, accountId, authorization, signal).then(
      () => 'ready' as const,
      (error: unknown) =>
        error instanceof VerificationReadError && [401, 403, 404].includes(error.failure.status)
          ? ('hidden' as const)
          : ('unavailable' as const),
    ),
    handle && identity && !('publicViews' in identity)
      ? resolveAccount(client, authorization, { handle }, signal).catch(() => null)
      : identity,
    client.viewerActions
      .post(
        { resources: [{ type: 'semantic.context', id: PAGE_GLOBAL_CONTEXT }] },
        { headers: { authorization }, fetch: { cache: 'no-store', signal } },
      )
      .then((result) => {
        const global = result.data?.resources[0];
        return (
          !!global &&
          global.type === 'semantic.context' &&
          global.id === PAGE_GLOBAL_CONTEXT &&
          'viewerActions' in global &&
          global.viewerActions.some(
            (entry) =>
              entry.action === 'trash:recover' &&
              entry.operations.includes('trash.retained') &&
              entry.operations.includes('trash.return'),
          )
        );
      })
      .catch(() => false),
  ]);
  signal.throwIfAborted();
  const selected = lifecycle.status === 'ready' ? lifecycle : null;
  const unavailable: AccountDetail['unavailable'] = [];
  if (lifecycle.status === 'unavailable') unavailable.push('access');
  if (erasure.status === 'unavailable') unavailable.push('erasure');
  if (verification === 'unavailable') unavailable.push('verification');
  const target = selected?.account ?? identity;
  if (!target) return { status: unavailable.length ? 'unavailable' : 'missing' };
  // ID lookup returns attribution only. Public links require a matching current handle and public view.
  const deleted = selected?.currentState === 'deleted' || identity?.state === 'deleted';
  const visible =
    !deleted &&
    profile?.id === accountId &&
    profile.state === 'active' &&
    profile.handle === handle &&
    handle &&
    'publicViews' in profile
      ? profile
      : null;
  if (handle && !visible && !deleted) unavailable.push('profile');
  const views: AccountDetail['views'] = [];
  if (visible?.publicViews.posts) views.push('posts', 'discussion');
  if (visible?.publicViews.reviews) views.push('reviews');
  if (visible?.publicViews.collections) views.push('collections');
  if (visible?.publicViews.realms) views.push('realms');
  return {
    status: 'ready',
    account: {
      id: accountId,
      kind: target.kind,
      displayName: !deleted && 'displayName' in target ? target.displayName : null,
      handle: visible?.handle ?? null,
      automated: !deleted && identity?.state === 'active' && identity.automated,
      verifiedAs: visible?.verified ? (visible.subject?.label ?? null) : null,
      views,
      currentState: selected?.currentState ?? null,
      deleted,
      verification: verification === 'ready',
      recover: !deleted && recover,
      erasure: erasure.status === 'ready',
      unavailable,
    },
  };
}
