import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import {
  ManagedAccountsInventory,
  loadManagedAccounts,
  managedAccountHref,
  managedAccountsException,
  managedAccountsFailure,
  type ManagedAccountsCursors,
  type ManagedAccountsPage,
  type ManagedAccountsResult,
} from '../src/settings/managed-accounts-read';
import { managedAccountTarget, selectAdmittedManagedAccountTarget } from '../src/settings/managed-account-detail-read';

import { MediaProblem } from '../src/media/kernel';
import { preferenceRetryDeadline } from '../src/settings/preference-failure-retry';
import { settingsMediaFailure } from '../src/settings/adapters/content';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';

const settingsAmbient = createBrowserSettingsAmbient();

const viewer = '019a0000-0000-7000-8000-000000000001';
const organization = '019a0000-0000-7000-8000-000000000002';
const operated = '019a0000-0000-7000-8000-000000000003';
function page(): ManagedAccountsPage {
  return {
    account: { id: viewer, kind: 'actor', handle: 'avery', displayName: 'Avery' },
    viewer: { state: 'current', account: { id: viewer, kind: 'actor', handle: 'avery', displayName: 'Avery' } },
    organizations: {
      state: 'ready',
      items: [
        {
          account: { id: organization, kind: 'organization', handle: null, displayName: 'Reading group' },
          role: 'member',
          navigation: { state: 'admitted' },
        },
      ],
      next: 'signed organization +/=',
    },
    responsibilities: {
      items: [
        {
          reservationId: organization,
          accountId: operated,
          account: null,
          state: 'reconciling',
          navigation: { state: 'concealed' },
        },
      ],
      next: 'signed operator +/=',
    },
  };
}
const ready = (value: ManagedAccountsPage): ManagedAccountsResult => ({ ok: true, page: value });
const unavailable: ManagedAccountsResult = {
  ok: false,
  kind: 'unavailable',
  status: 503,
  code: 'dependency_unavailable',
};

test('A signed-in human can reach their own identity, independent organization membership and operator responsibility pages in settings without treating preparing or reconciling as current authority', async () => {
  const calls: object[] = [];
  const initial = page();
  initial.organizations = { state: 'preparing', items: [], next: null };
  const inventory = new ManagedAccountsInventory(
    viewer,
    async (cursors) => {
      calls.push(cursors);
      if (cursors.operatorsCursor) return ready({ ...page(), responsibilities: { items: [], next: null } });
      return ready(initial);
    },
    settingsAmbient,
  );
  await inventory.load();
  expect(inventory.snapshot().account?.id).toBe(viewer);
  expect(inventory.snapshot().organizations.state).toBe('preparing');
  expect(inventory.snapshot().responsibilities.items[0]?.state).toBe('reconciling');
  expect(inventory.snapshot().responsibilities.items[0]?.account).toBeNull();
  await inventory.more('responsibilities');
  expect(calls).toEqual([{}, { operatorsCursor: 'signed operator +/=' }]);
  expect(inventory.snapshot().organizations.state).toBe('preparing');
  expect(inventory.snapshot().responsibilities.next).toBeNull();
  const href = new URL(
    managedAccountHref('/ja/settings?panel=compact&managedAccount=old#profile', operated),
    'https://rezics.test',
  );
  expect(href.pathname).toBe('/ja/settings');
  expect(href.searchParams.get('panel')).toBe('compact');
  expect(href.searchParams.get('managedAccount')).toBe(operated);
  expect(href.hash).toBe('#account');
});

test('a managed-account URL opens detail only for the exact native admitted target', () => {
  const requested = managedAccountTarget(`/en/settings?managedAccount=${organization}#account`);
  expect(requested).toBe(organization);
  expect(selectAdmittedManagedAccountTarget(requested, undefined)).toBeUndefined();
  expect(selectAdmittedManagedAccountTarget(requested, operated)).toBeUndefined();
  expect(selectAdmittedManagedAccountTarget(requested, organization)).toBe(organization);
  expect(selectAdmittedManagedAccountTarget(null, organization)).toBeUndefined();
});

test('each feed retains its opaque cursor and usable page across transient failure, then replaces that page', async () => {
  const calls: object[] = [];
  let fail = true;
  const inventory = new ManagedAccountsInventory(
    viewer,
    async (cursors) => {
      calls.push(cursors);
      if (!cursors.organizationsCursor && !cursors.operatorsCursor) return ready(page());
      if (cursors.organizationsCursor && fail) {
        fail = false;
        return unavailable;
      }
      if (cursors.organizationsCursor)
        return ready({ ...page(), organizations: { state: 'ready', items: [], next: 'next signed organization' } });
      return ready({ ...page(), responsibilities: { ...page().responsibilities, next: null } });
    },
    settingsAmbient,
  );
  await inventory.load();
  await inventory.more('organizations');
  expect(inventory.snapshot().organizations.items).toHaveLength(1);
  expect(inventory.snapshot().organizations.failure).toEqual(unavailable);
  await inventory.more('responsibilities');
  expect(inventory.snapshot().responsibilities.items).toHaveLength(1);
  expect(inventory.snapshot().organizations.next).toBe('signed organization +/=');
  await inventory.more('organizations');
  expect(inventory.snapshot().organizations.next).toBe('next signed organization');
  expect(inventory.snapshot().organizations.items).toHaveLength(0);
  expect(calls).toEqual([
    {},
    { organizationsCursor: 'signed organization +/=' },
    { operatorsCursor: 'signed operator +/=' },
    { organizationsCursor: 'signed organization +/=' },
  ]);
});

