import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { getLocale, localizeHref } from '../src/paraglide/runtime.js';
import { WatchController } from '../src/settings/watch-controller';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';

const settingsAmbient = createBrowserSettingsAmbient();
mock.module('cloudflare:workers', () => ({ env: {} }));
const {
  decodeWatchPage: decodeWatchPageWithHref,
  readWatchInventoryNative: readWatchInventoryWithHref,
  removeWatchNative,
} = await import('../src/settings/watch-native');
const { settingsThreadHref } = await import('../src/settings/adapters/content');
const decodeWatchPage = (
  value: Parameters<typeof decodeWatchPageWithHref>[0],
  kind: Parameters<typeof decodeWatchPageWithHref>[1],
) => decodeWatchPageWithHref(value, kind, settingsThreadHref);
const readWatchInventoryNative = (
  client: Parameters<typeof readWatchInventoryWithHref>[0],
  accountId: string,
  input: Parameters<typeof readWatchInventoryWithHref>[2],
  signal?: AbortSignal,
) => readWatchInventoryWithHref(client, accountId, input, settingsThreadHref, signal);

const accountId = '01900000-0000-7000-8000-000000000001';
const place = { placeId: '01900000-0000-7000-8000-000000000002', title: 'Books' };
const threadId = '01900000-0000-7000-8000-000000000003';
const subscription = '01900000-0000-7000-8000-000000000004';
const privateSubscription = '01900000-0000-7000-8000-000000000005';
const createdAt = '2026-11-03T10:00:00.000Z';
const threadRow = {
  id: subscription,
  kind: 'thread',
  revision: 7,
  createdAt,
  state: 'available',
  resourceId: threadId,
  place,
  title: 'Reading together',
  command: { watchId: subscription, kind: 'thread', expectedRevision: 7 },
};
const unavailableRow = {
  id: privateSubscription,
  kind: 'thread',
  revision: 9,
  createdAt,
  state: 'unavailable',
  command: { watchId: privateSubscription, kind: 'thread', expectedRevision: 9 },
};
function publicationRow(id: string, resourceId: string, location: { placeId: string; title: string | null }) {
  return {
    id,
    kind: 'publication',
    revision: 3,
    createdAt,
    state: 'available',
    resourceId,
    title: 'Discussions',
    place: location,
    command: { watchId: id, kind: 'publication', expectedRevision: 3 },
  };
}
const envelope = {
  viewer: { state: 'current' as const, accountId },
  actions: { remove: 'available' as const },
};

test('an option watch opens only its Realm selection and never widens an unavailable choice', () => {
  const choice = { choiceId: 'e99fba3c-1177-4ee8-9835-767eef6fe627', fieldName: 'Shelf', name: 'Translations' };
  const row = publicationRow(subscription, threadId, place);
  const read = (item: unknown) => decodeWatchPage({ ...envelope, items: [item], next: null }, 'publication');
  const scope = { choices: [choice], policyRevision: 3, incomplete: false };
  const target = read({ ...row, scope }).watches[0]?.target;
  expect(target?.title).toContain(choice.name);
  expect(target?.title).toContain(choice.fieldName);
  expect(target?.href).toBe(
    `/${getLocale()}/realms/${place.placeId}?view=classification&source=managed&filters=${choice.choiceId}`,
  );
  const other = { choiceId: crypto.randomUUID(), fieldName: 'Status', name: 'Featured' };
  const combined = read({ ...row, scope: { ...scope, choices: [choice, other], incomplete: true } }).watches[0]?.target;
  const url = new URL(combined!.href, 'https://site.test');
  expect(url.searchParams.get('filters')).toBe([choice.choiceId, other.choiceId].join(','));
  expect(url.searchParams.get('match')).toBe('any');
  expect(combined?.scope?.incomplete).toBe(true);
  for (const invalid of [null, { ...scope, choices: [] }, { ...scope, choices: [choice, choice] }])
    expect(() => read({ ...row, scope: invalid })).toThrow();
  expect(() => read({ ...row, scope, place: { placeId: PAGE_GLOBAL_CONTEXT, title: null } })).toThrow();
});

