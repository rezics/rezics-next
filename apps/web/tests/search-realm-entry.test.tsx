import { expect, mock, spyOn, test } from 'bun:test';
import { mountDiscovery } from './support/discovery-dom';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClientProvider } from '@tanstack/react-query';
import { DiscoveryResults } from '../src/search/discovery-results';
import { parseDiscoveryPage, type DiscoveryPage, type DiscoveryState } from '../src/search/discovery';
import type { DiscoveryBoundPage } from '../src/search/discovery-personal-server';
import { RealmEntryControls } from '../src/search/realm-entry/controls';
import { createRealmEntryCommands } from '../src/search/realm-entry/commands';
import { createDiscoveryCommandRegistry } from '../src/search/discovery-personal-state';
import type { FollowWriteResult } from '../src/library/follow-records';
import { locales } from '../src/paraglide/runtime.js';
import { sessionQuery } from '../src/session/query';
import { viewerExposureQuery } from '../src/kernel/viewer-exposure';
mock.module('cloudflare:workers', () => ({ env: {} }));
const { useDiscoveryPersonalResults } = await import('../src/search/discovery-personal-host');
const id = '00000000-0000-4000-8000-000000000811',
  otherId = '00000000-0000-4000-8000-000000000812',
  reader = '00000000-0000-4000-8000-000000000813';