test('many next pages keep one native window per feed and the first duplicate within that window', async () => {
  for (const feed of ['organizations', 'responsibilities'] as const) {
    let sequence = 0;
    const inventory = new ManagedAccountsInventory(
      viewer,
      async () => {
        const value = page();
        const key = `${++sequence}`.padStart(12, '0');
        const id = `019a0000-0000-7000-8000-${key}`;
        value.organizations.items = Array.from({ length: 20 }, (_, index) => ({
          ...page().organizations.items[0]!,
          account: { ...page().organizations.items[0]!.account, id, displayName: index === 0 ? 'First' : 'Duplicate' },
        }));
        value.responsibilities.items = Array.from({ length: 20 }, (_, index) => ({
          ...page().responsibilities.items[0]!,
          reservationId: id,
          state: index === 0 ? 'reconciling' : 'current',
        }));
        return ready(value);
      },
      settingsAmbient,
    );
    await inventory.load();
    const sibling = feed === 'organizations' ? 'responsibilities' : 'organizations';
    const retained = inventory.snapshot()[sibling];
    for (let pageNumber = 0; pageNumber < 12; pageNumber++) {
      const before = inventory.snapshot()[feed].items;
      await inventory.more(feed);
      const after = inventory.snapshot();
      expect(after[feed].items).toHaveLength(1);
      expect(after[feed].items).not.toEqual(before);
      expect(after.organizations.items[0]!.account.displayName).toBe('First');
      expect(after.responsibilities.items[0]!.state).toBe('reconciling');
      expect(after[sibling]).toBe(retained);
    }
    expect(sequence).toBe(13);
    expect(inventory.snapshot()[feed].position).toEqual({ page: 13, from: 5 });
    await inventory.previous(feed, 4);
    expect(sequence).toBe(13); // Forgotten positions cannot dispatch a read.
    await inventory.previous(feed, 7);
    expect(inventory.snapshot()[feed].position).toEqual({ page: 7, from: 5 });
    await inventory.previous(feed);
    await inventory.previous(feed);
    expect(sequence).toBe(16);
    await inventory.previous(feed);
    expect(sequence).toBe(16);
    await inventory.firstPage(feed);
    expect(inventory.snapshot()[feed].position).toEqual({ page: 1, from: 1 });
    await inventory.previous(feed);
    expect(sequence).toBe(17);
  }
});

test('denial clears all private pages and invalidates in-flight siblings; disposal and wrong-viewer completions never revive them', async () => {
  let finish: (result: ManagedAccountsResult) => void = () => {};
  const inventory = new ManagedAccountsInventory(
    viewer,
    async (cursors) => {
      if (cursors.operatorsCursor)
        return new Promise((resolve) => {
          finish = resolve;
        });
      if (cursors.organizationsCursor) return { ok: false, kind: 'denied', status: 403, code: 'forbidden' };
      return ready(page());
    },
    settingsAmbient,
  );
  await inventory.load();
  const pending = inventory.more('responsibilities');
  await inventory.more('organizations');
  finish(ready(page()));
  await pending;
  expect(inventory.snapshot().account).toBeNull();
  expect(inventory.snapshot().responsibilities.items).toEqual([]);
  expect(inventory.snapshot().failure?.code).toBe('forbidden');
  const stale = new ManagedAccountsInventory(
    viewer,
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    settingsAmbient,
  );
  const loading = stale.load();
  stale.dispose();
  finish(ready(page()));
  await loading;
  expect(stale.snapshot().account).toBeNull();
  const changed = new ManagedAccountsInventory(
    viewer,
    async () => ready({ ...page(), account: { ...page().account, id: operated } }),
    settingsAmbient,
  );
  await changed.load();
  expect(changed.snapshot().account).toBeNull();
});

