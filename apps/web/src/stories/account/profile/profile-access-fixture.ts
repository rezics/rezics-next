import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { resolveView, type PresentationProfile } from '@rezics/composition';
import platformProfile from '@rezics/composition/profiles/platform.json';
import { storyAccountId } from '../../../kernel/fake/identities';
import { storyFollowIsPublic, storyFollowPoint } from '../../../kernel/fake/follow-point';
import { prepareRoutedReadingFixture, readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import recording from '../../../kernel/recorded/accounts.json';
import { profilePage } from './fixtures';

export const profileOwner = recording.accounts[0]!.id;
export const profileReviewer = '0192f3a0-6c1e-7b2a-9d4e-000000000812';

/** The same public page with independent native advice, lifecycle review and erasure decisions. */
export function installProfileAccessFixture(
  role: 'owner' | 'reviewer' | 'visitor' | 'linked',
  {
    failFollowReadback = false,
    collections = true,
    withdrawnCollections,
  }: {
    failFollowReadback?: boolean;
    collections?: boolean;
    withdrawnCollections?: { named: boolean; continued: boolean };
  } = {},
) {
  // Give the linked Subject a valid UUID distinct from both accounts for the owner visibility read.
  const subject = { id: '0192f3a0-6c1e-7b2a-8002-000000000013', label: 'Mira Okabe', type: 'schema:Person' };
  const identity = { ...recording.accounts[0]!, ...(role === 'linked' ? { subject } : {}) };
  const recorded = profilePage({
    accountOnly: role !== 'linked',
    empty: true,
    profile: { ...identity, publicViews: { posts: false, reviews: false, collections: false, realms: true } },
  });
  const page: typeof recorded =
    role === 'linked' && recorded.subject
      ? JSON.parse(JSON.stringify(recorded).replaceAll(recorded.subject, subject.id))
      : recorded;
  const release =
    role === 'linked'
      ? prepareRoutedReadingFixture(
          profileReviewer,
          readingFixture('default', { shelf: { recordAudiences: { follow: 'public' } } }),
        )
      : undefined;
  const visit = { following: false };
  let interrupt = false;
  const original = globalThis.fetch;
  const intercept = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { origin, pathname, searchParams } = new URL(request.url);
    if (origin !== storyKernelOrigin) return original(input, init);
    if (withdrawnCollections && pathname === `/v1/accounts/${profileOwner}/collections`) {
      withdrawnCollections.continued = true;
      return Response.json({ collections: [], next: null });
    }
    if (request.method === 'POST' && pathname === '/v1/pages:read') {
      const { target } = (await request.clone().json()) as { target?: { account?: string; view?: string } };
      if (withdrawnCollections && target?.account === identity.handle) {
        if (request.headers.has('authorization')) return new Response(null, { status: 403 });
        if (target.view === 'collections') {
          // The shipped list has no identity read. The overview decides whether this view is public.
          withdrawnCollections.named = true;
          const { document } = resolveView(
            platformProfile as unknown as PresentationProfile,
            { type: subject.type },
            'collections',
          )!;
          return Response.json({
            ...page,
            account: profileOwner,
            document,
            reads: { r0: { status: 200, body: { collections: [], next: null } } },
          });
        }
      }
      if (target?.account === identity.handle && !target.view) return Response.json({ ...page, account: profileOwner });
    }
    if (request.method === 'GET' && pathname === '/v1/accounts' && searchParams.get('ids') === profileOwner)
      return Response.json({ accounts: [identity], next: null });
    if (role === 'linked' && request.method === 'GET' && !request.headers.has('authorization')) {
      const reader = { id: profileReviewer, kind: 'actor', handle: 'rowan', state: 'active' };
      if (pathname === '/v1/accounts' && searchParams.get('ids') === profileReviewer)
        return Response.json({ accounts: [reader], next: null });
      if (pathname === '/v1/accounts' && searchParams.get('handle') === reader.handle)
        return Response.json({ accounts: [{ ...reader, publicViews: { collections } }], next: null });
      if (pathname === '/v1/publicFollowRecords' && searchParams.get('accountId') === profileReviewer) {
        if (!collections) return Response.json({ code: 'not_found' }, { status: 404 });
        return Response.json({
          entries:
            visit.following && storyFollowIsPublic(visit, subject.id)
              ? [{ target: { resourceKind: 'subject', resourceId: subject.id, title: subject.label } }]
              : [],
          next: null,
        });
      }
    }
    if (request.headers.get('authorization') === 'Bearer recorded-story-token') {
      const attribution = { id: identity.id, kind: 'actor', displayName: identity.displayName };
      if (
        role === 'linked' &&
        page.subject &&
        pathname === '/v1/follows' &&
        searchParams.get('targetType') === 'subject' &&
        searchParams.get('accountKind') === 'actor'
      ) {
        return Response.json({
          follows: visit.following
            ? [
                {
                  targetId: page.subject,
                  targetType: 'subject',
                  ownerId: profileReviewer,
                  reason: 'explicit',
                  state: 'following',
                  target: attribution,
                  accountHandle: identity.handle,
                  updatedAt: '2026-12-15T12:00:00Z',
                },
              ]
            : [],
          next: null,
        });
      }
      if (role === 'linked' && page.subject && pathname === '/v1/follows/' + page.subject) {
        if (interrupt && request.method === 'GET') {
          interrupt = false;
          return Response.json({ code: 'unavailable' }, { status: 503 });
        }
        if (request.method === 'PATCH') interrupt = failFollowReadback;
        if (request.method === 'PUT' || request.method === 'DELETE') visit.following = request.method === 'PUT';
        const result = await storyFollowPoint(visit, request, {
          targetId: page.subject,
          targetType: 'subject',
          target: attribution,
          state: visit.following ? 'following' : 'unfollowed',
        });
        return Response.json(result, { status: result.status });
      }
      if (request.method === 'POST' && pathname === '/v1/viewerActions') {
        const body = await request.clone().json();
        const resource = { type: 'access.account', id: profileOwner };
        if (JSON.stringify(body) === JSON.stringify({ resources: [resource] })) {
          const viewerActions =
            role === 'owner' || (role === 'linked' && storyAccountId() === profileOwner)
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
    release?.();
    if (globalThis.fetch === intercept) globalThis.fetch = original;
  };
}
