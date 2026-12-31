import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createKernelClient } from '@rezics/client';
import {
  RealmDiscoverySection,
  type RealmDiscoveryEntry,
  type RealmDiscoverySort,
  type RealmDiscoveryState,
} from '../src/community/realm-discovery';
import { loadRealmDiscovery, publicRealmDestinations } from '../src/community/realm-discovery/source';
import { withPlatformClosedRecognition } from '../src/kernel/platform-closed';
import realm from '../src/kernel/recorded/board-realm-realm.json';
import { m } from '../src/paraglide/messages.js';

const card: RealmDiscoveryEntry = {
  realmId: realm.realm.realmId,
  address: realm.realm.address,
  name: realm.realm.title,
  description: realm.realm.summary,
  visibility: 'public',
  joinPolicy: 'open',
  avatar: null,
};
const selected = {
  id: '0192f3a0-6c1e-7b2a-a001-000000000001',
  containerId: card.realmId,
  digest: 'a'.repeat(64),
  width: 160,
  height: 160,
  variants: [{ format: 'webp' as const, width: 160, height: 160 }],
  placeholder: null,
  focalPoint: { x: 0.25, y: 0.75 },
  credit: null,
};
function render(state: RealmDiscoveryState, sort: RealmDiscoverySort = 'popular', locale = 'en') {
  return renderToStaticMarkup(
    createElement(RealmDiscoverySection, { sort, state, locale, onNext: () => {}, onRetry: () => {} }),
  );
}

test('All Realms admits active and unclaimed addresses and links each card by its Realm identity', async () => {
  const claimed = { ...card, realmId: selected.id, address: 'question-readers', name: 'Question Readers Realm' };
  const client = createKernelClient('https://kernel.test', {
    fetch: async () => Response.json({ realms: [claimed, card], next: null }),
  });
  const directory = await loadRealmDiscovery(client, { sort: 'all', limit: 20 });
  expect(directory).toEqual({ kind: 'ready', realms: [claimed, card], next: null });
  const markup = render(directory, 'all');
  expect(markup).toContain(claimed.name);
  expect(markup).toContain(`href="/en/realms/${claimed.realmId}"`);
  expect(markup).toContain(`href="/en/realms/${card.realmId}"`);
});

test('listed introductions can open from All, but guest publication choices and rankings require public reading', async () => {
  const introduction: RealmDiscoveryEntry = {
    ...card,
    name: 'Translation circle',
    description: '',
    visibility: 'protected',
    joinPolicy: 'approval_required',
  };
  const client = createKernelClient('https://kernel.test', {
    fetch: async () => Response.json({ realms: [introduction], next: 'continue' }),
  });
  const all = await loadRealmDiscovery(client, { sort: 'all' });
  expect(all).toEqual({ kind: 'ready', realms: [introduction], next: 'continue' });
  const markup = render(all, 'all');
  expect(markup).toContain('Private · Approval required');
  expect(markup).toContain(`href="/en/realms/${introduction.realmId}"`);
  expect(publicRealmDestinations([introduction])).toEqual([]);
  expect(publicRealmDestinations([introduction, card])).toEqual([card]);
  expect(await loadRealmDiscovery(client, { sort: 'popular' })).toEqual({ kind: 'unavailable' });
});

test('the assigned real current-authorized journey binds its native source while privacy retry and request bounds remain meaningful', async () => {
  for (const sort of ['popular', 'trending'] as const) {
    const calls: Request[] = [];
    const cursor = 'opaque-native-page';
    const responses = [
      Response.json({ realms: [], next: cursor }),
      Response.json({ realms: [card], next: null }),
      Response.json({ code: 'dependency_unavailable' }, { status: 503 }),
      Response.json({ realms: [{ ...card, avatar: selected }], next: null }),
      Response.json({ code: 'platform_closed' }, { status: 403 }),
      Response.json({ code: 'not_found' }, { status: 404 }),
    ];
    const client = createKernelClient('https://kernel.test', {
      fetch: async (input, init) => {
        calls.push(new Request(input, init));
        const response = responses.shift();
        if (!response) throw new Error('Unexpected additional request');
        return response;
      },
    });
    const sparse = await loadRealmDiscovery(client, { sort, limit: 2 });
    expect(sparse).toEqual({ kind: 'ready', realms: [], next: cursor });
    expect(calls).toHaveLength(1);
    const emptyPage = render(sparse, sort);
    expect(emptyPage).toContain(m.realm_discovery_page_empty({}, { locale: 'en' }));
    expect(emptyPage).toContain(m.library_window_number({ page: 2 }, { locale: 'en' }));
    expect(emptyPage).not.toContain(m.realm_discovery_empty({}, { locale: 'en' }));
    const ready = await loadRealmDiscovery(client, { sort, limit: 2, cursor });
    expect(ready).toEqual({ kind: 'ready', realms: [card], next: null });
    const markup = render(ready, sort, 'zh-Hant');
    expect(markup).toContain(`/zh-Hant/realms/${card.realmId}`);
    expect(markup).toContain(card.name);
    expect(markup).toContain(card.description);
    expect(markup).toContain('data-slot="realm-discovery-initials"');
    expect(markup).not.toContain('/realms/by-address/');
    expect(calls).toHaveLength(2);
    const unavailable = await loadRealmDiscovery(client, { sort, limit: 2 });
    expect(unavailable).toEqual({ kind: 'unavailable' });
    expect(render(unavailable)).toContain(m.realm_discovery_retry({}, { locale: 'en' }));
    expect(render(unavailable)).not.toContain(card.name);
    const retry = await loadRealmDiscovery(client, { sort, limit: 2 });
    expect(retry).toEqual({ kind: 'ready', realms: [{ ...card, avatar: selected }], next: null });
    const image = render(retry, sort);
    expect(image).toContain(`/media/${selected.id}/webp-160`);
    expect(image).toContain('data-slot="media-image"');
    expect(image).not.toContain('https://kernel.test');
    const closed = await loadRealmDiscovery(client, { sort, limit: 2 });
    expect(closed).toEqual({ kind: 'closed' });
    const closedMarkup = render(closed, sort);
    expect(closedMarkup).not.toContain(card.name);
    expect(closedMarkup).not.toContain('data-realm-page-action');
    expect(closedMarkup.match(/<button\b/gu)).toHaveLength(1);
    expect(closedMarkup).toContain(`aria-label="${m.board_feed_order_help()}"`);
    expect(await loadRealmDiscovery(client, { sort, limit: 2 })).toEqual({ kind: 'unavailable' });
    expect(calls).toHaveLength(6);
    for (const [index, request] of calls.entries()) {
      const url = new URL(request.url);
      expect(request.method).toBe('GET');
      expect(url.pathname).toBe('/v1/realms/discovery');
      expect(url.searchParams.get('sort')).toBe(sort);
      expect(url.searchParams.get('limit')).toBe('2');
      expect(url.searchParams.get('cursor')).toBe(index === 1 ? cursor : null);
    }
  }
});