test('native reads validate each viewer response and follow only a filtered directory continuation', async () => {
  const requests: Request[] = [];
  let body: unknown = page();
  let status = 200;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      expect(init?.cache).toBe('no-store');
      const address = new URL(requests.at(-1)!.url).searchParams;
      return Response.json(address.get('organizationsCursor') === 'filtered continuation' ? page() : body, { status });
    }) as typeof fetch,
  });
  const cursors = { organizationsCursor: 'org +/=', operatorsCursor: 'op +/=' };
  expect((await loadManagedAccounts(client, 'Bearer viewer', viewer, cursors)).ok).toBe(true);
  expect(requests).toHaveLength(1);
  expect(requests[0]!.headers.get('authorization')).toBe('Bearer viewer');
  expect(requests[0]!.headers.get('cache-control')).toBe('no-store');
  expect(new URL(requests[0]!.url).pathname).toBe('/v1/me/managedAccounts');
  expect(Object.fromEntries(new URL(requests[0]!.url).searchParams)).toEqual(cursors);
  body = { ...page(), organizations: { state: 'ready', items: [], next: 'filtered continuation' } };
  const filtered = await loadManagedAccounts(client, 'Bearer viewer', viewer, {});
  expect(filtered.ok && filtered.page.organizations.items).toHaveLength(1);
  expect(requests).toHaveLength(3);
  expect(Object.fromEntries(new URL(requests.at(-1)!.url).searchParams)).toEqual({
    organizationsCursor: 'filtered continuation',
  });
  body = {
    ...page(),
    responsibilities: { items: [{ ...page().responsibilities.items[0], state: 'complete' }], next: null },
  };
  expect((await loadManagedAccounts(client, 'Bearer viewer', viewer, {})).ok).toBe(false);
  body = { ...page(), organizations: { ...page().organizations, next: 'x'.repeat(4097) } };
  expect((await loadManagedAccounts(client, 'Bearer viewer', viewer, {})).ok).toBe(false);
  body = { ...page(), responsibilities: { ...page().responsibilities, next: 'x'.repeat(4097) } };
  expect((await loadManagedAccounts(client, 'Bearer viewer', viewer, {})).ok).toBe(false);
  status = 403;
  body = {
    status: 403,
    code: 'account_suspended',
    title: 'Forbidden',
    type: 'https://rezics.com/problems/account_suspended',
  };
  expect(await loadManagedAccounts(client, 'Bearer viewer', viewer, {})).toEqual({
    ok: false,
    kind: 'denied',
    status: 403,
    code: 'account_suspended',
  });
});

test('Respect native retry delays in managed account inventory with current native response and viewer isolation contracts', async () => {
  const requests: Request[] = [];
  for (const [status, retryAfter, retryable] of [
    [429, '12', true],
    [503, 'Sat, 31 Oct 2026 12:00:00 GMT', false],
  ] as const) {
    const body = { status, code: 'overloaded', retryable, request_id: `native-${status}` };
    const client = createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        requests.push(new Request(input, init));
        expect(init?.cache).toBe('no-store');
        return Response.json(body, { status, headers: { 'Retry-After': retryAfter } });
      }) as typeof fetch,
    });
    const failure = {
      ok: false,
      kind: 'unavailable',
      status,
      code: body.code,
      retryAfter,
      retryable,
      requestId: body.request_id,
    };
    expect(await loadManagedAccounts(client, 'Bearer viewer', viewer, {})).toEqual(failure);
    expect(
      managedAccountsException(
        new MediaProblem({ ...body, title: 'Unavailable', type: 'about:blank' }, { 'Retry-After': retryAfter }),
        settingsMediaFailure,
      ),
    ).toEqual(failure);
  }
  expect(requests).toHaveLength(2);
  for (const request of requests) {
    expect(request.method).toBe('GET');
    expect(request.headers.get('authorization')).toBe('Bearer viewer');
    expect(request.headers.get('cache-control')).toBe('no-store');
    expect(new URL(request.url).pathname).toBe('/v1/me/managedAccounts');
    expect(new URL(request.url).search).toBe('');
  }
  expect(managedAccountsFailure(403, { code: 'forbidden', retryable: false })).toEqual({
    ok: false,
    kind: 'denied',
    status: 403,
    code: 'forbidden',
    retryable: false,
  });
  expect(managedAccountsFailure(503, { retryable: 'true', request_id: 42 })).toEqual({
    ok: false,
    kind: 'unavailable',
    status: 503,
    code: null,
  });
});

test('inventory retry metadata uses the shared seconds and HTTP-date deadlines without inventing a delay', () => {
  const now = Date.parse('Sat, 31 Oct 2026 12:00:00 GMT');
  for (const [header, deadline] of [
    ['12', now + 12_000],
    ['Sat, 31 Oct 2026 12:00:20 GMT', now + 20_000],
    [undefined, 0],
    ['', 0],
    ['0', 0],
    ['-1', 0],
    ['1.5', 0],
    ['later', 0],
    ['Sat, 31 Oct 2026 11:59:59 GMT', 0],
  ] as const) {
    const failure = managedAccountsFailure(
      503,
      undefined,
      header === undefined ? undefined : { 'Retry-After': header },
    );
    expect(preferenceRetryDeadline(failure.retryAfter, now)).toBe(deadline);
  }
});

