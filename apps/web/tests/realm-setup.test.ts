import { expect, test } from 'bun:test';
import * as v from 'valibot';
import { createKernelClient } from '@rezics/client';
import { createSetupContextPicker } from '../src/community/setup-context-picker';
import recording from '../src/kernel/recorded/realm.json';
import {
  applySetupResult,
  commandSetup,
  readSetup,
  readSetupChoice,
  retainSetupAttempt,
  setupAttempt,
  setupCommandSchema,
  setupMetadataChanges,
  type SetupSnapshot,
} from '../src/community/realm-setup';

const key = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const nextKey = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const empty: SetupSnapshot = {
  kind: 'ready',
  realm: null,
  permitted: { settings: false, address: false },
};

test('one authenticated Realm creation returns the identity used for a later address claim', async () => {
  const requests: Request[] = [];
  let realm = { ...recording.realm, address: null as string | null };
  const realmPath = `/v1/realms/${realm.realmId}`;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request.clone());
      const path = new URL(request.url).pathname;
      expect(request.headers.get('authorization')).toBe('Bearer creator');
      if (request.method === 'POST' && path === '/v1/realms') {
        expect(await request.json()).toEqual({
          title: realm.title,
          summary: realm.summary,
          visibility: 'public',
          discoverability: 'listed',
          joinPolicy: 'open',
          publicDescription: '',
          contextId: realm.contextId,
        });
        expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
        return Response.json({ realm }, { status: 201 });
      }
      if (request.method === 'PUT' && path === `${realmPath}/address`) {
        expect(request.headers.get('if-match')).toBe(JSON.stringify(realm.headRevisionId));
        expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(nextKey));
        expect(await request.json()).toEqual({ address: 'quiet-novels' });
        realm = { ...realm, address: 'quiet-novels' };
        return Response.json({ realm });
      }
      if (path === realmPath) return Response.json({ realm });
      if (path === '/v1/viewerActions') {
        expect(await request.json()).toEqual({ resources: [{ type: 'community.realm', id: realm.realmId }] });
        return Response.json({
          resources: [
            {
              type: 'community.realm',
              id: realm.realmId,
              viewerActions: [{ action: 'realm:manage', operations: ['realm.update', 'realm_address.change'] }],
            },
          ],
        });
      }
      expect(path).toBe(`/v1/contexts/${realm.contextId}`);
      return Response.json({ context: { id: realm.contextId, labels: { en: 'Reading' } } });
    },
  });
  expect(await readSetup(client, 'Bearer creator')).toEqual(empty);
  expect(requests).toHaveLength(0);
  const created = applySetupResult(
    empty,
    await commandSetup(client, 'Bearer creator', {
      step: 'realm',
      key,
      title: realm.title,
      summary: realm.summary,
      contextId: realm.contextId,
      visibility: 'public',
      discoverability: 'listed',
      joinPolicy: 'open',
      publicDescription: '',
    }),
  );
  expect(created.realm?.id).toBe(realm.realmId);
  expect(created.realm?.address).toBeNull();
  expect(requests).toHaveLength(1);
  const addressed = applySetupResult(
    created,
    await commandSetup(client, 'Bearer creator', {
      step: 'address',
      key: nextKey,
      realmId: realm.realmId,
      head: realm.headRevisionId,
      address: 'quiet-novels',
    }),
  );
  expect(addressed.realm).toMatchObject({ id: realm.realmId, address: 'quiet-novels' });
  expect(await readSetup(client, 'Bearer creator', realm.realmId)).toMatchObject({
    kind: 'ready',
    realm: { id: realm.realmId, address: 'quiet-novels' },
    permitted: { address: true, settings: true },
  });
  expect(await readSetupChoice(client, 'Bearer creator', { kind: 'context', id: realm.contextId })).toEqual({
    id: realm.contextId,
    label: 'Reading',
  });
  expect(requests).toHaveLength(5);
});

