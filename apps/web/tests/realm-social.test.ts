import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { hasRealmCatalogue } from '../src/community/realm-context';
import { loadRealmPage, locateRealm, namePublishedTypes } from '../src/community/realm-page-model';
import { readRealmAppearance } from '../src/community/realm-presentation-native';
import { appearanceAddress, appearanceRealmId, appearanceRecording, available } from '../src/kernel/fake/community';

const request = new Request('https://site.test');
const realmId = appearanceRealmId;
const address = appearanceAddress;
const path = `/v1/realms/${realmId}`;

function workshop(contextId: string | null, replace?: (page: Record<string, unknown>) => void) {
  const calls: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      calls.push(url.pathname);
      const response = await appearanceRecording(request, { ...available, contextId });
      if (!response) throw new Error(`Unexpected request ${url.pathname}`);
      const { status, ...body } = response;
      if (url.pathname === `${path}/home`) replace?.(body);
      return Response.json(body, { status });
    }) as typeof fetch,
  });
  return { calls, client };
}

test('an empty workshop keeps its named Home, presentation, discussions and appearance without a Context read', async () => {
  const { calls, client } = workshop(null);
  expect(await locateRealm(client, request, {}, { realmId }, 'anonymous')).toEqual({ kind: 'redirect', address });
  const page = await loadRealmPage(client, request, {}, { address }, 'anonymous');
  expect(page.realm).toMatchObject({
    id: realmId,
    continuity: { contextId: null, headRevisionId: available.head },
    presentation: { state: 'available', value: { contextId: null, rules: { state: 'available' } } },
    discussions: { state: 'current', complete: true, threads: [] },
    published: [],
    publicationNext: null,
  });
  expect(hasRealmCatalogue(page.realm)).toBe(false);
  expect(await namePublishedTypes(page, 'en')).toBe(page);
  expect(await readRealmAppearance(client, 'Bearer recorded-story-token', realmId)).toMatchObject({
    kind: 'ready',
    snapshot: { contextId: null, head: available.head, canManage: true },
  });
  const addressPath = `/v1/realmAddresses/${address}`;
  expect(calls).toEqual([
    path,
    addressPath,
    addressPath,
    `${path}/home`,
    path,
    '/v1/viewerActions',
    `${path}/presentation`,
    path,
  ]);
});

test('an explicitly configured Global catalogue may be empty', async () => {
  const { client } = workshop(PAGE_GLOBAL_CONTEXT);
  const { realm } = await loadRealmPage(client, request, {}, { address }, 'anonymous');
  expect(realm.published).toEqual([]);
  expect(realm.continuity?.contextId).toBe(PAGE_GLOBAL_CONTEXT);
  expect(hasRealmCatalogue(realm)).toBe(true);
});

test('a malformed choice, mixed presentation or leftover cursor cannot supply a social Home', async () => {
  for (const { client } of [
    workshop(''),
    workshop('invalid'),
    workshop(null, (page) => {
      if (!page.presentation || typeof page.presentation !== 'object') throw new Error('Missing Home presentation');
      Object.assign(page.presentation, { contextId: PAGE_GLOBAL_CONTEXT });
    }),
    workshop(null, (page) => Object.assign(page, { publications: { items: [], next: 'stale' } })),
  ])
    await expect(loadRealmPage(client, request, {}, { address }, 'anonymous')).rejects.toThrow(
      'Realm home source changed',
    );
});