test('delayed feed failures share the longest endpoint wait while exact recovery advances only its feed', async () => {
  let now = Date.parse('Sat, 31 Oct 2026 12:00:00 GMT');
  const calls: ManagedAccountsCursors[] = [];
  const failed = new Set<string>();
  const organizationFailure = managedAccountsFailure(
    429,
    { code: 'rate_limited', retryable: true },
    { 'Retry-After': '2' },
  );
  const responsibilityFailure = managedAccountsFailure(
    503,
    { code: 'overloaded', request_id: 'operator-page' },
    { 'Retry-After': 'Sat, 31 Oct 2026 12:00:20 GMT' },
  );
  const inventory = new ManagedAccountsInventory(
    viewer,
    async (cursors) => {
      calls.push(cursors);
      const feed = cursors.organizationsCursor ? 'organizations' : cursors.operatorsCursor ? 'responsibilities' : null;
      if (!feed) return ready(page());
      if (!failed.has(feed)) {
        failed.add(feed);
        return feed === 'organizations' ? organizationFailure : responsibilityFailure;
      }
      return ready({ ...page(), [feed]: { ...page()[feed], items: [], next: null } });
    },
    createBrowserSettingsAmbient({ now: () => now }),
  );
  await inventory.load();
  await Promise.all([inventory.more('organizations'), inventory.more('responsibilities')]);
  const bothFailed = inventory.snapshot();
  expect(bothFailed.organizations.failure).toBe(organizationFailure);
  expect(bothFailed.responsibilities.failure).toBe(responsibilityFailure);
  expect(bothFailed.organizations.items).toEqual(page().organizations.items);
  expect(bothFailed.responsibilities.items).toEqual(page().responsibilities.items);
  await inventory.more('organizations');
  await inventory.more('responsibilities');
  expect(calls).toHaveLength(3);
  now += 2_000;
  await inventory.more('organizations');
  expect(calls).toHaveLength(3);
  expect(inventory.snapshot().organizations).toBe(bothFailed.organizations);
  expect(inventory.snapshot().responsibilities).toBe(bothFailed.responsibilities);
  now += 18_000;
  await inventory.more('organizations');
  expect(inventory.snapshot().organizations.next).toBeNull();
  await inventory.more('responsibilities');
  expect(inventory.snapshot().organizations.next).toBeNull();
  expect(inventory.snapshot().responsibilities.next).toBeNull();
  expect(inventory.snapshot().responsibilities.items).toEqual([]);
  expect(calls).toEqual([
    {},
    { organizationsCursor: 'signed organization +/=' },
    { operatorsCursor: 'signed operator +/=' },
    { organizationsCursor: 'signed organization +/=' },
    { operatorsCursor: 'signed operator +/=' },
  ]);
});