test('uncertain address writes replay the original resource, head and idempotency key', async () => {
  const realm = recording.realm;
  const draft = { step: 'address', realmId: realm.realmId, head: realm.headRevisionId, address: 'first' } as const;
  const first = setupAttempt(null, draft, key);
  expect(setupAttempt(first, { ...draft, address: 'later' }, nextKey)).toBe(first);
  for (const status of [403, 412, 503]) {
    const client = createKernelClient('https://kernel.test', {
      fetch: async () => Response.json({ code: 'refused' }, { status }),
    });
    const result = await commandSetup(client, 'Bearer creator', first);
    expect(result.kind).toBe('failure');
    expect(retainSetupAttempt(result)).toBe(status === 503);
  }
});

test('address-only setup does not admit visibility or Context edits', async () => {
  const { realm } = recording;
  const paths: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      paths.push(path);
      if (path === `/v1/realms/${realm.realmId}`) return Response.json({ realm });
      if (path !== '/v1/viewerActions') throw new Error('Unexpected setup dependency');
      return Response.json({
        resources: [
          {
            type: 'community.realm',
            id: realm.realmId,
            viewerActions: [{ action: 'realm:manage', operations: ['realm_address.change'] }],
          },
        ],
      });
    },
  });
  expect(await readSetup(client, 'Bearer organizer', realm.realmId)).toMatchObject({
    kind: 'ready',
    realm: { id: realm.realmId, address: realm.address },
    permitted: { address: true, settings: false },
  });
  expect(paths).toEqual([`/v1/realms/${realm.realmId}`, '/v1/viewerActions']);
});

const workshop = {
  title: 'Poetry workshop',
  visibility: 'protected',
  discoverability: 'hidden',
  joinPolicy: 'invite_only',
  publicDescription: '',
  summary: '',
} as const;
const create = { step: 'realm', key, ...workshop } as const;
const edit = {
  step: 'settings',
  key: nextKey,
  realmId: recording.realm.realmId,
  head: recording.realm.headRevisionId,
  ...workshop,
} as const;
const globalContext = '00000000-0000-8000-8000-000000000000';

test('setup accepts omission or a UUID and rejects any attempt to clear a Context', () => {
  for (const draft of [create, edit]) {
    expect(v.parse(setupCommandSchema, draft)).toEqual(draft);
    const explicit = { ...draft, contextId: globalContext };
    expect(v.parse(setupCommandSchema, explicit)).toEqual(explicit);
    for (const contextId of [undefined, null, '', ' ', 'Global', 'invalid', 0, {}])
      expect(v.safeParse(setupCommandSchema, { ...draft, contextId }).success).toBe(false);
  }
});

test('social creation and unrelated settings omit Context, even when the saved choice cannot be read', async () => {
  const requests: Request[] = [];
  let saved: string | null = null;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request.clone());
      const path = new URL(request.url).pathname;
      if (path === '/v1/viewerActions')
        return Response.json({
          resources: [{ id: edit.realmId, type: 'community.realm', viewerActions: [{ operations: ['realm.update'] }] }],
        });
      if (path !== '/v1/realms' && path !== '/v1/realms/' + edit.realmId) throw new Error('Unexpected lookup');
      return Response.json(
        { realm: { ...recording.realm, ...workshop, contextId: saved } },
        { status: request.method === 'POST' ? 201 : 200 },
      );
    },
  });
  expect(await commandSetup(client, 'Bearer organizer', create)).toMatchObject({
    kind: 'realm',
    realm: { contextId: null },
  });
  expect(await readSetup(client, 'Bearer organizer', edit.realmId)).toMatchObject({
    kind: 'ready',
    realm: { contextId: null },
    permitted: { settings: true },
  });
  for (saved of [null, recording.realm.contextId]) {
    expect(await commandSetup(client, 'Bearer organizer', edit)).toMatchObject({
      kind: 'realm',
      realm: { contextId: saved },
    });
  }
  expect(requests.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
    ['POST', '/v1/realms'],
    ['GET', '/v1/realms/' + edit.realmId],
    ['POST', '/v1/viewerActions'],
    ['PATCH', '/v1/realms/' + edit.realmId],
    ['PATCH', '/v1/realms/' + edit.realmId],
  ]);
  for (const request of [requests[0]!, requests[3]!, requests[4]!]) {
    expect(await request.json()).toEqual(workshop);
    expect(request.headers.get('if-match')).toBe(request.method === 'PATCH' ? JSON.stringify(edit.head) : null);
  }
});