const returnTo = '/en/search?q=reading&kinds=realm&cursor=next';
function fixture(following = false): DiscoveryPage {
  return {
    hits: [
      {
        key: { owner: 'community', kind: 'realm', route: 0, id },
        summary: {
          kind: 'realm',
          value: {
            id,
            address: 'reading',
            title: 'Realm title',
            summary: 'Current purpose',
            presentation: {
              identity: { kind: 'realm', id, name: 'Native identity' },
              visibility: 'public',
              joinPolicy: 'open',
              avatar: { state: 'unavailable' },
            },
          },
        },
      },
    ],
    kinds: { values: [], next: null },
    next: 'continuation',
    as_of: '2026-11-04T00:00:00Z',
    realmEntries: {
      reader,
      rows: [
        {
          id,
          entry: 'allowed',
          admission: 'allowed',
          destination: { kind: 'realm', realmId: id, address: 'reading' },
          follow: { state: 'current', following, action: 'allowed' },
        },
      ],
    },
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
test('Search rejects a foreign Realm destination, action advice or avatar', () => {
  const good = fixture();
  expect(parseDiscoveryPage(good)).toBeDefined();
  const wrong = structuredClone(good);
  wrong.realmEntries!.rows[0]!.destination = { kind: 'realm', realmId: otherId, address: 'reading' };
  expect(parseDiscoveryPage(wrong)).toBeUndefined();
  const reordered = structuredClone(good);
  reordered.realmEntries!.rows[0]!.id = otherId;
  expect(parseDiscoveryPage(reordered)).toBeUndefined();
  const media = structuredClone(good),
    hit = media.hits[0]!;
  if (hit.summary.kind !== 'realm') throw new Error('Realm fixture');
  hit.summary.value.presentation!.avatar = {
    state: 'available',
    realmId: otherId,
    mediaId: id,
    format: 'webp',
    width: 96,
  };
  expect(parseDiscoveryPage(media)).toBeUndefined();
});
test('a private introduction keeps its named link and suppresses follow even when signed out', () => {
  const page = fixture();
  const hit = page.hits[0]!;
  if (hit.summary.kind !== 'realm') throw new Error('Realm fixture');
  const row = page.realmEntries!.rows[0]!;
  page.realmEntries!.reader = null;
  hit.summary.value.presentation!.visibility = 'protected';
  hit.summary.value.presentation!.joinPolicy = 'approval_required';
  row.entry = 'preview';
  row.admission = 'unavailable';
  row.follow = { state: 'unavailable' };
  expect(parseDiscoveryPage(page)).toBeUndefined();
  hit.summary.value.presentation!.avatar = { state: 'none' };
  expect(parseDiscoveryPage(page)).toBeDefined();
  const html = renderToStaticMarkup(
    <DiscoveryResults
      state={{ status: 'ready', page }}
      locale="en"
      restartHref={returnTo}
      renderPersonal={() => <RealmEntryControls id={id} row={row} locale="en" returnTo={returnTo} signedOut />}
    />,
  );
  expect(html).toContain('href="/en/realms/by-address/reading"');
  expect(html).toContain('Private');
  expect(html).toContain('Approval required');
  expect(html).not.toContain('return_to=');
  const { realmEntries: _reader, ...withoutAdvice } = page;
  expect(
    renderToStaticMarkup(
      <DiscoveryResults state={{ status: 'ready', page: withoutAdvice }} locale="en" restartHref={returnTo} />,
    ),
  ).toContain('Private · Approval required');
  row.follow = { state: 'sign-in' };
  expect(parseDiscoveryPage(page)).toBeUndefined();
});

test('Search uses the current Realm identity, named entry and follow advice', () => {
  const page = fixture(),
    row = page.realmEntries!.rows[0]!;
  for (const locale of locales) {
    const html = renderToStaticMarkup(
      <DiscoveryResults
        state={{ status: 'ready', page }}
        locale={locale}
        restartHref={returnTo}
        renderPersonal={() => <RealmEntryControls id={id} row={row} locale={locale} returnTo={returnTo} />}
      />,
    );
    expect(html).toContain('Native identity');
    expect(html).toContain('Current purpose');
    const href = `/${locale}/realms/by-address/reading`;
    expect(html).toContain(`href="${href}"`);
    expect(html).toContain(`href="${href}?view=about#realm-rules"`);
  }
  const anonymous = renderToStaticMarkup(
    <RealmEntryControls
      id={id}
      row={{ ...row, follow: { state: 'sign-in' }, admission: 'sign-in' }}
      locale="en"
      returnTo={returnTo}
      signedOut
    />,
  );
  expect(anonymous).toContain(encodeURIComponent(returnTo));
  const unavailable = renderToStaticMarkup(
    <RealmEntryControls id={id} row={{ ...row, follow: { state: 'unavailable' } }} locale="en" returnTo={returnTo} />,
  );
  expect(unavailable).not.toContain('<button');
  expect(unavailable).toContain('?view=about#realm-rules');
  const disabled = renderToStaticMarkup(
    <RealmEntryControls
      id={id}
      row={{ ...row, follow: { state: 'current', following: true, action: 'disabled' } }}
      locale="en"
      returnTo={returnTo}
    />,
  );
  expect(disabled).toContain('disabled');
  expect(disabled).toContain('Unfollow');
});
test('Realm command registry bounds work and retires delayed writes before refresh or feedback', async () => {
  const registry = createDiscoveryCommandRegistry(),
    pending = deferred<FollowWriteResult>();
  let writes = 0,
    refreshes = 0,
    suppressed = 0;
  const controller = createRealmEntryCommands({
    reader: { expectedReader: reader, expectedCredential: 'token' },
    current: () => true,
    registry,
    write: async (command) => {
      writes++;
      expect(command.targetId).toBe(id);
      return pending.promise;
    },
    suppress: () => {
      suppressed++;
    },
    refresh: async () => {
      refreshes++;
    },
  });
  const command = { targetId: id, following: true, idempotencyKey: crypto.randomUUID() };
  const writing = controller.execute(command);
  expect(await controller.execute(command)).toBeNull();
  controller.dispose();
  pending.resolve({ ok: true, following: true });
  expect(await writing).toBeNull();
  expect([writes, refreshes, suppressed]).toEqual([1, 0, 0]);
});
test('mounted Search preserves visit on failed follow, refreshes one aggregate on success and retires reader work', async () => {
  const { window, host, root, client, close } = await mountDiscovery(returnTo, 200);
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: reader, csrfToken: 'credential' });
  client.setQueryData(viewerExposureQuery({ subject: reader, id: 1 }).queryKey, {
    subject: reader,
    admitted: ['personal_library'],
  });
  const anonymous = fixture();
  anonymous.realmEntries!.reader = null;
  anonymous.realmEntries!.rows[0]!.admission = 'sign-in';
  anonymous.realmEntries!.rows[0]!.follow = { state: 'sign-in' };
  const source: DiscoveryState = { status: 'ready', page: anonymous };
  const capabilities = { release: '', exposure: JSON.stringify(['personal_library']), entries: {}, vote: false };
  let reads = 0,
    following = false,
    pending = deferred<FollowWriteResult>();
  const late: ReturnType<typeof deferred<DiscoveryBoundPage>>[] = [];
  let delayRead = false;
  const realmServer = await import('../src/search/realm-entry/server');
  const sender = spyOn(realmServer, 'writeSearchRealmFollow').mockImplementation(
    Object.assign(() => pending.promise, realmServer.writeSearchRealmFollow),
  );
  function Live({ locale = 'en' }: { locale?: string }) {
    const personal = useDiscoveryPersonalResults({
      enabled: true,
      source,
      request: { representation: 'discovery-v1', text: 'reading', limit: 100, languages: [locale] },
      locale,
      returnTo,
      read: async () => {
        reads++;
        if (delayRead) {
          const request = deferred<DiscoveryBoundPage>();
          late.push(request);
          return request.promise;
        }
        return { state: { status: 'ready', page: fixture(following) }, capabilities };
      },
    });
    return (
      <section ref={personal.regionRef} tabIndex={-1}>
        <DiscoveryResults
          state={personal.state ?? source}
          locale={locale}
          restartHref={returnTo}
          renderPersonal={personal.renderPersonal}
        />
      </section>
    );
  }
  const follow = () => host.querySelector<HTMLButtonElement>(`[data-search-realm-actions="${id}"] button`)!;
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Live />
        </QueryClientProvider>,
      ),
    );
    expect(reads).toBe(1);
    expect(follow().disabled).toBe(false);
    expect(host.querySelector('a[href="/en/realms/by-address/reading"]')).not.toBeNull();
    follow().focus();
    await act(async () => follow().click());
    expect(follow().getAttribute('aria-busy')).toBe('true');
    await act(async () => pending.resolve({ ok: false, reason: 'forbidden' }));
    expect(host.querySelector('[role=alert]')).not.toBeNull();
    expect(reads).toBe(1);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(returnTo);
    expect(window.scrollY).toBe(200);
    pending = deferred();
    following = true;
    await act(async () => follow().click());
    await act(async () => pending.resolve({ ok: true, following: true }));
    expect(reads).toBe(2);
    expect(follow().textContent).toContain('Unfollow');
    expect(sender.mock.calls.map(([options]) => options)).toMatchObject([
      {
        data: { targetId: id, following: true, expectedReader: reader, expectedCredential: 'credential' },
        headers: { 'X-CSRF-Token': 'credential' },
      },
      { data: { targetId: id, following: true }, headers: { 'X-CSRF-Token': 'credential' } },
    ]);
    pending = deferred();
    delayRead = true;
    await act(async () => follow().click());
    await act(async () => pending.resolve({ ok: true, following: false }));
    expect(reads).toBe(3);
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Live locale="de" />
        </QueryClientProvider>,
      ),
    );
    expect(reads).toBe(4);
    const retired = fixture(false);
    const oldHit = retired.hits[0]!;
    if (oldHit.summary.kind !== 'realm') throw new Error('Realm fixture');
    oldHit.summary.value.presentation!.identity.name = 'Retired response';
    await act(async () => late[0]!.resolve({ state: { status: 'ready', page: retired }, capabilities }));
    expect(host.textContent).not.toContain('Retired response');
    await act(async () => late[1]!.resolve({ state: { status: 'ready', page: fixture(true) }, capabilities }));
    expect(follow().disabled).toBe(false);
    pending = deferred();
    await act(async () => follow().click());
    await act(async () =>
      client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null }),
    );
    await act(async () => pending.resolve({ ok: true, following: false }));
    expect(reads).toBe(4);
    expect(host.textContent).not.toContain('Retired response');
    expect(host.querySelector(`a[href*="return_to=${encodeURIComponent(returnTo)}"]`)).not.toBeNull();
    expect(window.scrollY).toBe(200);
  } finally {
    sender.mockRestore();
    await close();
  }
});