test('directory response waits fence refresh and sibling controls, survive admitted responses and retire with the reader', async () => {
  for (const siblingFails of [false, true]) {
    let now = 1_000;
    let current = true;
    let finish: (result: ManagedAccountsResult) => void = () => {};
    const calls: ManagedAccountsCursors[] = [];
    const failure = managedAccountsFailure(400, { code: 'invalid_cursor' }, { 'Retry-After': '20' });
    const inventory = new ManagedAccountsInventory(
      viewer,
      async (cursors) => {
        calls.push(cursors);
        if (calls.length === 1 || calls.length === 4) return ready(page());
        if (cursors.organizationsCursor) return failure;
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
      createBrowserSettingsAmbient({ now: () => now }),
      () => current,
    );
    const refresh = () => inventory.load();
    const next = () => inventory.more('organizations');
    await inventory.load();
    const sibling = inventory.more('responsibilities');
    await next();
    const failed = inventory.snapshot();
    expect(failed.retryAt).toBe(21_000);
    expect(failed.organizations.failedRequest).toEqual({ organizationsCursor: page().organizations.next! });
    await inventory.load();
    await refresh();
    await inventory.more('responsibilities');
    await inventory.firstPage('organizations');
    expect(calls).toHaveLength(3);
    expect(inventory.snapshot()).toBe(failed);
    now += 5_000;
    finish(siblingFails ? managedAccountsFailure(503, undefined, { 'Retry-After': '2' }) : ready(page()));
    await sibling;
    expect(inventory.snapshot().retryAt).toBe(21_000);
    expect(inventory.snapshot().organizations).toBe(failed.organizations);
    expect(inventory.snapshot().responsibilities.items).toEqual(page().responsibilities.items);
    now = 20_999;
    await refresh();
    await next();
    expect(calls).toHaveLength(3);
    now++;
    await Promise.resolve();
    expect(calls).toHaveLength(3);
    await Promise.all([next(), next()]);
    expect(calls).toHaveLength(4);
    expect(calls[3]).toEqual(failed.organizations.failedRequest!);
    expect(inventory.snapshot().organizations.failure).toBeNull();
    const retiring = inventory.more('responsibilities');
    current = false;
    expect(inventory.snapshot().account).toBeNull();
    current = true;
    await refresh();
    await next();
    finish(managedAccountsFailure(503, undefined, { 'Retry-After': '99' }));
    await retiring;
    expect(calls).toHaveLength(5);
    expect(inventory.snapshot().retryAt).toBeUndefined();
    expect(inventory.snapshot().organizations.failedRequest).toBeUndefined();
    expect(inventory.snapshot().account).toBeNull();
    const replacement = new ManagedAccountsInventory(
      viewer,
      async () => ready(page()),
      createBrowserSettingsAmbient({ now: () => now }),
    );
    await replacement.load();
    expect(replacement.snapshot().account?.id).toBe(viewer);
    expect(replacement.snapshot().retryAt).toBe(0);
  }
});

test('busy initial and selected-feed actions coalesce and disposal permanently retires the lifecycle', async () => {
  const calls: ManagedAccountsCursors[] = [];
  let finish: (result: ManagedAccountsResult) => void = () => {};
  const inventory = new ManagedAccountsInventory(
    viewer,
    (cursors) => {
      calls.push(cursors);
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
    settingsAmbient,
  );
  const loading = inventory.load();
  await inventory.load();
  expect(calls).toEqual([{}]);
  finish(ready(page()));
  await loading;
  const paging = inventory.more('organizations');
  await inventory.more('organizations');
  expect(calls).toHaveLength(2);
  finish(unavailable);
  await paging;
  expect(inventory.snapshot().organizations.next).toBe('signed organization +/=');
  const abandoned = inventory.load();
  const finishAbandoned = finish;
  inventory.dispose();
  const fresh = inventory.load();
  finish(ready(page()));
  await fresh;
  finishAbandoned({ ok: false, kind: 'denied', status: 403, code: 'forbidden' });
  await abandoned;
  expect(inventory.snapshot().account).toBeNull();
  expect(calls).toHaveLength(3);
});

test('Recover a managed inventory feed from a rejected cursor preserving exact original semantic input, native authority and bounded requests', async () => {
  for (const feed of ['organizations', 'responsibilities'] as const) {
    for (const status of [400, 409]) {
      const requests: Request[] = [];
      const initial = page();
      initial.organizations.items.push({
        ...initial.organizations.items[0]!,
        account: { ...initial.organizations.items[0]!.account, id: operated },
      });
      initial.responsibilities.items.push({ ...initial.responsibilities.items[0]!, reservationId: viewer });
      initial[feed].next = ' opaque +/= &?% cursor ';
      const replacement = page();
      replacement.organizations = { state: 'ready', items: [], next: null };
      replacement.responsibilities = { items: [], next: null };
      if (feed === 'organizations')
        replacement.organizations.items = [{ ...page().organizations.items[0]!, role: 'owner' }];
      else replacement.responsibilities.items = [{ ...page().responsibilities.items[0]!, state: 'current' }];
      const client = createKernelClient('https://kernel.test', {
        fetch: (async (input, init) => {
          requests.push(new Request(input, init));
          expect(init?.cache).toBe('no-store');
          return requests.length === 1
            ? Response.json(initial)
            : requests.length < 4
              ? Response.json({ code: status === 400 ? 'invalid_cursor' : 'stale_cursor' }, { status })
              : Response.json(replacement);
        }) as typeof fetch,
      });
      const inventory = new ManagedAccountsInventory(
        viewer,
        (cursors) => loadManagedAccounts(client, 'Bearer viewer', viewer, cursors),
        settingsAmbient,
      );
      await inventory.firstPage(feed);
      await inventory.load();
      await inventory.firstPage(feed);
      expect(requests).toHaveLength(1);
      const before = inventory.snapshot();
      await inventory.more(feed);
      expect(inventory.snapshot()[feed].failure?.status).toBe(status);
      expect(inventory.snapshot()[feed].items).toBe(before[feed].items);
      expect(requests).toHaveLength(2);
      await inventory.more(feed);
      expect(requests).toHaveLength(3);
      await inventory.firstPage(feed);
      const after = inventory.snapshot();
      expect(after[feed].items).toEqual(replacement[feed].items);
      expect(after[feed].next).toBeNull();
      expect(after[feed].failure).toBeNull();
      expect(after[feed].restartable).toBe(false);
      const sibling = feed === 'organizations' ? 'responsibilities' : 'organizations';
      expect(after[sibling]).toBe(before[sibling]);
      expect(after.account).toEqual(before.account); // the latest admitted read supplies an equal identity
      await inventory.firstPage(feed);
      await inventory.more(feed);
      expect(requests).toHaveLength(4);
      const cursorKey = feed === 'organizations' ? 'organizationsCursor' : 'operatorsCursor';
      expect(requests.map((request) => Object.fromEntries(new URL(request.url).searchParams))).toEqual([
        {},
        { [cursorKey]: initial[feed].next },
        { [cursorKey]: initial[feed].next },
        {},
      ]);
      for (const request of requests) {
        expect(request.method).toBe('GET');
        expect(new URL(request.url).pathname).toBe('/v1/me/managedAccounts');
        expect(request.headers.get('authorization')).toBe('Bearer viewer');
        expect(request.headers.get('cache-control')).toBe('no-store');
      }
    }
  }
});

test('first-page replacement coalesces busy actions and preserves an in-flight sibling in either completion order', async () => {
  for (const feed of ['organizations', 'responsibilities'] as const) {
    for (const restartFirst of [true, false]) {
      const sibling = feed === 'organizations' ? 'responsibilities' : 'organizations';
      const calls: ManagedAccountsCursors[] = [];
      const pending: ((result: ManagedAccountsResult) => void)[] = [];
      const inventory = new ManagedAccountsInventory(
        viewer,
        async (cursors) => {
          calls.push(cursors);
          if (calls.length === 1) return ready(page());
          if (calls.length === 2) return managedAccountsFailure(400, { code: 'invalid_cursor' });
          return new Promise((resolve) => pending.push(resolve));
        },
        settingsAmbient,
      );
      await inventory.load();
      await inventory.more(feed);
      const siblingRead = inventory.more(sibling);
      const before = inventory.snapshot();
      const restart = inventory.firstPage(feed);
      await inventory.firstPage(feed);
      await inventory.more(feed);
      expect(inventory.snapshot()[feed].busy).toBe(true);
      expect(inventory.snapshot()[feed].failure).toBe(before[feed].failure);
      expect(inventory.snapshot()[feed].items).toBe(before[feed].items);
      expect(inventory.snapshot()[sibling]).toBe(before[sibling]);
      const fresh = page();
      fresh[feed].items = [];
      fresh[feed].next = 'fresh first-page continuation';
      const siblingPage = page();
      siblingPage[sibling].next = 'sibling continuation';
      if (restartFirst) {
        pending[1]!(ready(fresh));
        await restart;
        expect(inventory.snapshot()[sibling]).toBe(before[sibling]);
        expect(inventory.snapshot()[sibling].busy).toBe(true);
        pending[0]!(ready(siblingPage));
      } else {
        pending[0]!(ready(siblingPage));
        await siblingRead;
        const completed = inventory.snapshot()[sibling];
        pending[1]!(ready(fresh));
        await restart;
        expect(inventory.snapshot()[sibling]).toBe(completed);
      }
      await siblingRead;
      expect(inventory.snapshot()[feed].items).toEqual([]);
      expect(inventory.snapshot()[feed].next).toBe('fresh first-page continuation');
      expect(inventory.snapshot()[sibling].items).toEqual(page()[sibling].items);
      expect(inventory.snapshot()[sibling].next).toBe('sibling continuation');
      expect(calls).toEqual([
        {},
        feed === 'organizations'
          ? { organizationsCursor: page()[feed].next! }
          : { operatorsCursor: page()[feed].next! },
        sibling === 'organizations'
          ? { organizationsCursor: page()[sibling].next! }
          : { operatorsCursor: page()[sibling].next! },
        {},
      ]);
    }
  }
});

test('a failed first-page read retains stale pages and explicit recovery until a genuine ready or preparing first page arrives', async () => {
  for (const feed of ['organizations', 'responsibilities'] as const) {
    const calls: ManagedAccountsCursors[] = [];
    const failure = managedAccountsFailure(503, { code: 'overloaded' });
    const fresh = page();
    fresh.organizations = { state: 'preparing', items: [], next: null };
    fresh.responsibilities = { items: [], next: null };
    const inventory = new ManagedAccountsInventory(
      viewer,
      async (cursors) => {
        calls.push(cursors);
        if (calls.length === 1) return ready(page());
        if (calls.length === 3) return failure;
        if (calls.length === 5) return ready(fresh);
        return managedAccountsFailure(409, { code: 'stale_cursor' });
      },
      settingsAmbient,
    );
    await inventory.load();
    const original = inventory.snapshot();
    await inventory.more(feed);
    await inventory.firstPage(feed);
    expect(inventory.snapshot()[feed].failure).toBe(failure);
    expect(inventory.snapshot()[feed].items).toBe(original[feed].items);
    expect(inventory.snapshot()[feed].next).toBe(original[feed].next);
    expect(inventory.snapshot()[feed].restartable).toBe(true);
    expect(inventory.snapshot()[feed].busy).toBe(false);
    await inventory.more(feed);
    expect(calls[3]).toEqual({});
    await inventory.firstPage(feed);
    expect(calls[2]).toEqual({});
    expect(calls[4]).toEqual({});
    expect(inventory.snapshot()[feed].items).toEqual([]);
    expect(inventory.snapshot()[feed].failure).toBeNull();
    expect(inventory.snapshot()[feed].restartable).toBe(false);
    expect(inventory.snapshot().organizations.state).toBe(feed === 'organizations' ? 'preparing' : 'ready');
    await inventory.firstPage(feed);
    expect(calls).toHaveLength(5);
  }
});

test('denied or wrong-viewer first-page results clear both feeds and invalidate siblings, while stale resets cannot revive data', async () => {
  for (const outcome of ['denied', 'wrong-viewer', 'wrong-kind', 'disposed', 'reloaded'] as const) {
    const pending: ((result: ManagedAccountsResult) => void)[] = [];
    let calls = 0;
    const inventory = new ManagedAccountsInventory(
      viewer,
      async () => {
        calls++;
        if (calls === 1 || calls === 5) return ready(page());
        if (calls === 2) return managedAccountsFailure(400, { code: 'invalid_cursor' });
        return new Promise((resolve) => pending.push(resolve));
      },
      settingsAmbient,
    );
    await inventory.load();
    await inventory.more('organizations');
    const sibling = inventory.more('responsibilities');
    const restart = inventory.firstPage('organizations');
    if (outcome === 'disposed') inventory.dispose();
    if (outcome === 'reloaded') await inventory.load();
    const beforeCompletion = inventory.snapshot();
    const wrongViewer = page();
    wrongViewer.account = { ...wrongViewer.account, id: operated };
    const wrongKind = page();
    wrongKind.account = { ...wrongKind.account, kind: 'organization' };
    pending[1]!(
      outcome === 'denied'
        ? managedAccountsFailure(403, { code: 'forbidden' })
        : ready(outcome === 'wrong-viewer' ? wrongViewer : outcome === 'wrong-kind' ? wrongKind : page()),
    );
    await restart;
    pending[0]!(ready(page()));
    await sibling;
    if (outcome === 'disposed' || outcome === 'reloaded') {
      expect(inventory.snapshot()).toBe(beforeCompletion);
    } else {
      expect(inventory.snapshot().account).toBeNull();
      expect(inventory.snapshot().organizations.items).toEqual([]);
      expect(inventory.snapshot().responsibilities.items).toEqual([]);
      expect(inventory.snapshot().failure?.kind).toBe('denied');
    }
    expect(calls).toBe(outcome === 'reloaded' ? 5 : 4);
  }
});

test('initial, preparing and exhausted feeds do not offer cursor recovery or issue first-page requests', async () => {
  for (const state of ['initial-failure', 'preparing', 'no-more'] as const) {
    const calls: ManagedAccountsCursors[] = [];
    const initial = page();
    initial.organizations = { state: state === 'preparing' ? 'preparing' : 'ready', items: [], next: null };
    initial.responsibilities.next = null;
    const inventory = new ManagedAccountsInventory(
      viewer,
      async (cursors) => {
        calls.push(cursors);
        return state === 'initial-failure' || calls.length > 1
          ? managedAccountsFailure(400, { code: 'invalid_cursor' })
          : ready(initial);
      },
      settingsAmbient,
    );
    await inventory.load();
    await inventory.more('organizations');
    await inventory.firstPage('organizations');
    await inventory.firstPage('responsibilities');
    expect(inventory.snapshot().organizations.restartable).toBe(false);
    expect(inventory.snapshot().responsibilities.restartable).toBe(false);
    expect(calls).toEqual(state === 'preparing' ? [{}, {}] : [{}]);
  }
});

test('two three-page feeds reread admitted predecessors and terminal First; failed movements retry exact native targets', async () => {
  const requests: Request[] = [];
  const replies: ((response: Response) => void)[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      return new Promise<Response>((resolve) => replies.push(resolve));
    }) as typeof fetch,
  });
  const inventory = new ManagedAccountsInventory(
    viewer,
    (cursors) => loadManagedAccounts(client, 'Bearer viewer', viewer, cursors),
    settingsAmbient,
  );
  const answer = async (number: number, index = 0, failed = false) => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const value = page();
    value.organizations = {
      state: 'ready',
      items: number === 1 ? page().organizations.items : [],
      next: number === 3 ? null : `org-${number + 1}`,
    };
    value.responsibilities = {
      items: number === 1 ? page().responsibilities.items : [],
      next: number === 3 ? null : `op-${number + 1}`,
    };
    replies.splice(index, 1)[0]!(
      failed ? Response.json({ code: 'overloaded' }, { status: 503 }) : Response.json(value),
    );
  };
  const initial = inventory.load();
  await answer(1);
  await initial;
  await inventory.previous('organizations'); // Direct visits invent no predecessor.
  expect(requests).toHaveLength(1);
  for (const number of [2, 3]) {
    const org = inventory.more('organizations');
    const resp = inventory.more('responsibilities');
    await inventory.more('organizations'); // Rapid repeat is coalesced.
    await answer(number, 1);
    await resp;
    const retained = inventory.snapshot().responsibilities;
    await answer(number);
    await org;
    expect(inventory.snapshot().responsibilities).toBe(retained);
  }
  expect(inventory.snapshot().organizations.next).toBeNull();
  expect(inventory.snapshot().responsibilities.next).toBeNull();
  for (const feed of ['organizations', 'responsibilities'] as const) {
    const sibling = feed === 'organizations' ? 'responsibilities' : 'organizations';
    const retained = inventory.snapshot()[sibling];
    const terminal = inventory.snapshot()[feed];
    const back = inventory.previous(feed);
    await answer(2, 0, true);
    await back;
    expect(inventory.snapshot()[feed].items).toBe(terminal.items);
    const retry = inventory.more(feed);
    await answer(2);
    await retry;
    const next = inventory.more(feed);
    await answer(3);
    await next;
    const first = inventory.firstPage(feed);
    await answer(1, 0, true);
    await first;
    expect(inventory.snapshot()[feed].next).toBeNull();
    const retryFirst = inventory.more(feed);
    await answer(1);
    await retryFirst;
    await inventory.previous(feed);
    expect(inventory.snapshot()[sibling]).toBe(retained);
    expect(inventory.snapshot()[feed].items).toEqual(page()[feed].items);
  }
  expect(requests.map((request) => Object.fromEntries(new URL(request.url).searchParams))).toEqual([
    {},
    { organizationsCursor: 'org-2' },
    { operatorsCursor: 'op-2' },
    { organizationsCursor: 'org-3' },
    { operatorsCursor: 'op-3' },
    { organizationsCursor: 'org-2' },
    { organizationsCursor: 'org-2' },
    { organizationsCursor: 'org-3' },
    {},
    {},
    { operatorsCursor: 'op-2' },
    { operatorsCursor: 'op-2' },
    { operatorsCursor: 'op-3' },
    {},
    {},
  ]);
  for (const request of requests) {
    expect(request.method).toBe('GET');
    expect(new URL(request.url).pathname).toBe('/v1/me/managedAccounts');
    expect(request.headers.get('authorization')).toBe('Bearer viewer');
    expect(request.headers.get('cache-control')).toBe('no-store');
  }
});

