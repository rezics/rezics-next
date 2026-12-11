import { expect, test } from 'bun:test';
import { Compile } from 'typebox/compile';
import { SitemapBoardItemSchema } from '../../src/content/schemas.ts';
import { SitemapRealmPageSchema } from '../../src/community/schemas.ts';
import { newId } from '../../src/route/route.ts';
import type { KernelClient } from '@rezics/client';

type DeliveredRealmItem = NonNullable<
  Awaited<ReturnType<KernelClient['sitemap']['realms']['get']>>['data']
>['items'][number];

const realmId = newId(0x4321);
const lastModified = '2026-10-01T00:00:00.000Z';
const realmPage = Compile(SitemapRealmPageSchema());

test('Community owns closed canonical Realm destinations without widening ordinary board items', () => {
  const native = { id: realmId, lastModified };
  const addressed = { kind: 'realm', realmId, address: 'public-home' };
  const fallback = { kind: 'realm', realmId, address: null };
  for (const canonicalDestination of [addressed, fallback]) {
    expect(realmPage.Check({ items: [{ ...native, canonicalDestination }], next: null })).toBe(true);
    expect(Compile(SitemapBoardItemSchema).Check({ ...native, canonicalDestination })).toBe(false);
  }
  const delivered: DeliveredRealmItem = {
    ...native,
    canonicalDestination: { kind: 'realm', realmId, address: 'public-home' },
  };
  expect(realmPage.Check({ items: [delivered], next: null })).toBe(true);
  expect(realmPage.Check({ items: [native], next: null })).toBe(false);
  for (const canonicalDestination of [
    { ...addressed, hostId: realmId },
    { ...addressed, absoluteUrl: 'https://example.test/home' },
    { ...fallback, address: true },
    { kind: 'realm', realmId },
    { kind: 'board', boardId: realmId },
  ]) {
    expect(realmPage.Check({ items: [{ ...native, canonicalDestination }], next: null })).toBe(false);
  }
  expect(Compile(SitemapBoardItemSchema).Check(native)).toBe(true);
});
