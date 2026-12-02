import { expect, test } from 'bun:test';
import {
  profileActivityAddress,
  profileActivityDestination,
  profileActivityHref,
  profileActivityText,
} from '../src/accounts/public-profile/activity-search/model';

test('profile activity addresses restore the exact search selection and its opaque continuation', () => {
  const from = '?cursor=ordinary&tag=a&tag=b';
  const selection = { view: 'comments', text: '海 + moon', cursor: '+/=previous:opaque' } as const;
  const href = profileActivityHref('/zh-Hant/@mira/posts', from, '#activity', selection);
  const address = new URL(href, 'https://example.test');

  expect(address.pathname).toBe('/zh-Hant/@mira/posts');
  expect(address.hash).toBe('#activity');
  expect(address.searchParams.getAll('tag')).toEqual(['a', 'b']);
  expect(address.searchParams.has('cursor')).toBe(false);
  expect(profileActivityAddress('posts', address.search)).toEqual({ active: true, valid: true, selection });
  expect(profileActivityHref(address.pathname, address.search, address.hash, { view: 'comments', text: '' })).toBe(
    '/zh-Hant/@mira/posts?tag=a&tag=b&activity=comments#activity',
  );
});

test('ambiguous search fields do not create a valid native request', () => {
  expect(profileActivityAddress('posts', '?q=moon&q=sun').valid).toBe(false);
  expect(profileActivityAddress('discussion', '?activity=comments&q=moon').valid).toBe(false);
  expect(profileActivityAddress('posts', '?searchCursor=old').valid).toBe(false);
  expect(profileActivityAddress('posts', '?activity=comments').valid).toBe(true);
  expect(profileActivityAddress('discussion', '?q=%20').valid).toBe(false);
  expect(profileActivityText('𠮷'.repeat(256))).toHaveLength(512);
  expect(profileActivityText('𠮷'.repeat(257))).toBeUndefined();
});

test('a comment opens its original post and a discussion opens its thread', () => {
  const hit = {
    id: 'post-id',
    kind: 'comment',
    threadId: 'thread-id',
    postId: 'post-id',
    revisionId: 'revision-id',
    placeId: 'place-id',
    title: 'A quiet read',
    createdAt: '2026-12-01T01:00:00Z',
  } as const;
  expect(profileActivityDestination(hit, 'en')).toBe('/en/threads/thread-id/a-quiet-read?post=post-id#post-post-id');
  expect(profileActivityDestination({ ...hit, kind: 'discussion', id: hit.threadId }, 'en')).toBe(
    '/en/threads/thread-id/a-quiet-read',
  );
});