test('only an admitted full refresh resets coordinates, and earlier feed results cannot republish across it', async () => {
  const replies: ((result: ManagedAccountsResult) => void)[] = [];
  const calls: ManagedAccountsCursors[] = [];
  const inventory = new ManagedAccountsInventory(
    viewer,
    async (cursors) => {
      calls.push(cursors);
      if (calls.length <= 2) return ready(page());
      return new Promise((resolve) => replies.push(resolve));
    },
    settingsAmbient,
  );
  await inventory.load();
  await inventory.more('organizations');
  const accepted = inventory.snapshot().organizations;
  const old = inventory.previous('organizations');
  const refresh = inventory.load();
  expect(inventory.snapshot().organizations.items).toBe(accepted.items);
  replies[1]!(unavailable);
  await refresh;
  expect(inventory.snapshot().organizations.items).toBe(accepted.items);
  expect(inventory.snapshot().organizations.previous).toBe(true);
  replies[0]!(ready({ ...page(), organizations: { state: 'preparing', items: [], next: null } }));
  await old;
  expect(inventory.snapshot().organizations.items).toBe(accepted.items);
  const back = inventory.previous('organizations');
  replies[2]!(ready(page()));
  await back;
  expect(calls.at(-1)).toEqual({});
  const pending = inventory.more('organizations');
  const admitted = inventory.load();
  replies[4]!(ready(page()));
  await admitted;
  const replacement = inventory.snapshot();
  replies[3]!(ready({ ...page(), organizations: { state: 'preparing', items: [], next: null } }));
  await pending;
  await inventory.previous('organizations');
  expect(inventory.snapshot()).toBe(replacement);
  expect(calls).toHaveLength(7);
});