test('explicit Global denial never falls back to a social request and uncertain configuration replays exactly', async () => {
  const writes: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      writes.push(new Request(input, init));
      return Response.json({ code: 'refused' }, { status: writes.length === 2 ? 503 : 403 });
    },
  });
  const explicit = { ...create, contextId: globalContext };
  expect(await commandSetup(client, 'Bearer organizer', explicit)).toMatchObject({ kind: 'failure', reason: 'denied' });
  expect(writes).toHaveLength(1);
  const attempt = setupAttempt(null, { ...edit, contextId: globalContext }, nextKey);
  expect(retainSetupAttempt(await commandSetup(client, 'Bearer organizer', attempt))).toBe(true);
  const retry = setupAttempt(attempt, edit, key);
  expect(await commandSetup(client, 'Bearer organizer', retry)).toMatchObject({ kind: 'failure', reason: 'denied' });
  expect(writes.map((request) => request.method)).toEqual(['POST', 'PATCH', 'PATCH']);
  for (const write of writes) {
    expect(await write.json()).toEqual({ ...workshop, contextId: globalContext });
    if (write.method === 'PATCH') {
      expect(write.headers.get('idempotency-key')).toBe(JSON.stringify(nextKey));
      expect(write.headers.get('if-match')).toBe(JSON.stringify(edit.head));
    }
  }
});

test('only explicit discard abandons an erased, denied, cleared or interrupted Context draft', async () => {
  const picker = createSetupContextPicker({
    search: async () => ({ contexts: [], next: null }),
    resolve: async (id) => (id === globalContext ? null : { id, label: 'Reading' }),
  });
  try {
    await picker.current(globalContext);
    expect(picker.getSnapshot().current?.phase).toBe('denied');
    expect(picker.getSnapshot().edited).toBe(false);
    picker.reference('malformed');
    picker.reference('');
    expect(picker.getSnapshot().edited).toBe(true);
    await picker.choose(globalContext);
    expect(picker.getSnapshot().selected?.phase).toBe('denied');
    expect(picker.getSnapshot().edited).toBe(true);
    await picker.choose(recording.realm.contextId);
    const version = picker.selectionVersion();
    expect(picker.selection(recording.realm.contextId, version)?.label).toBe('Reading');
    picker.clear();
    picker.reset(globalContext, version);
    expect(picker.getSnapshot()).toMatchObject({ edited: true, selected: null });
    const loading = picker.choose(recording.realm.contextId);
    picker.search('another');
    await loading;
    expect(picker.getSnapshot()).toMatchObject({ edited: true, selected: null });
    picker.reset(globalContext, picker.selectionVersion());
    expect(picker.getSnapshot()).toMatchObject({ edited: false, selected: null, reference: globalContext });
  } finally {
    picker.dispose();
  }
});

