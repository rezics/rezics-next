import type { FakeRoute } from '../fake-modules';
import type { KernelRecording } from '../fake';
import type { KernelClient } from '@rezics/client';
import type { RealmAppearanceSnapshot, RealmPresentationImage } from '../../community/realm-presentation';
import { fromPlainText, serializeDocument } from '@rezics/document';
import realm from '../recorded/realm.json';

// Keep the appearance fixture separate from the other community page scenarios.
export const appearanceRealmId = '01a1a100-0000-7000-8000-000000000002';
export const appearanceAddress = 'quiet-novel-club-appearance';
export const appearancePath = `/realms/by-address/${appearanceAddress}`;
// This session credential represents the fixture's recorded Realm owner.
const ownerCredential = 'Bearer recorded-story-token';
type NativeRealm = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['realms']>['get']>>['data']>['realm'];

export const imageId = '0192f3a0-6c1e-7b2a-9d4e-9a2b3c4d0001';
export const revisionId = '01a1a000-0000-7000-8000-000000000014';
// Explicit native DTO fixtures. No runtime source, authority, count or image availability is inferred.
export const image: RealmPresentationImage = {
  id: imageId,
  containerId: appearanceRealmId,
  digest: 'a'.repeat(64),
  width: 320,
  height: 480,
  variants: [{ format: 'webp', width: 320, height: 480 }],
  placeholder: null,
  focalPoint: null,
  credit: null,
};
export const bannerImage = { ...image, id: '0192f3a0-6c1e-7b2a-9d4e-9a2b3c4d0003' };
export const configured: RealmAppearanceSnapshot = {
  realmId: appearanceRealmId,
  head: realm.realm.headRevisionId,
  title: realm.realm.title,
  contextId: realm.realm.contextId,
  state: 'active',
  canManage: true,
  presentation: { avatarMediaId: null, bannerMediaId: null, rules: null },
  avatar: { state: 'none', value: null },
  banner: { state: 'none', value: null },
  rules: { state: 'none', value: null },
};
export const available: RealmAppearanceSnapshot = {
  ...configured,
  presentation: { avatarMediaId: image.id, bannerMediaId: bannerImage.id, rules: { postId: imageId, revisionId } },
  avatar: { state: 'available', value: image },
  banner: { state: 'available', value: bannerImage },
  rules: {
    state: 'available',
    value: {
      postId: imageId,
      revisionId,
      title: 'A thoughtful reading room',
      summary: 'Discuss the work, respect other readers, and mark spoilers.',
      sections: [],
    },
  },
};