test('latest cross-feed navigation retires older admission while older rows still settle', async () => {
  const replies: ((result: ManagedAccountsResult) => void)[] = [];
  const inventory = new ManagedAccountsInventory(
    viewer,
    async () =>
      replies.length === 0 && !inventory.snapshot().account
        ? ready(page())
        : new Promise((resolve) => replies.push(resolve)),
    settingsAmbient,
  );
  await inventory.load();
  expect(inventory.snapshot().navigation?.organizations).toEqual([organization]);
  const older = inventory.more('organizations');
  expect(inventory.snapshot().navigation).toBeUndefined();
  const latest = inventory.more('responsibilities');
  const changed = page();
  changed.organizations.items[0]!.navigation = { state: 'unavailable' };
  changed.organizations.items.push({ ...changed.organizations.items[0]!, navigation: { state: 'admitted' } });
  replies[1]!(ready(changed));
  await latest;
  expect(inventory.snapshot().navigation?.organizations).toEqual([]);
  replies[0]!(ready(page()));
  await older;
  expect(inventory.snapshot().organizations.items).toHaveLength(1);
  expect(inventory.snapshot().navigation?.organizations).toEqual([]);
});

test('native current-viewer mismatch is denied and never installs directory navigation', async () => {
  const wrong = page();
  wrong.viewer.account.id = operated;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async () => Response.json(wrong)) as typeof fetch,
  });
  const result = await loadManagedAccounts(client, 'Bearer viewer', viewer, {});
  expect(result.ok).toBe(false);
  expect(!result.ok && result.kind).toBe('denied');
});
