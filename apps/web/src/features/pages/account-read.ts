import { accountOf, type AccountProfile } from './account-profile-reading';
export { accountOf, viewIsPublic, type AccountProfile } from './account-profile-reading';
import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import type { SessionEnv } from '../../session/client';
import { readTargetFollowCount, type FollowCountTarget } from '../../library/private-follow-counts';

export type AccountViewerActions =
  | { state: 'ready'; actions: { action: string; operations: string[] }[]; securityHref: string | null }
  | { state: 'unavailable' };

export type AccountPageContext =
  | {
      state: 'ready';
      profile: AccountProfile;
      viewerState: 'signed-in' | 'signed-out';
      actions: { action: string; operations: string[] }[];
      securityHref: string | null;
      followCountsTarget: FollowCountTarget | null;
    }
  | { state: 'unavailable' };

/** Compose only the public allowlist and the native viewer-action answer for this displayed account. */
export function accountPageContextFromReads(
  id: string,
  publicBody: unknown,
  viewer: AccountViewerActions | undefined,
): AccountPageContext {
  const profile = accountOf(publicBody);
  if (!profile || profile.id !== id || viewer?.state === 'unavailable') return { state: 'unavailable' };
  return {
    state: 'ready',
    profile: {
      ...profile,
      ...(profile.operated || profile.operatorId !== null ? { operated: true } : {}),
      operatorId: null,
    },
    viewerState: viewer ? 'signed-in' : 'signed-out',
    actions: viewer?.state === 'ready' ? viewer.actions : [],
    securityHref: viewer?.state === 'ready' ? viewer.securityHref : null,
    followCountsTarget: null,
  };
}

/** Reopen the exact current profile before offering a native-admitted private count destination. */
export async function loadAccountPageContext(
  client: KernelClient,
  id: string,
  authorization: string | null,
  securityHref: string | null,
  includeFollowCounts: boolean,
): Promise<AccountPageContext> {
  const options = { fetch: { cache: 'no-store' as const, redirect: 'manual' as const } };
  const identity = await client.accounts.get({ ...options, query: { ids: id } });
  if (identity.error || identity.status !== 200 || !identity.data) return { state: 'unavailable' };
  const profile = accountOf(identity.data);
  if (profile?.id !== id) return { state: 'unavailable' };
  if (!authorization) return accountPageContextFromReads(id, identity.data, undefined);

  const advice = await client.viewerActions.post(
    { resources: [{ type: 'access.account', id }] },
    { ...options, headers: { authorization } },
  );
  if (advice.error || advice.status !== 200) return { state: 'unavailable' };
  const resource = advice.data?.resources.find((item) => item.type === 'access.account' && item.id === id);
  if (!resource || !('viewerActions' in resource)) return { state: 'unavailable' };
  const context = accountPageContextFromReads(id, identity.data, {
    state: 'ready',
    actions: resource.viewerActions,
    securityHref,
  });
  if (context.state !== 'ready' || !includeFollowCounts || !profile.handle || profile.movedTo) return context;

  try {
    const result = await client.accounts.get({ ...options, query: { handle: profile.handle } });
    const current = result.status === 200 && !result.error ? accountOf(result.data) : undefined;
    if (current?.id !== id || current.handle !== profile.handle || current.movedTo || !current.subject) return context;
    const target = { targetType: 'subject', targetId: current.subject.id } as const;
    const count = await readTargetFollowCount(client, authorization, target);
    return count.state === 'ready' ? { ...context, followCountsTarget: target } : context;
  } catch {
    return context;
  }
}

/** Personal BFF read: the browser supplies only the displayed Account key. */
export const readAccountViewerActions = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    if (
      typeof value !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    )
      throw new Error('Invalid account');
    return value;
  })
  .handler(async ({ data }): Promise<AccountPageContext> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const sessionEnv = env as Partial<SessionEnv>;
    const { prepareSession, viewerCredential } = await import('../../session/request');
    const { kernelClient } = await import('../../kernel/client');
    const { securityHrefFromIssuer } = await import('../../settings/account-safety-links');
    try {
      const request = getRequest();
      const stale = await prepareSession(request, sessionEnv);
      return await loadAccountPageContext(
        kernelClient(),
        data,
        stale ? null : (viewerCredential(request) ?? null),
        securityHrefFromIssuer(sessionEnv.AUTH_ISSUER),
        Boolean((env as { KERNEL_ORIGIN?: string }).KERNEL_ORIGIN),
      );
    } catch {
      return { state: 'unavailable' };
    }
  });

export function accountOperationAllowed(
  value: AccountViewerActions | AccountPageContext | undefined,
  action: string,
  operation: string,
): boolean {
  return (
    value?.state === 'ready' &&
    value.actions.some((entry) => entry.action === action && entry.operations.includes(operation))
  );
}