test('after another manager protects a Realm, a catalogue-only PATCH and replay preserve the new privacy and title', async () => {
  const baseline = {
    id: edit.realmId,
    head: edit.head,
    title: 'Open workshop',
    summary: 'First season',
    visibility: 'public' as const,
    discoverability: 'listed' as const,
    joinPolicy: 'open' as const,
    publicDescription: '',
    address: null,
    contextId: null,
    governanceReadOnly: false,
  };
  const latest = {
    ...baseline,
    head: crypto.randomUUID(),
    title: 'Private workshop',
    summary: 'Second season',
    visibility: 'protected' as const,
    discoverability: 'hidden' as const,
    joinPolicy: 'invite_only' as const,
    publicDescription: '',
  };
  const draft = { step: 'settings', realmId: baseline.id, head: baseline.head } as const;
  expect(v.safeParse(setupCommandSchema, { ...draft, key }).success).toBe(false);
  const choice = { contextId: globalContext };
  const changes = setupMetadataChanges(baseline, baseline);
  expect(changes).toEqual({});
  const writes: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      writes.push(new Request(input, init));
      if (writes.length < 3) return Response.json({ code: 'refused' }, { status: writes.length === 1 ? 412 : 503 });
      return Response.json({
        realm: { ...recording.realm, ...latest, ...choice, headRevisionId: crypto.randomUUID() },
      });
    },
  });
  const first = v.parse(setupCommandSchema, { ...draft, ...changes, ...choice, key });
  expect(await commandSetup(client, 'Bearer organizer', first)).toMatchObject({ reason: 'conflict' });
  const refreshed = { ...latest, ...changes };
  const attempt = setupAttempt(
    null,
    { ...draft, head: latest.head, ...setupMetadataChanges(latest, refreshed), ...choice },
    nextKey,
  );
  expect(retainSetupAttempt(await commandSetup(client, 'Bearer organizer', attempt))).toBe(true);
  const retry = setupAttempt(attempt, { ...draft, visibility: 'public' }, key);
  expect(retry).toBe(attempt);
  expect(Object.isFrozen(retry)).toBe(true);
  expect(await commandSetup(client, 'Bearer organizer', retry)).toMatchObject({
    kind: 'realm',
    realm: { visibility: 'protected', title: latest.title, summary: latest.summary, contextId: globalContext },
  });
  expect(writes).toHaveLength(3);
  for (const [index, write] of writes.entries()) {
    expect(write.method).toBe('PATCH');
    expect(await write.json()).toEqual(choice);
    expect(write.headers.get('if-match')).toBe(JSON.stringify(index === 0 ? baseline.head : latest.head));
    expect(write.headers.get('idempotency-key')).toBe(JSON.stringify(index === 0 ? key : nextKey));
  }

  const local = { ...baseline, contextId: globalContext, title: ' My exact draft ', summary: '' };
  const edited = setupMetadataChanges({ ...baseline, contextId: globalContext }, local);
  expect(edited).toEqual({ title: local.title, summary: '' });
  const rebased = { ...latest, contextId: globalContext, ...edited };
  expect(setupMetadataChanges(rebased, { ...rebased, visibility: 'public', discoverability: 'listed' })).toEqual({
    visibility: 'public',
    discoverability: 'listed',
    joinPolicy: 'invite_only',
  });
  expect(setupMetadataChanges(latest, rebased)).toEqual(edited);
});

test('bookmarked setup and refresh withhold both operations while orphaned and recheck each grant on recovery', async () => {
  let orphaned = true;
  let actions = 0;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      if (new URL(request.url).pathname === '/v1/viewerActions') {
        actions++;
        const operations = orphaned ? ['realm_address.change', 'realm.update'] : ['realm.update'];
        return Response.json({
          resources: [
            { type: 'community.realm', id: edit.realmId, viewerActions: [{ action: 'realm:manage', operations }] },
          ],
        });
      }
      return Response.json({
        realm: {
          ...recording.realm,
          creator: null,
          author: null,
          ownershipState: orphaned ? 'orphaned' : 'owned',
          governanceReadOnly: orphaned,
        },
      });
    },
  });
  const read = () => readSetup(client, 'Bearer organizer', edit.realmId);
  for (const result of [await read(), await read()]) {
    expect(result).toMatchObject({
      kind: 'ready',
      realm: { governanceReadOnly: true },
      permitted: { settings: false, address: false },
    });
  }
  expect(actions).toBe(0);
  orphaned = false;
  expect(await read()).toMatchObject({
    kind: 'ready',
    realm: { governanceReadOnly: false },
    permitted: { settings: true, address: false },
  });
  expect(actions).toBe(1);
});
