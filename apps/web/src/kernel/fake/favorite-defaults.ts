import type { FakeRoute } from '../fake-modules';
import { subject } from '../recorded/subject.json';
import { collections } from '../recorded/library-collections.json';
import { storyAccountId } from './identities';

type Copy = { audience: 'private' | 'public'; id: string };
let copies: Map<string, Copy> | undefined;

let discussion: string | undefined;
export function prepareFavoriteChoices(threadId?: string) {
  discussion = threadId;
  const current = new Map<string, Copy>();
  copies = current;
  return () => {
    if (copies === current) {
      copies = undefined;
      discussion = undefined;
    }
  };
}

export function savedAudience(destination = '') {
  return copies?.get(destination)?.audience;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/collections',
    story: ({ request }) => {
      const query = new URL(request.url).searchParams;
      if (
        !copies ||
        !request.headers.has('authorization') ||
        query.has('ownerManagement') ||
        query.get('curatorAccountId') !== storyAccountId()
      )
        return;
      return {
        status: 200,
        next: null,
        collections: collections.map((row) => ({
          ...row,
          membershipKind: 'curated',
          curatorAccountId: storyAccountId(),
          curator: { ...row.curator, id: storyAccountId() },
        })),
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/contentFavorites/states',
    story: ({ request }) => {
      if (!copies || !request.headers.has('authorization')) return;
      const query = new URL(request.url).searchParams;
      const collectionId = query.get('collectionId');
      if (discussion && query.get('threadId') === discussion) {
        const favorite = (postId = '') => copies?.get(postId + ':' + (collectionId ?? ''))?.id ?? null;
        return {
          status: 200,
          available: true,
          threadId: discussion,
          ...(collectionId ? { collectionId } : {}),
          threadFavoriteId: favorite(),
          posts: (query.get('postIds') ?? '')
            .split(',')
            .filter(Boolean)
            .map((postId) => ({ postId, favoriteId: favorite(postId) })),
        };
      }
      if (query.get('resourceId') !== subject.id || query.get('resourceKind') !== 'subject') return;
      return {
        status: 200,
        available: true,
        ...(collectionId ? { collectionId } : {}),
        resource: {
          resourceId: subject.id,
          resourceKind: 'subject',
          favoriteId: copies.get(collectionId ?? '')?.id ?? null,
        },
        threadId: null,
        threadFavoriteId: null,
        posts: [],
      };
    },
  },
  {
    method: 'PUT',
    path: '/v1/contentFavorites/target',
    story: async ({ request }) => {
      const active = copies;
      if (!active || !request.headers.has('authorization') || !request.headers.has('idempotency-key')) return;
      const {
        threadId,
        postId,
        resourceKind,
        resourceId,
        collectionId = '',
        audience,
      } = (await request.json()) as Record<string, string>;
      if (
        (discussion ? threadId !== discussion : resourceId !== subject.id || resourceKind !== 'subject') ||
        (audience !== 'private' && audience !== 'public') ||
        (collectionId && !collections.some((row) => row.id === collectionId))
      )
        return { status: 400 };
      const key = discussion ? (postId ?? '') + ':' + collectionId : collectionId;
      const copy: Copy = active.get(key) ?? { audience, id: crypto.randomUUID() };
      active.set(key, copy);
      return { status: 200, id: copy.id };
    },
  },
  {
    method: 'DELETE',
    path: /^\/v1\/contentFavorites\/([^/]+)$/,
    story: ({ request, match }) => {
      if (!copies || !request.headers.has('authorization') || !request.headers.has('idempotency-key')) return;
      for (const [destination, copy] of copies) {
        if (copy.id !== match?.[1]) continue;
        copies.delete(destination);
        return { status: 200 };
      }
      return { status: 404 };
    },
  },
];