test('watch pages strictly decode the installed kinds and conceal unavailable target identity', () => {
  const page = decodeWatchPage({ ...envelope, items: [threadRow, unavailableRow], next: null }, 'thread');
  expect(page.viewer).toEqual(envelope.viewer);
  expect(page.actions).toEqual(envelope.actions);
  expect(page.watches[0]).toMatchObject({
    subscriptionId: subscription,
    kind: 'thread',
    revision: 7,
    command: threadRow.command,
    remove: 'available',
    target: { title: 'Reading together', href: `/${getLocale()}/threads/${threadId}/reading-together` },
  });
  expect(page.watches[1]).toEqual({
    subscriptionId: privateSubscription,
    kind: 'thread',
    revision: 9,
    createdAt,
    command: unavailableRow.command,
    remove: 'available',
    target: null,
  });
  expect(() => decodeWatchPage({ ...envelope, items: [{ ...unavailableRow, place }], next: null }, 'thread')).toThrow();
  expect(() =>
    decodeWatchPage({ ...envelope, permissions: { remove: true }, items: [], next: null }, 'thread'),
  ).toThrow();
  expect(() =>
    decodeWatchPage({ ...envelope, items: [{ ...threadRow, kind: 'board' }], next: null }, 'thread'),
  ).toThrow();
  expect(() =>
    decodeWatchPage({ ...envelope, items: [{ ...threadRow, command: unavailableRow.command }], next: null }, 'thread'),
  ).toThrow();
  expect(() =>
    decodeWatchPage({ ...envelope, items: [{ ...threadRow, extra: 'untrusted' }], next: null }, 'thread'),
  ).toThrow();
  expect(() =>
    decodeWatchPage({ ...envelope, actions: { remove: 'available', extra: true }, items: [], next: null }, 'thread'),
  ).toThrow();
});

test('generated inventory and exact removal operations preserve kind, cursor, revision and JSON key codec', async () => {
  const requests: { request: Request; body: unknown }[] = [];
  const client = createKernelClient('http://kernel.local', {
    headers: { authorization: 'Bearer alice' },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      const body = request.method === 'DELETE' ? await request.json() : undefined;
      requests.push({ request, body });
      if (request.method === 'GET') {
        const kind = url.searchParams.get('kind');
        return Response.json({
          ...envelope,
          items:
            kind === 'thread'
              ? [threadRow, unavailableRow]
              : [
                  publicationRow('01900000-0000-7000-8000-000000000006', '01900000-0000-7000-8000-000000000007', place),
                  publicationRow('01900000-0000-7000-8000-000000000008', '01900000-0000-7000-8000-000000000009', {
                    placeId: PAGE_GLOBAL_CONTEXT,
                    title: null,
                  }),
                ],
          next: null,
        });
      }
      return Response.json({ removed: true });
    }) as typeof fetch,
  });
  const first = await readWatchInventoryNative(client, accountId, {
    kind: 'thread',
    limit: 20,
    cursor: null,
  });
  const publications = await readWatchInventoryNative(client, accountId, {
    kind: 'publication',
    limit: 20,
    cursor: 'opaque/+cursor==',
  });
  expect(first.kind).toBe('page');
  expect(publications.kind).toBe('page');
  if (first.kind !== 'page' || publications.kind !== 'page') throw new Error('expected pages');
  expect(first.page.watches).toHaveLength(2);
  expect(publications.page.watches.map((watch) => watch.target?.href)).toEqual([
    localizeHref(`/realms/${place.placeId}`),
    localizeHref('/discussions'),
  ]);
  expect(new URL(requests[1]!.request.url).searchParams.get('kind')).toBe('publication');
  expect(new URL(requests[0]!.request.url).searchParams.toString()).toBe('kind=thread&limit=20');
  expect(new URL(requests[1]!.request.url).searchParams.get('cursor')).toBe('opaque/+cursor==');
  expect(requests.slice(0, 2).map(({ request }) => request.headers.get('authorization'))).toEqual([
    'Bearer alice',
    'Bearer alice',
  ]);

  const command = Object.freeze({
    accountId,
    watchId: privateSubscription,
    kind: 'thread' as const,
    expectedRevision: 9,
    idempotencyKey: '01a17a3b-0884-721b-91ef-d7ffd7bb58f8',
  });
  expect(await removeWatchNative(client, command, 'Bearer alice')).toEqual({ kind: 'removed' });
  const deletion = requests[2]!;
  expect(deletion.request.method).toBe('DELETE');
  expect(new URL(deletion.request.url).pathname).toBe(`/v1/accounts/${accountId}/watches/${privateSubscription}`);
  expect(new URL(deletion.request.url).searchParams.get('kind')).toBe('thread');
  expect(deletion.request.headers.get('authorization')).toBe('Bearer alice');
  expect(deletion.request.headers.get('idempotency-key')).toBe(JSON.stringify(command.idempotencyKey));
  expect(deletion.body).toEqual({ expectedRevision: 9 });
});