test('a ranked cursor rejected by the native directory can restart without treating other request failures as expiry', async () => {
  const read = (code: string, status: number, cursor?: string) => {
    const client = createKernelClient('https://kernel.test', {
      fetch: async () => Response.json({ code }, { status }),
    });
    return loadRealmDiscovery(client, { sort: 'popular', ...(cursor === undefined ? {} : { cursor }) });
  };
  expect(await read('invalid_cursor', 400, 'old')).toEqual({ kind: 'restart' });
  expect(await read('stale_cursor', 409, 'old')).toEqual({ kind: 'restart' });
  expect(await read('invalid_cursor', 400)).toEqual({ kind: 'unavailable' });
  expect(await read('invalid_request', 400, 'old')).toEqual({ kind: 'unavailable' });
  expect(await read('dependency_unavailable', 503, 'old')).toEqual({ kind: 'unavailable' });
});

test('the closed discovery boundary accepts only native cards and same-Realm selected derivatives within the examined page bound', async () => {
  const invalid = [
    { items: [card], next: null },
    { realms: [card], next: null, count: 1 },
    { realms: [{ ...card, score: 1 }], next: null },
    { realms: [{ ...card, address: undefined }], next: null },
    { realms: [{ ...card, address: '' }], next: null },
    { realms: [{ ...card, address: 'x'.repeat(65) }], next: null },
    { realms: [{ ...card, realmId: 'not-a-routed-id' }], next: null },
    { realms: [{ ...card, avatar: 'https://images.test/avatar.png' }], next: null },
    { realms: [{ ...card, avatar: { ...selected, containerId: selected.id } }], next: null },
    { realms: [{ ...card, avatar: { ...selected, variants: Array(13).fill(selected.variants[0]) } }], next: null },
    { realms: [{ ...card, avatar: { ...selected, accountId: selected.id } }], next: null },
    { realms: [card, card], next: null },
  ];
  for (const body of invalid) {
    let calls = 0;
    const client = createKernelClient('https://kernel.test', {
      fetch: async () => {
        calls++;
        return Response.json(body);
      },
    });
    expect(await loadRealmDiscovery(client, { sort: 'popular', limit: 1 })).toEqual({ kind: 'unavailable' });
    expect(calls).toBe(1);
  }
  let calls = 0;
  const client = createKernelClient('https://kernel.test', {
    fetch: async () => {
      calls++;
      return Response.json({ realms: [], next: null });
    },
  });
  for (const limit of [0, 101, 1.5])
    expect(await loadRealmDiscovery(client, { sort: 'popular', limit })).toEqual({ kind: 'unavailable' });
  expect(await loadRealmDiscovery(client, { sort: 'popular', cursor: '' })).toEqual({ kind: 'unavailable' });
  expect(calls).toBe(0);
  expect(await loadRealmDiscovery(client, { sort: 'popular' })).toEqual({ kind: 'ready', realms: [], next: null });
  expect(calls).toBe(1);
  const unicodeCard = { ...card, description: '🌍'.repeat(160) };
  const unicode = await loadRealmDiscovery(
    createKernelClient('https://kernel.test', {
      fetch: async () => Response.json({ realms: [unicodeCard], next: null }),
    }),
    { sort: 'trending' },
  );
  expect(unicode).toEqual({ kind: 'ready', realms: [unicodeCard], next: null });
  const wrapped = withPlatformClosedRecognition(
    createKernelClient('https://kernel.test', {
      fetch: async () => Response.json({ code: 'platform_closed' }, { status: 403 }),
    }),
  );
  expect(await loadRealmDiscovery(wrapped, { sort: 'popular' })).toEqual({ kind: 'closed' });
  const disconnected = createKernelClient('https://kernel.test', {
    fetch: async () => {
      throw new Error('Connection lost');
    },
  });
  expect(await loadRealmDiscovery(disconnected, { sort: 'trending' })).toEqual({ kind: 'unavailable' });
});
