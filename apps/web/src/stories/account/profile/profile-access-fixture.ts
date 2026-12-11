import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import recording from '../../../kernel/recorded/accounts.json';
import { profilePage } from './fixtures';

export const profileOwner = recording.accounts[0]!.id;
export const profileReviewer = '0192f3a0-6c1e-7b2a-9d4e-000000000812';

/** The same public page with independent native advice, lifecycle review and erasure decisions. */
export function installProfileAccessFixture(role: 'owner' | 'reviewer' | 'visitor') {
  const identity = recording.accounts[0]!;
  const page = profilePage({
    accountOnly: true,
    empty: true,
    profile: { ...identity, publicViews: { posts: false, reviews: false, collections: false, realms: true } },
  });
  const original = globalThis.fetch;
  const intercept = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin !== storyKernelOrigin) return original(input, init);
    if (request.method === 'POST' && pathname === '/v1/pages:read') {
      const { target } = (await request.clone().json()) as { target?: { account?: string; view?: string } };
      if (target?.account === identity.handle && !target.view) return Response.json({ ...page, account: profileOwner });
    }
    if (request.method === 'GET' && pathname === '/v1/accounts' && searchParams.get('ids') === profileOwner)
      return Response.json({ accounts: [identity], next: null });
    if (request.headers.get('authorization') === 'Bearer recorded-story-token') {
      if (request.method === 'POST' && pathname === '/v1/viewerActions') {
        const body = await request.clone().json();
        const resource = { type: 'access.account', id: profileOwner };
        if (JSON.stringify(body) === JSON.stringify({ resources: [resource] })) {
          const viewerActions =
            role === 'owner'
              ? [
                  { action: 'account:read', operations: ['account.read_preferences'] },
                  {
                    action: 'account:update',
                    operations: ['account.set_preferences', 'account.read_editable_profile', 'account.update'],
                  },
                ]
              : [];
          return Response.json({ resources: [{ ...resource, viewerActions }] });
        }
      }
      if (request.method === 'POST' && pathname === `/v1/accounts/${profileOwner}/lifecycleReview`) {
        if (role === 'reviewer')
          return Response.json({
            account: identity,
            actions: [],
            current: { state: 'active', minimumAuthnEpoch: '1', fenced: false },
          });
        return Response.json({ code: 'forbidden' }, { status: 403 });
      }
      if (request.method === 'GET' && pathname === `/v1/accounts/${profileOwner}/erasureStatus`)
        return Response.json({ code: 'forbidden' }, { status: 403 });
    }
    return original(request);
  }) as typeof fetch;
  globalThis.fetch = intercept;
  return () => {
    if (globalThis.fetch === intercept) globalThis.fetch = original;
  };
}
