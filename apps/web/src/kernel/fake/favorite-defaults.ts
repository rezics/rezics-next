import type { FakeRoute } from '../fake-modules';
import { subject } from '../recorded/subject.json';
import { collections } from '../recorded/library-collections.json';
import { storyAccountId } from './identities';

type Copy = { audience: 'private' | 'public'; id: string };
let copies: Map<string, Copy> | undefined;
const notes = new WeakMap<Copy, string | null>();

let refuse = false;
let failRead = false;
let discussion: string | undefined;
const book = { resourceId: subject.id, resourceKind: 'subject' };
let page = book;
export function prepareFavoriteChoices(threadId?: string, adverse = false, resource = book) {
  page = resource;
  discussion = threadId;
  const current = new Map<string, Copy>();
  refuse = failRead = adverse;
  if (adverse) {
    current.set('', { id: crypto.randomUUID(), audience: 'public' });
    current.set(collections[0]!.id, { id: crypto.randomUUID(), audience: 'private' });
    current.set(collections[1]!.id, { id: crypto.randomUUID(), audience: 'public' });
  }
  copies = current;
  return () => {
    if (copies === current) {
      copies = undefined;
      discussion = undefined;
    }
  };
}

export function savedDiscussionCopies(threadId: string) {
  if (discussion !== threadId || !copies) return;
  return [...copies].map(([key, copy]) => [key, { ...copy, note: notes.get(copy) ?? null }] as const);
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
      const prefix = discussion ? (query.get('postIds') ?? '') + ':' : '';
      const scoped = query.has('copies')
        ? {
            copies: {
              selected: copies.get(prefix + (collectionId ?? '')) ?? null,
              entries: [...copies].flatMap(([key, copy]) => {
                if (!key.startsWith(prefix)) return [];
                const id = key.slice(prefix.length);
                const collection = collections.find((row) => row.id === id);
                return [
                  {
                    ...copy,
                    destination: collection
                      ? { kind: 'collection', id, title: collection.title }
                      : { kind: 'favorites' },
                  },
                ];
              }),
              next: null,
            },
          }
        : {};
      if (discussion && query.get('threadId') === discussion) {
        const favorite = (postId = '') => copies?.get(postId + ':' + (collectionId ?? ''))?.id ?? null;
        return {
          status: 200,
          available: true,
          ...scoped,
          threadId: discussion,
          ...(collectionId ? { collectionId } : {}),
          threadFavoriteId: favorite(),
          posts: (query.get('postIds') ?? '')
            .split(',')
            .filter(Boolean)
            .map((postId) => ({ postId, favoriteId: favorite(postId) })),
        };
      }
      if (query.get('resourceId') !== page.resourceId || query.get('resourceKind') !== page.resourceKind) return;
      if (failRead && query.has('copies')) {
        failRead = false;
        return { status: 503 };
      }
      return {
        status: 200,
        available: true,
        ...scoped,
        ...(collectionId ? { collectionId } : {}),
        resource: {
          ...page,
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
        (discussion ? threadId !== discussion : resourceId !== page.resourceId || resourceKind !== page.resourceKind) ||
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
    method: 'PATCH',
    path: /^\/v1\/contentFavorites\/([^/]+)$/,
    story: async ({ request, match }) => {
      if (!copies || !request.headers.has('authorization') || !request.headers.has('idempotency-key')) return;
      const entry = [...copies].find(([, row]) => row.id === match?.[1]);
      if (!entry) return { status: 404 };
      const [key, copy] = entry;
      const { audience, note, expectedNote, moveToFirst } = (await request.json()) as {
        audience?: string;
        note?: string | null;
        expectedNote?: string | null;
        moveToFirst?: boolean;
      };
      if (discussion && (note !== undefined || moveToFirst)) {
        if (note !== undefined) {
          if ((notes.get(copy) ?? null) !== expectedNote) return { status: 409 };
          notes.set(copy, note);
        }
        if (moveToFirst) {
          copies.delete(key);
          copies.set(key, copy);
        }
        return { status: 200, id: copy.id };
      }
      if (audience !== 'private' && audience !== 'public') return { status: 400 };
      if (refuse) {
        refuse = false;
        return { status: 403 };
      }
      copy.audience = audience;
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