test('caller authorization stays on the DELETE when factory defaults differ or are absent', async () => {
  const caller = 'Bearer caller-selected';
  const factoryDefault = 'Bearer factory-default';
  const command = Object.freeze({
    accountId,
    watchId: privateSubscription,
    kind: 'thread' as const,
    expectedRevision: 9,
    idempotencyKey: '01a17a3b-0884-721b-91ef-d7ffd7bb58f8',
  });
  const seen: { authorization: string | null; idempotency: string | null; method: string }[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    seen.push({
      authorization: request.headers.get('authorization'),
      idempotency: request.headers.get('idempotency-key'),
      method: request.method,
    });
    if (request.method === 'GET') return Response.json({ ...envelope, items: [unavailableRow], next: null });
    return Response.json({ removed: true });
  }) as typeof fetch;
  const factory = createKernelClient('http://kernel.local', { headers: { authorization: factoryDefault }, fetch });
  const injected = createKernelClient('http://kernel.local', { fetch });
  expect(await removeWatchNative(factory, command, caller)).toEqual({ kind: 'removed' });
  expect(await removeWatchNative(injected, command, caller)).toEqual({ kind: 'removed' });
  expect(seen.filter((entry) => entry.method === 'DELETE')).toEqual([
    { authorization: caller, idempotency: JSON.stringify(command.idempotencyKey), method: 'DELETE' },
    { authorization: caller, idempotency: JSON.stringify(command.idempotencyKey), method: 'DELETE' },
  ]);
  const listed = await readWatchInventoryNative(factory, accountId, { kind: 'thread', limit: 20, cursor: null });
  expect(listed.kind).toBe('page');
  expect(seen.at(-1)).toMatchObject({ method: 'GET', authorization: factoryDefault, idempotency: null });
});

test('native inventory admits a full page and rejects an oversized response', () => {
  const items = Array.from({ length: 21 }, (_, index) => {
    const id = `01900000-0000-7000-8000-${String(index + 100).padStart(12, '0')}`;
    return { ...unavailableRow, id, command: { ...unavailableRow.command, watchId: id } };
  });
  expect(decodeWatchPage({ ...envelope, items: items.slice(0, 20), next: 'more' }, 'thread').watches).toHaveLength(20);
  expect(() => decodeWatchPage({ ...envelope, items, next: null }, 'thread')).toThrow();
});

test('uncertain removal retries with its original credential after token rotation', async () => {
  let token = 'csrf';
  const page = decodeWatchPage({ ...envelope, items: [unavailableRow], next: null }, 'thread');
  const commands: unknown[] = [];
  const credentials: string[] = [];
  const controller = new WatchController(
    {
      read: async () => ({ kind: 'page', page }),
      stop: async (command, csrfToken) => {
        commands.push(command);
        credentials.push(csrfToken);
        return commands.length === 1
          ? { kind: 'uncertain' as const, problem: { status: 503, code: 'deadline_exceeded' } }
          : { kind: 'removed' as const };
      },
    },
    {
      subject: accountId,
      readCurrent: () => true,
      credential: () => token,
      subscribe: () => () => {},
    },
    settingsAmbient,
  );
  controller.mount();
  await controller.first();
  await controller.stop(privateSubscription);
  const original = controller.snapshot().command;
  expect(original?.credential).toBe('csrf');
  expect(controller.snapshot().write).toBe('uncertain');
  await controller.refresh();
  expect(controller.snapshot().command).toBe(original);
  token = 'replacement';
  await controller.retryOriginal();
  expect(commands[0]).toBe(original);
  expect(commands[1]).toBe(original);
  expect(credentials).toEqual(['csrf', 'csrf']);
  expect(controller.snapshot()).toMatchObject({ write: 'removed', command: null, rows: [] });
  controller.retire();
});

test('native inventory keeps problem metadata for cursor restart, dependency failure and conflicted removal', async () => {
  const answers = [
    Response.json({ code: 'invalid_cursor', retryable: false, request_id: 'cursor-1' }, { status: 400 }),
    Response.json({ code: 'dependency_unavailable', retryable: true, request_id: 'dep-1' }, { status: 503 }),
    Response.json({ code: 'conflict', retryable: false, request_id: 'rev-1' }, { status: 409 }),
  ];
  const client = createKernelClient('http://kernel.local', {
    headers: { authorization: 'Bearer alice' },
    fetch: (async () => answers.shift()!) as typeof fetch,
  });
  expect(await readWatchInventoryNative(client, accountId, { kind: 'thread', limit: 20, cursor: 'stale' })).toEqual({
    kind: 'invalid_cursor',
    problem: { status: 400, code: 'invalid_cursor', retryable: false, requestId: 'cursor-1' },
  });
  expect(await readWatchInventoryNative(client, accountId, { kind: 'thread', limit: 20, cursor: 'stale' })).toEqual({
    kind: 'unavailable',
    problem: { status: 503, code: 'dependency_unavailable', retryable: true, requestId: 'dep-1' },
  });
  expect(
    await removeWatchNative(
      client,
      {
        accountId,
        watchId: privateSubscription,
        kind: 'thread',
        expectedRevision: 9,
        idempotencyKey: '01a17a3b-0884-721b-91ef-d7ffd7bb58f8',
      },
      'Bearer alice',
    ),
  ).toEqual({ kind: 'conflict', problem: { status: 409, code: 'conflict', retryable: false, requestId: 'rev-1' } });
});
