import { expect, test } from 'bun:test';
import { follow, mountFollowing, page, realmId, spaceId } from './helpers/following-reading';
import { followedEntryLinks } from '../src/library/following-reading/destinations';
import { displayedFollows, prepareFollowing } from '../src/library/following-reading/presentation';
import { m } from '../src/paraglide/messages.js';
import type { MineFollow } from '../src/library/mine-following';

test('only an identified catalogue entry offers editorial links and no list state travels with them', () => {
  const entry = follow('subject');
  const row = prepareFollowing(page(entry), 'en').rows[0]!;
  const href = row.destination!.href;
  expect(followedEntryLinks(entry, row.destination)).toEqual({
    history: href + '/changes',
    discussion: href + '/discussion',
    sources: href + '/sources',
    proposals: href + '/details#candidate-review',
  });
  for (const target of [null, { ...entry.target!, accountKind: 'actor' as const }, { ...entry.target!, id: realmId }])
    expect(followedEntryLinks({ ...entry, target }, row.destination)).toBeNull();
  expect(followedEntryLinks(entry, null)).toBeNull();
  expect(followedEntryLinks(follow('collection'), row.destination)).toBeNull();
});

test('Zone opening uses only its supplied destination and visible identity', () => {
  const zone = follow('zone');
  const destinations: MineFollow['destination'][] = [
    undefined,
    { kind: 'unavailable' },
    { kind: 'realm', realmId: spaceId, address: 'not-a-zone' },
    { kind: 'realm', realmId, address: null },
  ];
  for (const destination of destinations)
    expect(prepareFollowing(page({ ...zone, destination }), 'en').rows[0]!.destination).toBeNull();
  expect(
    prepareFollowing(page({ ...zone, target: null, destination: { kind: 'zone', zoneId: spaceId } }), 'en').rows[0]!
      .destination,
  ).toBeNull();
});

test('one native-order index at 1/10/20 rows; repeated exact selections do not prepare identities again', () => {
  for (const n of [1, 10, 20]) {
    let presentations = 0;
    const follows = Array.from({ length: n }, (_, i) => {
      const row = follow(i % 2 ? 'collection' : 'subject', `target-${i}`);
      Object.defineProperty(row.target, 'label', {
        get: () => {
          presentations++;
          return `Native ${i}`;
        },
      });
      return row;
    });
    const index = prepareFollowing(page(...follows), 'en');
    expect(index.rows.map((row) => row.follow.targetId)).toEqual(follows.map((row) => row.targetId));
    expect(index.byId.size).toBe(n);
    expect(presentations).toBe(n);
    for (let i = 0; i < 100; i++) expect(index.byId.get(`target-${i % n}`)?.follow).toBe(follows[i % n]);
    expect(presentations).toBe(n);
  }
});

test('local ordering keeps equal names stable and never uses a concealed follow reference as a label', () => {
  const named = (id: string, label: string) => {
    const item = follow('subject', id);
    item.target!.label = label;
    return item;
  };
  const rows = prepareFollowing(
    page(
      named('a', 'Room 10'),
      { ...follow('subject', 'Room 1'), target: null },
      named('room-000085', 'Room 2'),
      named('room-000084', 'Room 2'),
    ),
    'en',
  ).rows;
  const ordered = displayedFollows(rows, { query: '', order: 'title' }, 'en');
  expect(ordered.map(({ follow }) => follow.targetId)).toEqual(['room-000085', 'room-000084', 'a', 'Room 1']);
  expect(displayedFollows(rows, { query: '00008', order: 'original' }, 'en')).toEqual([]);
  expect(displayedFollows(rows, { query: '…000084', order: 'original' }, 'en')).toEqual([rows[3]]);
  const matches = displayedFollows(rows, { query: 'Ｒoom', order: 'title-desc' }, 'en');
  expect(matches.map(({ follow }) => follow.targetId)).toEqual(['a', 'room-000085', 'room-000084']);
  expect(matches[0]).toBe(rows[0]);
});

