import { expect, test } from 'bun:test';
import { observeSearchRealmEntries, realmEntryFollowing } from '../../src/search/realm-entry.ts';
import type { RealmEntryCard } from '../../src/community/realm-discovery-entry-contract.ts';
import type { DiscoveryPage } from '../../src/search/discovery.ts';

const id = '00000000-0000-4000-8000-000000000811';
const reader = '00000000-0000-4000-8000-000000000813';
function fixture(address: string | null = 'reading') {
  const card: RealmEntryCard = {
    id,
    address,
    title: 'Reading Realm',
    description: 'Current purpose',
    binding: 'source-1',
    presentation: {
      identity: { kind: 'realm', id, name: 'Current identity' },
      avatar: { state: 'none' },
    },
    destination: { kind: 'realm', realmId: id, address },
    actions: {
      status: 'available',
      resourceType: 'community.realm',
      resourceId: id,
      viewerActions: [
        { action: 'realm:read', operations: ['realm.home'] },
        { action: 'realm:join', operations: ['realm.join'] },
      ],
    },
  };
  const page: DiscoveryPage = {
    hits: [
      {
        key: { owner: 'community', kind: 'realm', route: 0, id },
        summary: {
          kind: 'realm',
          value: {
            id,
            address: card.address!,
            title: card.title,
            summary: card.description,
          },
        },
      },
    ],
    kinds: { values: [], next: null },
    next: 'continuation',
    as_of: '2026-11-04T00:00:00Z',
  };
  return { card, page, cards: new Map([[id, card]]) };
}
const actor = {
  kind: 'account' as const,
  accountId: reader,
  clientId: reader,
  scopes: [],
  requestedBy: null,
  authnEpoch: 0,
};
test('one aggregate observes exact Realm following separately from current Realm entry and fences its producer', async () => {
  const f = fixture();
  let seeks = 0,
    edges = 0,
    current = true;
  const observation = await observeSearchRealmEntries({
    page: f.page,
    actor,
    deadline: Date.now() + 10000,
    read: async (ids) => {
      seeks++;
      expect(ids).toEqual([id]);
      return f.cards;
    },
    follow: async (input) => {
      edges++;
      expect(input.actor).toEqual(actor);
      expect(input.ids).toEqual([id]);
      return {
        rows: new Map([[id, { state: 'current', following: true, action: 'allowed' }]]),
        current: async () => current,
      };
    },
  });
  expect(observation.page.realmEntries).toEqual({
    reader,
    rows: [
      {
        id,
        destination: { kind: 'realm', realmId: id, address: 'reading' },
        entry: 'allowed',
        admission: 'allowed',
        follow: { state: 'current', following: true, action: 'allowed' },
      },
    ],
  });
  expect(observation.page.hits[0]!.summary).toMatchObject({ value: { presentation: f.card.presentation } });
  expect(observation.page.next).toBe('continuation');
  expect(await observation.finish()).toBe(true);
  current = false;
  expect(await observation.finish()).toBe(false);
  expect(edges).toBe(1);
  expect(seeks).toBe(3);
});
test('an address is optional and signed-out admission and follow prompt sign-in', async () => {
  const f = fixture(null);
  for (const who of [actor, { kind: 'anonymous' as const }]) {
    const observed = await observeSearchRealmEntries({
      page: f.page,
      actor: who,
      deadline: Date.now() + 10000,
      read: async () => f.cards,
    });
    expect(observed.page.realmEntries?.rows[0]).toMatchObject({
      destination: { kind: 'realm', realmId: id, address: null },
      admission: who.kind === 'account' ? 'allowed' : 'sign-in',
      follow: { state: who.kind === 'account' ? 'unavailable' : 'sign-in' },
    });
  }
});
test('final owner disclosure retires changed address, title, media, entry and concealed Realms', async () => {
  for (const change of [
    (c: RealmEntryCard) => ({ ...c, address: 'replaced' }),
    (c: RealmEntryCard) => ({ ...c, title: 'New title' }),
    (c: RealmEntryCard) => ({ ...c, presentation: { ...c.presentation, avatar: { state: 'withheld' as const } } }),
    (c: RealmEntryCard) => ({
      ...c,
      destination: { kind: 'unavailable' as const },
      actions: { status: 'unavailable' as const },
    }),
    (_c: RealmEntryCard) => undefined,
  ]) {
    const f = fixture();
    const observation = await observeSearchRealmEntries({
      page: f.page,
      actor,
      deadline: Date.now() + 10000,
      read: async () => f.cards,
    });
    const changed = change(f.card);
    if (changed) f.cards.set(id, changed);
    else f.cards.clear();
    expect(await observation.finish()).toBe(false);
  }
});
test('stale indexed hints cannot authorize identity, association or a fallback', async () => {
  const f = fixture();
  f.cards.clear();
  await expect(
    observeSearchRealmEntries({ page: f.page, actor, deadline: Date.now() + 10000, read: async () => f.cards }),
  ).rejects.toThrow();
  const other = fixture();
  other.cards.set(id, { ...other.card, title: 'Different Realm' });
  await expect(
    observeSearchRealmEntries({ page: other.page, actor, deadline: Date.now() + 10000, read: async () => other.cards }),
  ).rejects.toThrow();
});

test('declined media remains explicit while entry and follow advice have independent unavailable or disabled states', async () => {
  for (const state of ['withheld', 'unavailable'] as const) {
    const f = fixture();
    f.cards.set(id, {
      ...f.card,
      presentation: { ...f.card.presentation, avatar: { state } },
      actions: { status: 'unavailable' },
      destination: { kind: 'unavailable' },
    });
    const result = await observeSearchRealmEntries({
      page: f.page,
      actor,
      deadline: Date.now() + 10000,
      read: async () => f.cards,
      follow: async () => ({
        rows: new Map([[id, { state: 'current', following: false, action: 'disabled' }]]),
        current: async () => true,
      }),
    });
    expect(result.page.hits[0]!.summary).toMatchObject({ value: { presentation: { avatar: { state } } } });
    expect(result.page.realmEntries?.rows[0]).toMatchObject({
      entry: 'unavailable',
      admission: 'unavailable',
      follow: { state: 'current', following: false, action: 'disabled' },
    });
  }
});

test('shared Library observation follows the exact Realm, keeps disabled advice and rejects a changed final edge', async () => {
  const { page, cards } = fixture();
  let following = true;
  let calls = 0;
  const follow = realmEntryFollowing(async (viewer, targets) => {
    calls++;
    expect(viewer).toEqual(actor);
    expect(targets).toHaveLength(1);
    expect(targets[0]?.targetId).toBe(id);
    expect(targets[0]?.targetType).toBe('realm');
    expect(targets[0]?.source).toMatch(/^[a-f0-9]{64}$/);
    return {
      state: 'current',
      accountId: reader,
      partition: 0,
      rows: targets.map((target) => ({ ...target, following, actions: { follow: true, unfollow: false } })),
    };
  });
  const result = await observeSearchRealmEntries({ page, actor, deadline: 100, read: async () => cards, follow });
  expect(result.page.realmEntries?.rows[0]?.follow).toEqual({ state: 'current', following: true, action: 'disabled' });
  expect(await result.finish()).toBe(true);
  following = false;
  expect(await result.finish()).toBe(false);
  expect(calls).toBe(3);
});
