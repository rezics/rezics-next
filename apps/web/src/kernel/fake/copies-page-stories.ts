import { resetCopyKindsStory } from './copies-kinds';
import { storyAccountId, storyViewerId } from './identities';
import type { FakeRoute } from '../fake-modules.ts';
import recording from '../recorded/library-copies.json';

export type CopiesStoryMode =
  | 'none'
  | 'one'
  | 'many'
  | 'long'
  | 'unavailable'
  | 'error'
  | 'refusal'
  | 'stale-delete'
  | 'denied-detail'
  | 'exact-copy';
let mode: CopiesStoryMode = 'many';
let exactCopyRead: { accountId: string; id: string; status: number } | undefined;

/** Set the copies fixture before mounting a page story. */
export function setCopiesStoryMode(next: CopiesStoryMode): void {
  resetCopyKindsStory();
  mode = next;
  exactCopyRead = undefined;
}

export function exactCopyStoryRead() {
  return exactCopyRead;
}

const base = recording.copies.map((copy, index) => ({ ...copy, kind: index === 1 ? 'digital' : 'physical' }));
export const exactCopyStoryFixture = {
  ...base[0]!,
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000812',
  location: 'Reading room shelf B',
  source: 'Reading room book sale',
  acquiredOn: '2026-11-23',
  note: 'Keep the fold-out map tucked inside the back cover.',
};
const exactStoryCopies = () => (storyAccountId() === storyViewerId ? [exactCopyStoryFixture] : []);

const many = [
  ...base,
  ...base.slice(0, 1).map((copy) => ({
    ...copy,
    id: '01a17a3b-7065-7048-8c7f-f4ccfae1f400',
    status: 'lent',
    note: 'Loaned to a friend.',
  })),
  ...base.slice(1, 2).map((copy) => ({
    ...copy,
    id: '01a17a3b-7065-7048-8c7f-f4ccfae1f401',
    status: 'disposed',
    note: 'Passed along.',
  })),
];

export const routes: FakeRoute[] = [
  {
    method: 'DELETE',
    path: /^\/v1\/copies\/[^/]+$/,
    story: () =>
      mode === 'stale-delete'
        ? { status: 409, code: 'conflict', type: 'https://rezics.com/problems/conflict' }
        : undefined,
  },
  {
    method: 'GET',
    path: '/v1/copies',
    story: () => {
      if (mode === 'exact-copy') return { status: 200, copies: exactStoryCopies(), next: null };
      if (mode === 'unavailable')
        return { status: 503, type: 'https://rezics.com/problems/unavailable', code: 'unavailable' };
      if (mode === 'error')
        return { status: 500, type: 'https://rezics.com/problems/internal_error', code: 'internal_error' };
      if (mode === 'long') {
        const template = many[0]!;
        const copies = Array.from({ length: 12 }, (_, index) => ({
          ...template,
          id: `0192f3a0-6c1e-7b2a-9d4e-${String(index + 1).padStart(12, '0')}`,
          note: `Library copy story ${index + 1}`,
        }));
        return { status: 200, copies, next: null };
      }
      return {
        status: 200,
        copies:
          mode === 'none'
            ? []
            : mode === 'one' || mode === 'stale-delete' || mode === 'denied-detail'
              ? base.slice(0, 1)
              : many,
        next: null,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/copies\/[^/]+$/,
    story: ({ request }) => {
      if (mode === 'denied-detail') return { status: 403, code: 'forbidden' };
      const id = new URL(request.url).pathname.split('/').at(-1);
      const copy = (mode === 'exact-copy' ? exactStoryCopies() : many).find((copy) => copy.id === id);
      const result = copy ? { status: 200, copy } : { status: 404, code: 'not_found' };
      if (mode === 'exact-copy' && id) exactCopyRead = { accountId: storyAccountId(), id, status: result.status };
      return result;
    },
  },
  {
    method: 'POST',
    path: '/v1/copies',
    story: () =>
      mode === 'refusal'
        ? { status: 422, type: 'https://rezics.com/problems/invalid_request', code: 'invalid_request' }
        : undefined,
  },
];