test('a mixed twenty-row page inspects supplied Subject, Collection, Zone and missing identity without point reads', async () => {
  let reads = 0;
  const subject = follow('subject', 'subject-id');
  const collection = follow('collection', 'collection-id');
  const zone = { ...follow('zone', realmId), destination: { kind: 'zone' as const, zoneId: realmId } };
  const missing = { ...follow('realm', 'missing-id'), target: null };
  const suppliedRealm = {
    ...follow('realm', spaceId),
    destination: { kind: 'realm' as const, realmId: spaceId, address: 'quiet / reading' },
    actions: {
      status: 'available' as const,
      resourceType: 'community.realm' as const,
      resourceId: realmId,
      viewerActions: [{ action: 'realm:join', operations: ['realm.join', 'realm.leave'] }],
    },
  };
  const follows = [
    subject,
    collection,
    suppliedRealm,
    zone,
    missing,
    ...Array.from({ length: 15 }, (_, i) =>
      follow((['realm', 'subject', 'collection'] as const)[i % 3]!, `mixed-${i}`),
    ),
  ];
  const h = await mountFollowing(page(...follows), async (input) => {
    reads++;
    return { ...input, result: { state: 'unavailable' } };
  });
  try {
    expect(reads).toBe(0);
    expect(
      [...h.host.querySelectorAll('[data-follow-target-type]')].map((row) =>
        row.getAttribute('data-follow-target-type'),
      ),
    ).toEqual(follows.map((row) => row.targetType));
    expect(h.host.querySelector<HTMLAnchorElement>(`[data-follow-target-type="realm"] a`)?.getAttribute('href')).toBe(
      '/en/realms/by-address/quiet%20%2F%20reading',
    );
    expect(h.host.querySelector(`[data-follow-target-type="realm"] a`)?.getAttribute('href')).not.toContain(spaceId);
    expect(h.host.querySelector('[data-follow-target-type="subject"] a')?.getAttribute('href')).toContain('/subjects/');
    expect(h.host.querySelector('[data-follow-target-type="collection"] a')?.getAttribute('href')).toBe(
      '/en/collections/collection-id',
    );
    for (const row of [subject, collection, zone]) {
      await h.inspect(row.targetId);
      const panel = h.host.querySelector('[role="dialog"]')!;
      expect(panel.textContent).toContain(row.target!.label as string);
      expect(panel.querySelector('a')?.getAttribute('href')).toContain(
        row.targetType === 'subject'
          ? '/en/subjects/subject-id/'
          : row.targetType === 'zone'
            ? `/en/zones/${realmId}`
            : '/en/collections/collection-id',
      );
      if (row.targetType === 'zone') {
        expect(panel.textContent).toContain('Followed Zone ID');
        expect(panel.textContent).not.toContain(m.following_reading_realm_id());
        expect(panel.textContent).not.toContain(m.following_reading_preparing());
      }
    }
    const missingRow = h.host.querySelectorAll('[data-follow-target-type="realm"]')[1]!;
    await h.settle(() => missingRow.querySelector<HTMLButtonElement>('button[aria-label^="Inspect "]')!.click());
    const panel = h.host.querySelector('[role="dialog"]')!;
    expect(panel.textContent).toContain('public identity is currently unavailable');
    expect(panel.querySelector('a')).toBeNull();
    expect(panel.textContent).toContain(m.following_reading_realm_id());
    expect(panel.textContent).toContain('missing-id');
    expect(reads).toBe(0);
  } finally {
    await h.dispose();
  }
});

test('Collection exposure withdrawal retires retained links and inspection without losing the follow', async () => {
  const h = await mountFollowing(page(follow('collection')));
  try {
    await h.inspect(spaceId);
    const link = h.host.querySelector<HTMLAnchorElement>('[role="dialog"] a')!;
    await h.settle(() => {
      h.client.setQueriesData(
        { predicate: ({ queryKey }) => queryKey[0] === 'exposure' && queryKey[1] === 'viewer' },
        { subject: 'owner', admitted: ['personal_library'] },
      );
      expect(link.dispatchEvent(new h.window.MouseEvent('click', { bubbles: true, cancelable: true }))).toBe(false);
    });
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
    await h.inspect(spaceId);
    expect(h.host.querySelector('[role="dialog"] a')).toBeNull();
    expect(h.host.textContent).toContain(m.following_reading_collection_withdrawn());
    expect(h.host.querySelector('[data-follow-target-type="collection"]')).not.toBeNull();
  } finally {
    await h.dispose();
  }
});

test('identity leads independent Open and Inspect controls; current prose precedes disclosed references and command meaning', async () => {
  let reads = 0;
  const supplied = {
    ...follow('realm'),
    reason: 'membership' as const,
    destination: { kind: 'realm' as const, realmId: spaceId, address: 'quiet-reading' },
  };
  const h = await mountFollowing(page(supplied), async (input) => {
    reads++;
    return {
      ...input,
      result: {
        state: 'ready',
        realm: {
          realmId: spaceId,
          title: 'The current reading circle',
          summary: 'Read slowly together.',
          address: 'quiet-reading',
        },
      },
    };
  });
  try {
    const row = h.host.querySelector<HTMLElement>('[data-follow-target]')!;
    const open = row.querySelector<HTMLAnchorElement>('a')!;
    expect(open.getAttribute('aria-labelledby')).toBe(row.querySelector('h2')!.id);
    expect(open.getAttribute('href')).toBe('/en/realms/by-address/quiet-reading');
    expect(open.closest('button')).toBeNull();
    expect(row.textContent).not.toContain('Required by membership');
    expect(row.textContent).not.toContain(spaceId);
    expect(reads).toBe(0);
    const inspect = await h.inspect(spaceId);
    expect(inspect.getAttribute('aria-expanded')).toBe('true');
    expect(inspect.getAttribute('aria-controls')).toBe('following-inspection');
    expect(row.dataset.followingSelected).toBe('true');
    const panel = h.host.querySelector<HTMLElement>('[role="dialog"]')!;
    const current = panel.querySelector<HTMLElement>('[data-following-current-identity]')!;
    expect(current.textContent).toContain('The current reading circle');
    expect(current.textContent).toContain('Read slowly together.');
    const details = panel.querySelector<HTMLDetailsElement>('details')!;
    expect(details.open).toBe(false);
    expect(current.compareDocumentPosition(details) & h.window.Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    await h.settle(() => details.querySelector('summary')!.click());
    expect(details.open).toBe(true);
    expect(details.textContent).toContain(spaceId);
    expect(details.textContent).toContain('Required by membership');
    expect(details.textContent).toContain('Removing this follow does not leave a community');
    expect(reads).toBe(1);
    await h.settle(() => panel.dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(inspect.getAttribute('aria-expanded')).toBe('false');
    expect(row.dataset.followingSelected).toBeUndefined();
    expect(h.window.document.activeElement).toBe(inspect);
  } finally {
    await h.dispose();
  }
});
