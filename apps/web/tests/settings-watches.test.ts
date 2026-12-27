import { expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { sessionQuery } from '../src/session/query';
import { SettingsSessionOwner } from '../src/settings/settings-session-owner';
import { WatchController, watchPageLimit } from '../src/settings/watch-controller';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';

const settingsAmbient = createBrowserSettingsAmbient();
import {
  unavailableWatchManagement,
  type ManagedWatch,
  type WatchManagementIO,
  type WatchRead,
  type StopWatch,
} from '../src/settings/watch-native';

const identity = { state: 'signed-in' as const, subject: 'alice', csrfToken: 'alice-token' };
const viewer = { state: 'current' as const, accountId: 'alice' };
const actions = { remove: 'available' as const };
function managed(
  row: Omit<ManagedWatch, 'command' | 'remove'> & Partial<Pick<ManagedWatch, 'command' | 'remove'>>,
): ManagedWatch {
  return {
    ...row,
    command: row.command ?? { watchId: row.subscriptionId, kind: row.kind, expectedRevision: row.revision },
    remove: row.remove ?? 'available',
  };
}
const readable = managed({
  subscriptionId: 'owner-subscription',
  kind: 'thread',
  revision: 3,
  createdAt: '2026-11-03T10:00:00.000Z',
  target: { title: 'Readable', href: '/threads/a/readable' },
});
const inaccessible = managed({
  subscriptionId: 'owner-private-subscription',
  kind: 'thread',
  revision: 4,
  createdAt: '2026-11-02T10:00:00.000Z',
  target: null,
});
const page = (watches: readonly ManagedWatch[], next: string | null = null): WatchRead => ({
  kind: 'page',
  page: { viewer, actions, watches, next },
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
function setup(io: WatchManagementIO) {
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, identity);
  const owner = new SettingsSessionOwner(client, identity.csrfToken, identity.subject);
  owner.mount();
  const controller = new WatchController(io, owner, settingsAmbient);
  controller.mount();
  return { client, owner, controller };
}

test('a lost and restored directory grant cannot revive an earlier watch window or erase a pending stop', async () => {
  const choice = '01900000-0000-7000-8000-000000000007';
  const selected = managed({
    subscriptionId: 'classified',
    kind: 'publication',
    revision: 3,
    createdAt: readable.createdAt,
    target: {
      title: 'Private editions',
      href: `/en/realms/01900000-0000-7000-8000-000000000008?view=classification&source=managed&filters=${choice}`,
      scope: { names: ['Private editions'], incomplete: false },
    },
  });
  const whole = managed({
    subscriptionId: 'whole',
    kind: 'publication',
    revision: 1,
    createdAt: inaccessible.createdAt,
    target: { title: 'All discussions', href: '/en/discussions' },
  });
  const late = deferred<WatchRead>();
  let reads = 0;
  const commands: StopWatch[] = [];
  const { controller } = setup({
    read: async () => (++reads === 2 ? late.promise : page([selected, whole])),
    stop: async (input) => {
      commands.push(input);
      return commands.length === 1 ? { kind: 'uncertain', problem: { status: 503, code: null } } : { kind: 'removed' };
    },
  });
  controller.observeChoices(true);
  await controller.selectKind('publication');
  expect(controller.snapshot().rows[0]?.target).toEqual(selected.target);
  const refresh = controller.refresh();
  controller.observeChoices(false);
  controller.observeChoices(true);
  late.resolve(page([selected, whole]));
  await refresh;
  expect(controller.snapshot().rows[0]?.target).toBeNull();
  expect(controller.captureReturn('classified', true)).toBeNull();
  await controller.refresh();
  expect(controller.snapshot().rows[0]?.target).toEqual(selected.target);
  await controller.stop('classified');
  controller.observeChoices(false);
  expect(JSON.stringify(controller.snapshot())).not.toContain(choice);
  expect(JSON.stringify(controller.snapshot())).not.toContain('Private editions');
  expect(controller.snapshot().rows[1]).toEqual(whole);
  await controller.retryOriginal();
  expect(commands).toHaveLength(2);
  expect(commands[1]).toBe(commands[0]);
  expect(controller.snapshot().rows).toEqual([whole]);
});

test('unavailable management stays distinct from an actual empty page', async () => {
  const { controller } = setup(unavailableWatchManagement);
  await controller.first();
  expect(controller.snapshot()).toMatchObject({
    read: 'unavailable',
    rows: [],
    readProblem: { status: null, code: null },
  });
  const empty = setup({ read: async () => page([]), stop: async () => ({ kind: 'removed' }) }).controller;
  await empty.first();
  expect(empty.snapshot()).toMatchObject({ read: 'ready', rows: [], next: null, actions: { remove: 'available' } });
});

test('sparse continuation uses the exact opaque cursor, fixed request size and one page in memory; failure retries that page', async () => {
  const cursors: (string | null)[] = [];
  let fail = false;
  const opaque = ' sealed/+cursor== ';
  const { controller } = setup({
    read: async ({ cursor, limit }) => {
      expect(limit).toBe(watchPageLimit);
      cursors.push(cursor);
      if (fail) {
        fail = false;
        throw new Error('read failed');
      }
      return cursor === null ? page([], opaque) : page([readable]);
    },
    stop: async () => ({ kind: 'removed' }),
  });
  await controller.first();
  expect(controller.snapshot()).toMatchObject({ rows: [], next: opaque, viewer });
  fail = true;
  await controller.next();
  expect(controller.snapshot()).toMatchObject({ read: 'failed', rows: [], cursor: opaque });
  await controller.refresh();
  expect(controller.snapshot()).toMatchObject({ rows: [readable], next: null });
  expect(cursors).toEqual([null, opaque, opaque]);
  await controller.first();
  expect(controller.snapshot().rows).toEqual([]);
});

test('bounded Previous rereads exact kind/cursor addresses and failed recovery never keeps the prior body', async () => {
  const requests: { kind: string; cursor: string | null; limit: number }[] = [];
  let failPrevious = false;
  let expirePublicationNext = true;
  const { controller } = setup({
    read: async ({ kind, cursor, limit }) => {
      requests.push({ kind, cursor, limit });
      if (kind === 'thread' && cursor === 'thread-9' && failPrevious) {
        failPrevious = false;
        throw new Error('previous read failed');
      }
      if (kind === 'publication' && cursor === 'publication-1' && expirePublicationNext) {
        expirePublicationNext = false;
        return { kind: 'invalid_cursor', problem: { status: 400, code: 'invalid_cursor' } };
      }
      const next =
        kind === 'thread'
          ? cursor === null
            ? 'thread-1'
            : Number(cursor.slice('thread-'.length)) < 10
              ? `thread-${Number(cursor.slice('thread-'.length)) + 1}`
              : null
          : cursor === null
            ? 'publication-1'
            : null;
      return page(kind === 'thread' ? [readable] : [], next);
    },
    stop: async () => ({ kind: 'removed' }),
  });

  await controller.first();
  for (let pageNumber = 1; pageNumber <= 10; pageNumber++) await controller.next();
  expect(requests).toEqual(
    Array.from({ length: 11 }, (_, page) => ({
      kind: 'thread',
      cursor: page === 0 ? null : `thread-${page}`,
      limit: watchPageLimit,
    })),
  );
  failPrevious = true;
  expect(controller.snapshot()).toMatchObject({
    kind: 'thread',
    cursor: 'thread-10',
    previous: [
      { kind: 'thread', cursor: 'thread-2' },
      { kind: 'thread', cursor: 'thread-3' },
      { kind: 'thread', cursor: 'thread-4' },
      { kind: 'thread', cursor: 'thread-5' },
      { kind: 'thread', cursor: 'thread-6' },
      { kind: 'thread', cursor: 'thread-7' },
      { kind: 'thread', cursor: 'thread-8' },
      { kind: 'thread', cursor: 'thread-9' },
    ],
  });

  await controller.previous();
  expect(controller.snapshot()).toMatchObject({ read: 'failed', kind: 'thread', cursor: 'thread-9', rows: [] });
  expect(controller.snapshot().previous).toHaveLength(8);
  await controller.refresh();
  expect(controller.snapshot()).toMatchObject({ read: 'ready', kind: 'thread', cursor: 'thread-9' });
  expect(controller.snapshot().previous).toHaveLength(7);
  expect(requests.slice(-2)).toEqual([
    { kind: 'thread', cursor: 'thread-9', limit: watchPageLimit },
    { kind: 'thread', cursor: 'thread-9', limit: watchPageLimit },
  ]);

  await controller.selectKind('publication');
  expect(controller.snapshot()).toMatchObject({ kind: 'publication', cursor: null, previous: [] });
  await controller.next();
  expect(controller.snapshot()).toMatchObject({
    read: 'invalid_cursor',
    kind: 'publication',
    cursor: 'publication-1',
    rows: [],
  });
  await controller.first();
  expect(controller.snapshot()).toMatchObject({ read: 'ready', kind: 'publication', cursor: null, previous: [] });
  expect(requests.slice(-3)).toEqual([
    { kind: 'publication', cursor: null, limit: watchPageLimit },
    { kind: 'publication', cursor: 'publication-1', limit: watchPageLimit },
    { kind: 'publication', cursor: null, limit: watchPageLimit },
  ]);
});

test('failed refresh withdraws old rows and their write authority; oversized owner pages fail closed', async () => {
  let result = page([readable]);
  let fail = false;
  let writes = 0;
  const { controller } = setup({
    read: async () => {
      if (fail) throw new Error('offline');
      return result;
    },
    stop: async () => {
      writes++;
      return { kind: 'removed' };
    },
  });
  await controller.first();
  fail = true;
  await controller.refresh();
  await controller.stop(readable.subscriptionId);
  expect(writes).toBe(0);
  expect(controller.snapshot()).toMatchObject({ read: 'failed', rows: [] });
  fail = false;
  result = page(
    Array.from({ length: watchPageLimit + 1 }, (_, n) => ({
      ...readable,
      subscriptionId: String(n),
      command: { ...readable.command, watchId: String(n) },
    })),
  );
  await controller.refresh();
  expect(controller.snapshot().read).toBe('failed');
});

test('lost target access still permits removal by owner subscription identity, with the installed CSRF credential', async () => {
  const commands: StopWatch[] = [];
  const { controller } = setup({
    read: async () => page([inaccessible, readable]),
    stop: async (input, token) => {
      expect(token).toBe(identity.csrfToken);
      commands.push(input);
      return { kind: 'removed' };
    },
  });
  await controller.first();
  await controller.stop(inaccessible.subscriptionId);
  expect(commands[0]?.watchId).toBe(inaccessible.command.watchId);
  expect(commands[0]).toMatchObject({
    accountId: 'alice',
    kind: 'thread',
    expectedRevision: inaccessible.command.expectedRevision,
  });
  expect(Object.isFrozen(commands[0])).toBe(true);
  expect(controller.snapshot()).toMatchObject({ write: 'removed', rows: [readable], command: null });
});

test('uncertain removal needs current advice and both captured retry deadlines before replaying its original', async () => {
  const startedAt = Date.parse('2026-11-05T10:00:00.000Z');
  const realNow = Date.now;
  let now = startedAt;
  Date.now = () => now;
  const commands: StopWatch[] = [];
  const credentials: string[] = [];
  const cursors: (string | null)[] = [];
  const nextCursor = 'sealed/+cursor==';
  let current: WatchRead = page([readable, inaccessible], nextCursor);
  const revised = (revision: number, remove: 'available' | 'denied' = 'available') =>
    managed({
      ...readable,
      revision,
      command: { ...readable.command, expectedRevision: revision },
      remove,
    });
  const { client, controller } = setup({
    read: async ({ cursor }) => {
      cursors.push(cursor);
      return current;
    },
    stop: async (input, token) => {
      commands.push(input);
      credentials.push(token);
      return commands.length === 1
        ? { kind: 'uncertain', problem: { status: 503, code: 'deadline_exceeded', retryAfter: '5' } }
        : commands.length === 2
          ? { kind: 'denied', problem: { status: 403, code: 'forbidden', retryAfter: '3' } }
          : { kind: 'removed' };
    },
  });
  try {
    await controller.first();
    await controller.stop(readable.subscriptionId);
    const original = controller.snapshot().command;
    expect(original?.credential).toBe(identity.csrfToken);
    expect(controller.snapshot()).toMatchObject({ write: 'uncertain', writeRetryAt: startedAt + 5000 });
    expect(controller.needsDecision()).toBe(true);
    expect(controller.canRetryOriginal()).toBe(false);

    current = { kind: 'denied', problem: { status: 410, code: 'closed', retryAfter: '2' } };
    await controller.refresh();
    expect(controller.snapshot()).toMatchObject({ read: 'denied', command: original, readRetryAt: startedAt + 2000 });
    expect(controller.canRetryOriginal()).toBe(false);
    await controller.refresh();
    await controller.retryOriginal();
    expect(cursors).toEqual([null, null]);
    expect(commands).toHaveLength(1);

    now += 2000;
    current = {
      kind: 'page',
      page: { viewer, actions: { remove: 'denied' }, watches: [revised(4, 'denied')], next: nextCursor },
    };
    await controller.refresh();
    expect(controller.snapshot().command).toBe(original);
    expect(controller.canRetryOriginal()).toBe(false);

    current = page([revised(5)], nextCursor);
    await controller.refresh();
    expect(controller.snapshot()).toMatchObject({
      command: original,
      actions: { remove: 'available' },
      writeRetryAt: startedAt + 5000,
    });
    expect(controller.canRetryOriginal()).toBe(false);
    current = page([]);
    await controller.next();
    expect(controller.snapshot()).toMatchObject({ command: original, rows: [] });
    expect(controller.canRetryOriginal()).toBe(false);

    now += 3000;
    expect(controller.canRetryOriginal()).toBe(true);
    await controller.retryOriginal();
    expect(commands[1]).toBe(original);
    expect(controller.snapshot()).toMatchObject({
      read: 'denied',
      rows: [],
      viewer: null,
      actions: null,
      write: 'uncertain',
      writeProblem: { status: 403, code: 'forbidden' },
      writeRetryAt: startedAt + 8000,
      command: original,
    });
    expect(controller.canRetryOriginal()).toBe(false);

    current = page([revised(6)], nextCursor);
    await controller.refresh();
    expect(controller.snapshot()).toMatchObject({
      read: 'ready',
      actions,
      rows: [revised(6)],
      write: 'uncertain',
      command: original,
    });
    expect(controller.canRetryOriginal()).toBe(false);
    now += 3000;
    expect(controller.canRetryOriginal()).toBe(true);
    await controller.retryOriginal();
    expect(commands[2]).toBe(original);
    expect(credentials).toEqual([identity.csrfToken, identity.csrfToken, identity.csrfToken]);
    expect(controller.snapshot()).toMatchObject({ write: 'removed_current', command: null, rows: [revised(6)] });
    expect(controller.needsDecision()).toBe(false);
    expect(cursors).toEqual([null, null, null, null, nextCursor, nextCursor]);
  } finally {
    Date.now = realNow;
    client.clear();
  }
});

test('definite removal refusal keeps its endpoint wait across current reads, kind changes and owner view remounts', async () => {
  const startedAt = Date.parse('2026-11-05T10:00:00.000Z');
  const realNow = Date.now;
  let now = startedAt;
  Date.now = () => now;
  const commands: StopWatch[] = [];
  let reads = 0;
  const io: WatchManagementIO = {
    read: async ({ kind }) => {
      reads++;
      return page(kind === 'thread' ? [readable] : []);
    },
    stop: async (command) => {
      commands.push(command);
      return commands.length === 1
        ? { kind: 'rejected', problem: { status: 429, code: 'rate_limited', retryAfter: '5' } }
        : commands.length === 2
          ? { kind: 'removed' }
          : { kind: 'rejected', problem: { status: 429, code: 'rate_limited' } };
    },
  };
  const { client, owner, controller } = setup(io);
  try {
    await controller.first();
    await controller.stop(readable.subscriptionId);
    expect(controller.snapshot()).toMatchObject({ write: 'rejected', command: null, writeRetryAt: startedAt + 5000 });
    await controller.refresh();
    expect(controller.snapshot()).toMatchObject({ read: 'ready', rows: [readable], writeRetryAt: startedAt + 5000 });
    await controller.stop(readable.subscriptionId);
    expect(commands).toHaveLength(1);
    await controller.selectKind('publication');
    await controller.selectKind('thread');
    expect(controller.snapshot().writeRetryAt).toBe(startedAt + 5000);
    controller.retire();
    const remounted = new WatchController(io, owner, settingsAmbient, owner);
    await remounted.first();
    expect(remounted.snapshot()).toMatchObject({ read: 'ready', writeRetryAt: startedAt + 5000 });
    await remounted.stop(readable.subscriptionId);
    expect(commands).toHaveLength(1);
    const readsAtExpiry = reads;
    now += 5000;
    expect(reads).toBe(readsAtExpiry);
    expect(commands).toHaveLength(1);
    await remounted.stop(readable.subscriptionId);
    expect(commands).toHaveLength(2);
    expect(commands[1]).toMatchObject({ watchId: readable.subscriptionId, kind: 'thread', expectedRevision: 3 });
    expect(commands[1]?.idempotencyKey).not.toBe(commands[0]?.idempotencyKey);
    expect(remounted.snapshot()).toMatchObject({ write: 'removed', command: null });
    await remounted.first();
    await remounted.stop(readable.subscriptionId);
    expect(remounted.snapshot().writeRetryAt).toBe(0);
  } finally {
    Date.now = realNow;
    client.clear();
  }
});

test('viewer replacement or failed session refresh retires rows, pending commands and saved callbacks before late results', async () => {
  for (const transition of ['replacement', 'error'] as const) {
    const lateRead = deferred<WatchRead>();
    const lateCommand = deferred<{ kind: 'removed' }>();
    const credentials: string[] = [];
    let writes = 0;
    const { controller, client } = setup({
      read: async () => page([readable]),
      stop: async (_input, token) => {
        writes++;
        credentials.push(token);
        return lateCommand.promise;
      },
    });
    await controller.first();
    const write = controller.stop(readable.subscriptionId);
    if (transition === 'replacement') {
      client.setQueryData(sessionQuery.queryKey, { ...identity, subject: 'bob', csrfToken: 'bob-token' });
      client.setQueryData(sessionQuery.queryKey, identity);
    } else client.getQueryCache().find({ queryKey: sessionQuery.queryKey })!.setState({ status: 'error' });
    lateCommand.resolve({ kind: 'removed' });
    await write;
    await controller.retryOriginal();
    await controller.stop(readable.subscriptionId);
    expect(writes).toBe(1);
    expect(credentials).toEqual([identity.csrfToken]);
    expect(controller.snapshot()).toMatchObject({ retired: true, rows: [], command: null });
    // A separate still-mounted observation also rejects reads arriving after a subject transition.
    const next = setup({ read: async () => lateRead.promise, stop: async () => ({ kind: 'removed' }) });
    const read = next.controller.first();
    next.client.setQueryData(sessionQuery.queryKey, { ...identity, subject: 'bob' });
    lateRead.resolve(page([readable]));
    await read;
    expect(next.controller.snapshot()).toMatchObject({ retired: true, rows: [] });
  }
});

test('invalid cursors offer a cursor-free restart; transient failures retry the same range', async () => {
  const cursors: (string | null)[] = [];
  let mode: 'page' | 'invalid' | 'unavailable' = 'page';
  const opaque = 'sealed/+cursor==';
  const { controller } = setup({
    read: async ({ cursor }) => {
      cursors.push(cursor);
      if (mode === 'invalid') return { kind: 'invalid_cursor', problem: { status: 400, code: 'invalid_cursor' } };
      if (mode === 'unavailable')
        return { kind: 'unavailable', problem: { status: 503, code: 'dependency_unavailable' } };
      return cursor === null ? page([], opaque) : page([readable]);
    },
    stop: async () => ({ kind: 'removed' }),
  });
  await controller.first();
  mode = 'unavailable';
  await controller.next();
  expect(controller.snapshot()).toMatchObject({
    read: 'unavailable',
    cursor: opaque,
    readProblem: { status: 503, code: 'dependency_unavailable' },
  });
  mode = 'page';
  await controller.refresh();
  expect(controller.snapshot()).toMatchObject({ read: 'ready', rows: [readable] });
  mode = 'invalid';
  await controller.refresh();
  expect(controller.snapshot()).toMatchObject({ read: 'invalid_cursor', cursor: opaque });
  mode = 'page';
  await controller.first();
  expect(controller.snapshot()).toMatchObject({ read: 'ready', rows: [] });
  expect(cursors).toEqual([null, opaque, opaque, opaque, null]);
});

test('owner-denied remove advice keeps concealed rows and withholds the stop command', async () => {
  const denied = managed({ ...inaccessible, remove: 'denied' });
  let writes = 0;
  const { controller } = setup({
    read: async () => ({
      kind: 'page',
      page: { viewer, actions: { remove: 'denied' }, watches: [denied], next: null },
    }),
    stop: async () => {
      writes++;
      return { kind: 'removed' };
    },
  });
  await controller.first();
  await controller.stop(denied.subscriptionId);
  expect(writes).toBe(0);
  expect(controller.snapshot()).toMatchObject({
    read: 'ready',
    actions: { remove: 'denied' },
    rows: [denied],
    command: null,
  });
});

test('a confirmed original publication stop preserves a refreshed revision and keeps read feedback separate', async () => {
  const publicationAt = (revision: number, target: ManagedWatch['target']) =>
    managed({
      subscriptionId: 'publication-subscription',
      kind: 'publication',
      revision,
      createdAt: '2026-11-03T10:00:00.000Z',
      target,
    });
  const originalRow = publicationAt(11, null);
  const currentRow = publicationAt(13, { title: 'Current discussions', href: '/discussions' });
  let result: WatchRead = page([originalRow]);
  const commands: StopWatch[] = [];
  const { controller } = setup({
    read: async () => result,
    stop: async (command) => {
      commands.push(command);
      return commands.length === 1
        ? { kind: 'uncertain', problem: { status: 503, code: 'deadline_exceeded' } }
        : { kind: 'removed' };
    },
  });

  await controller.selectKind('publication');
  await controller.stop(originalRow.subscriptionId);
  const original = controller.snapshot().command!;
  result = { kind: 'unavailable', problem: { status: 502, code: 'inventory_unavailable' } };
  await controller.refresh();
  expect(controller.snapshot()).toMatchObject({
    read: 'unavailable',
    readProblem: { code: 'inventory_unavailable' },
    write: 'uncertain',
    writeProblem: { code: 'deadline_exceeded' },
    command: original,
  });

  result = page([currentRow]);
  await controller.refresh();
  expect(controller.snapshot()).toMatchObject({
    read: 'ready',
    readProblem: null,
    write: 'uncertain',
    writeProblem: { code: 'deadline_exceeded' },
    command: original,
    rows: [currentRow],
  });
  await controller.retryOriginal();
  expect(commands[1]).toBe(original);
  expect(controller.snapshot()).toMatchObject({
    write: 'removed_current',
    command: null,
    writeProblem: null,
    rows: [currentRow],
    viewer,
    actions,
  });

  await controller.stop(currentRow.subscriptionId);
  expect(commands[2]).toMatchObject({ watchId: 'publication-subscription', kind: 'publication', expectedRevision: 13 });
  expect(commands[2]?.idempotencyKey).not.toBe(original.idempotencyKey);
  expect(controller.snapshot()).toMatchObject({ write: 'removed', rows: [], command: null });
});

test('conflict and access-denied stops do not replay the original command', async () => {
  const commands: StopWatch[] = [];
  let outcome: 'conflict' | 'denied' = 'conflict';
  const { controller } = setup({
    read: async () => page([readable]),
    stop: async (input) => {
      commands.push(input);
      return outcome === 'conflict'
        ? { kind: 'conflict', problem: { status: 409, code: 'conflict' } }
        : { kind: 'denied', problem: { status: 403, code: 'forbidden' } };
    },
  });
  await controller.first();
  await controller.stop(readable.subscriptionId);
  expect(controller.snapshot()).toMatchObject({ write: 'conflict', command: null, read: 'failed' });
  await controller.retryOriginal();
  expect(commands).toHaveLength(1);
  await controller.first();
  outcome = 'denied';
  await controller.stop(readable.subscriptionId);
  expect(controller.snapshot()).toMatchObject({ write: 'denied', command: null, read: 'denied' });
  await controller.retryOriginal();
  expect(commands).toHaveLength(2);
});