/** Explicit native read fixtures shared by the page host and isolated source Pattern. */
export async function appearanceRecording(
  request: Request,
  snapshot = available,
): Promise<KernelRecording | undefined> {
  const path = new URL(request.url).pathname;
  if (request.method === 'POST' && path === '/v1/viewerActions') {
    const body = (await request.json()) as { resources: { type: string; id: string }[] };
    if (!body.resources.every((resource) => resource.type === 'community.realm' && resource.id === snapshot.realmId))
      return;
    return {
      status: 200,
      resources: body.resources.map((resource) => ({
        ...resource,
        viewerActions:
          request.headers.get('authorization') === ownerCredential
            ? [{ action: 'realm:manage', operations: ['realm.update'] }]
            : [],
      })),
    };
  }
  if (request.method !== 'GET') return;
  if (path === `/v1/realmAddresses/${appearanceAddress}`) return { status: 200, realmId: snapshot.realmId };
  if (path === `/v1/realms/${snapshot.realmId}`)
    return {
      status: 200,
      realm: {
        ...realm.realm,
        state: 'active',
        visibility: 'public',
        realmId: snapshot.realmId,
        address: appearanceAddress,
        title: snapshot.title,
        contextId: snapshot.contextId,
        presentation: snapshot.presentation,
        headRevisionId: snapshot.head,
        ownershipState: 'owned',
        orphanedAt: null,
        claimEligibleAt: null,
        governanceReadOnly: false,
      } satisfies NativeRealm,
    };
  if (path === `/v1/realms/${snapshot.realmId}/participation`)
    return request.headers.get('authorization') === ownerCredential
      ? { status: 204 }
      : { status: 403, code: 'forbidden' };
  if (path === `/v1/realms/${snapshot.realmId}/publicationShelf`) return { status: 200, items: [], next: null };
  const presentation = path === `/v1/realms/${snapshot.realmId}/presentation`;
  const page = path === `/v1/realms/${snapshot.realmId}/home`;
  const rules = path === `/v1/realms/${snapshot.realmId}/rulesAuthoring`;
  if (!presentation && !page && !rules) return;
  const body = fromPlainText(
    snapshot.rules.state === 'available' ? `${snapshot.rules.value.title}\n${snapshot.rules.value.summary}` : '',
  );
  const bytes = new TextEncoder().encode(serializeDocument(body));
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  if (rules) {
    if (
      request.headers.get('authorization') !== ownerCredential ||
      !snapshot.presentation.rules ||
      snapshot.rules.state !== 'available'
    )
      return { status: 403, code: 'forbidden' };
    return {
      status: 200,
      realm: { realmId: snapshot.realmId, head: snapshot.head },
      current: {
        state: 'available',
        reference: snapshot.presentation.rules,
        title: snapshot.rules.value.title,
        authorId: realm.realm.author,
        threadId: '01a1a100-0000-7000-8000-000000000041',
        mediaIds: [],
        body,
        language: 'en',
        licence: 'CC-BY-4.0',
        sha256,
        currentRevision: true,
      },
      actions: { create: { state: 'denied' }, edit: { state: 'denied' }, attach: { state: 'allowed' } },
    };
  }
  const home = {
    status: 200,
    community: {
      realmId: snapshot.realmId,
      contextId: snapshot.contextId,
      name: snapshot.title,
      description: realm.realm.summary,
      avatar: snapshot.avatar,
      banner: snapshot.banner,
      rules:
        snapshot.rules.state === 'available'
          ? {
              state: 'available',
              value: { ...snapshot.presentation.rules, body, licence: 'CC-BY-4.0', sha256 },
            }
          : snapshot.rules,
      members:
        snapshot === available
          ? { state: 'current', count: 128, version: '1' }
          : { state: 'unknown', count: null, version: null },
      join: { membership: 'unknown', action: null },
    },
  };
  if (presentation) return { status: 200, community: home.community };
  const { join: _, ...bodyPresentation } = home.community;
  const head = await appearanceRecording(new Request(new URL(`/v1/realms/${snapshot.realmId}`, request.url)), snapshot);
  return {
    status: 200,
    realm: head?.realm,
    presentation: bodyPresentation,
    discussions: { state: 'current', complete: true, pinRevision: '0', threads: [] },
    publications: { items: [], next: null },
    ...(request.headers.get('authorization') === ownerCredential
      ? {
          viewer: {
            readability: 'allowed',
            membership: { state: 'none', since: null, reservationId: null, transactionId: null },
            participation: 'allowed',
          },
          actions: {
            state: 'current',
            enter: {
              state: 'available',
              method: 'GET',
              path: `/v1/realms/${snapshot.realmId}`,
              body: null,
              expectedStatus: 200,
            },
            manage: {
              state: 'available',
              method: 'GET',
              path: `/v1/realms/${snapshot.realmId}/settings`,
              body: null,
              expectedStatus: 200,
            },
            leave: { state: 'prohibited', reason: 'not_authorized' },
          },
        }
      : { viewer: { state: 'anonymous' }, actions: { state: 'sign-in' } }),
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/(realmAddresses|realms)\//,
    story: ({ request }) => appearanceRecording(request),
  },
  { method: 'POST', path: '/v1/viewerActions', story: ({ request }) => appearanceRecording(request) },
];
