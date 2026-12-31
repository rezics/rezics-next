import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import {
  createReaderSyncHost,
  inspectReaderSync,
  revokeReaderSync,
  type CalibreBinding,
  type ReaderSyncHost,
  type ReaderSyncSelection,
  type ReaderSyncStore,
} from '@rezics/client/reader-sync';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { json } from './recording-client.ts';
import { agentToken } from './agent-token.ts';

function setup(unit: 'percent' | 'second' = 'second') {
  const selection: ReaderSyncSelection = {
    origin: 'https://kernel.test',
    accountId: crypto.randomUUID(),
    deviceId: crypto.randomUUID(),
    editionId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    unit,
    source: { origin: 'https://reader.test', userId: 'owner', libraryItemId: 'li_7' },
  };
  const token = agentToken(selection.accountId);
  const book = crypto.randomUUID();
  const source = {
    libraryItemId: 'li_7',
    currentTime: 210.2,
    progress: 0.31,
    duration: 800,
    lastUpdate: 1704067200000,
  };
  const measure = {
    unit,
    amount: (unit === 'second' ? '210' : '31') as string | null,
    total: unit === 'second' ? '800' : null,
    presentation: {
      meaning: 'known',
      dimension: unit === 'second' ? 'elapsed_seconds' : 'percent',
      recording: { state: 'supported', inputRules: { step: unit === 'second' ? '1' : '0.01' } },
    },
  };
  const session = {
    id: selection.sessionId,
    revision: 1,
    state: 'active',
    mode: 'scalar_amount',
    subjectId: book,
    subject: { id: book, type: 'schema:Book' },
    versionSubjectId: selection.editionId,
    versionSubject: { id: selection.editionId, type: 'bf:Instance' },
    unit: 'page',
    total: '120',
    amount: '17',
    measures: [{ unit: 'page', amount: '17', total: '120' }, measure],
  };
  let checkpoint = { version: 0, value: null as unknown };
  const store: ReaderSyncStore = {
    load: () => structuredClone(checkpoint),
    save(version, value) {
      if (version !== checkpoint.version) return false;
      checkpoint = { version: version + 1, value: structuredClone(value) };
      return true;
    },
  };
  function elapsedBackoff() {
    (checkpoint.value as { pending: { retryAt: number } }).pending.retryAt = 0;
  }

  const path = selection.origin + '/v1/progressSessions/' + selection.sessionId;
  const calls: string[] = [];
  const writes: { key: string | null; body: { revision: number; measureId: string; amount: string } }[] = [];
  const behavior: { reply?: () => Response; afterRead?: () => void } = {};
  async function serve(request: Request, signed: boolean) {
    calls.push(request.url);
    const auth = request.headers.get('authorization');
    if (new URL(request.url).origin === 'https://reader.test') {
      if (signed || auth !== 'Bearer private' || request.headers.has('dpop')) throw new Error('Mixed credentials');
    } else if (signed ? auth !== null : auth !== 'Bearer ' + token) throw new Error('Wrong Kernel credential');
    if (request.url === 'https://reader.test/api/me')
      return Response.json({ id: 'owner', bookmarks: ['private'], token: 'private' });
    if (request.url === 'https://reader.test/api/me/progress/li_7') {
      behavior.afterRead?.();
      return Response.json(source);
    }
    if (request.url.startsWith(path + '?') && request.method === 'GET')
      return Response.json({ progressSession: session });
    if (request.url !== path + ':record' || request.method !== 'POST') throw new Error();
    const body = await request.json();
    writes.push({ key: request.headers.get('idempotency-key'), body });
    if (behavior.reply) return behavior.reply();
    measure.amount = body.amount;
    session.revision++;
    return Response.json({ progressSession: session });
  }
  const fetcher = (async (input, init) => serve(new Request(input, init), false)) as typeof fetch;
  const personalSession = {
    origin: selection.origin,
    accountId: selection.accountId,
    sessionId: crypto.randomUUID(),
    clientId: PERSONAL_AGENT_CLIENT_ID,
    expiresAt: Date.now() + 60_000,
    scopes: ['agent_progress:read', 'agent_progress:write'],
    active: true,
    isActive() {
      return this.active;
    },
    allows(operation: string) {
      return personalAgentAllows(this.scopes, operation);
    },
    fetch: (async (input, init) => serve(new Request(input, init), true)) as typeof fetch,
  };
  const paired = {
    store,
    selection,
    access: 'draft' as const,
    personalSession,
    audiobookshelfToken: 'private',
    audiobookshelfFetch: fetcher,
  };
  const connection = { store, access: 'draft' as const, token, fetch: fetcher };
  type Manual = Extract<ReaderSyncHost, { token: unknown }>;
  function open(options: Partial<Pick<Manual, 'selection' | 'access' | 'token'>> = {}) {
    return createReaderSyncHost({ ...connection, selection, audiobookshelfToken: 'private', ...options });
  }
  const move = (time: number) => {
    source.currentTime = time;
    source.lastUpdate++;
  };
  return {
    open,
    paired,
    connection,
    selection,
    store,
    calls,
    writes,
    behavior,
    source,
    session,
    measure,
    elapsedBackoff,
    move,
  };
}

test('a personal read link compares positions without authorizing a record or sharing a credential', async () => {
  const { paired, calls, store } = setup();
  const { personalSession } = paired;
  personalSession.scopes = ['agent_progress:read'];
  const host = createReaderSyncHost(paired);
  await expect(host.enroll(() => 'forward')).rejects.toThrow();
  expect((await host.enroll(() => 'review')).state).toBe('linked');
  expect(host.agent.tools.map((tool) => tool.name)).toEqual(['reader_sync_status', 'reader_sync_preview']);
  const view = await host.agent.call('reader_sync_preview', {});
  expect(view).toMatchObject({ saved: '210', source: '210' });
  expect(JSON.stringify(view)).not.toContain(personalSession.sessionId);
  expect(JSON.stringify(store.load())).not.toContain('private');
  const before = calls.length;
  await expect(host.agent.call('reader_sync_step', {})).rejects.toThrow();
  await expect(host.review(() => 'apply')).rejects.toThrow();
  await expect(host.step()).rejects.toThrow();
  personalSession.scopes = ['agent_progress:write'];
  expect(host.agent.tools).toHaveLength(0);
  await expect(host.status()).rejects.toThrow();
  expect(calls).toHaveLength(before);
});

test('a paired step holds new values for the owner and only this same pairing can replay the approved command', async () => {
  const f = setup();
  const { personalSession } = f.paired;
  const host = createReaderSyncHost(f.paired);
  await host.enroll(() => 'review');
  f.move(355);
  expect(await host.agent.call('reader_sync_step', {})).toMatchObject({ state: 'review' });
  expect(f.writes).toHaveLength(0);
  f.behavior.reply = () => {
    throw new Error('Lost reply');
  };
  expect(await host.review(() => 'apply')).toMatchObject({ state: 'pending' });
  const first = f.writes[0]!;
  expect(first.body).toEqual({ revision: 1, measureId: 'second', amount: '355' });
  const before = f.calls.length;
  f.elapsedBackoff();
  expect(() =>
    createReaderSyncHost({
      ...f.paired,
      personalSession: { ...personalSession, sessionId: crypto.randomUUID() },
    }),
  ).toThrow();
  await expect(f.open().retry()).rejects.toThrow();
  expect(f.calls).toHaveLength(before);
  const inspection = inspectReaderSync(f.store);
  expect(inspection).toEqual({ version: f.store.load().version, state: 'linked', outstanding: true });
  delete f.behavior.reply;
  const reopened = createReaderSyncHost(f.paired);
  expect(await reopened.agent.call('reader_sync_retry', {})).toMatchObject({ state: 'recorded' });
  expect(f.writes).toEqual([first, first]);
  expect(() => revokeReaderSync(f.store, inspection.version)).toThrow();
  revokeReaderSync(f.store);
  expect(reopened.agent.tools).toHaveLength(0);
  await expect(reopened.agent.call('reader_sync_status', {})).rejects.toThrow();
});

test('a paired reader refuses mixed authority, a short grant or a different account before any read', () => {
  const { paired, connection, calls } = setup();
  const session = paired.personalSession;
  for (const extra of [
    { token: connection.token },
    { fetch: connection.fetch },
    { audiobookshelfFetch: session.fetch },
    { host: { authorize: () => true } },
    { personalSession: { ...session, lifetime: 'once' } },
    { personalSession: { ...session, accountId: crypto.randomUUID() } },
    { personalSession: { ...session, origin: 'https://other.test' } },
  ]) {
    const mixed = { ...paired };
    Object.assign(mixed, extra);
    expect(() => createReaderSyncHost(mixed)).toThrow();
  }
  expect(calls).toHaveLength(0);
});

test('the owner binds one device and edition before a private tool can read a position', async () => {
  const f = setup();
  const host = f.open();
  const agent = f.open({ access: 'read' }).agent;
  expect(agent.tools.map((item) => item.name)).toEqual(['reader_sync_status', 'reader_sync_preview']);
  await expect(agent.call('reader_sync_step', {})).rejects.toThrow();
  await expect(host.agent.call('reader_sync_preview', { origin: 'https://other.test' })).rejects.toThrow();
  await expect(host.step()).rejects.toThrow();
  expect(f.calls).toHaveLength(0);
  expect(await host.enroll(() => 'cancel')).toEqual({ state: 'cancelled' });
  expect(await host.status()).toEqual({ state: 'unlinked' });
  await host.enroll(() => 'forward');
  const before = f.calls.length;
  for (const selection of [
    { ...f.selection, deviceId: crypto.randomUUID() },
    { ...f.selection, accountId: crypto.randomUUID() },
    { ...f.selection, source: { ...f.selection.source, libraryItemId: 'li_2' } },
    { ...f.selection, sessionId: crypto.randomUUID() },
  ])
    await expect(f.open({ selection }).step()).rejects.toThrow();
  await expect(f.open({ token: 'other-account' }).step()).rejects.toThrow();
  expect(f.calls).toHaveLength(before);
  f.session.versionSubject.id = crypto.randomUUID();
  await expect(host.step()).rejects.toThrow();
  expect(f.calls).toHaveLength(before + 1);
  expect(f.writes).toHaveLength(0);
});

test('only a newer provider value advances the selected measure and keeping a value survives timestamp churn', async () => {
  const f = setup('percent');
  const host = f.open();
  f.measure.amount = null;
  expect(await host.enroll(() => 'forward')).toMatchObject({ reviewRequired: true });
  expect(await host.step()).toMatchObject({ state: 'review' });
  await host.review(() => 'keep');
  f.move(230);
  expect(await host.step()).toMatchObject({ state: 'unchanged' });
  f.source.progress = 0.38768;
  f.move(240);
  const view = await host.agent.call('reader_sync_preview', {});
  expect(view).toMatchObject({ reason: 'ready', source: '38.77', saved: null });
  expect(f.writes).toHaveLength(0);
  expect(await host.agent.call('reader_sync_step', {})).toMatchObject({ state: 'recorded', revision: 2 });
  expect(f.writes[0]?.body).toEqual({ revision: 1, measureId: 'percent', amount: '38.77' });
  expect(await f.open().step()).toMatchObject({ state: 'unchanged' });
  expect(f.writes).toHaveLength(1);
  expect(JSON.stringify([view, f.store.load()])).not.toContain('private');
});

test('a stale or backwards source pauses the link and approval expires if either side moves', async () => {
  const f = setup();
  const host = f.open();
  await host.enroll(() => 'forward');
  f.source.currentTime++;
  expect((await host.preview()).reason).toBe('older_or_replaced_source');
  f.move(160);
  expect(await host.step()).toMatchObject({ state: 'review', preview: { reason: 'backwards' } });
  f.move(230);
  expect(await host.step()).toMatchObject({ state: 'review' });
  expect(
    await host.review(() => {
      f.session.revision++;
      return 'apply';
    }),
  ).toMatchObject({
    state: 'review',
    preview: { reason: 'session_changed' },
  });
  expect(
    await host.review(() => {
      f.move(150);
      return 'apply';
    }),
  ).toMatchObject({ state: 'review' });
  expect(f.writes).toHaveLength(0);
  expect(await host.review(() => 'apply')).toMatchObject({ state: 'recorded', amount: '150' });
  expect(f.writes[0]?.body.revision).toBe(2);
});

test('a lost response keeps one hidden command across restarts and never replays a changed proposal automatically', async () => {
  const f = setup();
  await f.open().enroll(() => 'review');
  f.move(240.9);
  expect(await f.open().step()).toMatchObject({ state: 'review', preview: { reason: 'manual' } });
  f.behavior.reply = () => {
    throw new Error('private transport detail');
  };
  const result = await f.open().review(() => 'apply');
  expect(result).toMatchObject({ state: 'pending', pending: { effect: 'unknown' } });
  const first = f.writes[0]!;
  expect(first.key).toMatch(/^"[0-9a-f-]{36}"$/);
  expect(JSON.stringify(result)).not.toContain(first.key!.slice(1, -1));
  expect(first.body).toEqual({ revision: 1, measureId: 'second', amount: '240' });
  f.elapsedBackoff();
  f.move(260);
  expect(await f.open().retry()).toMatchObject({ state: 'pending', preview: { reason: 'source_changed' } });
  expect(f.writes).toHaveLength(1);
  delete f.behavior.reply;
  expect(await f.open().review(() => 'retry')).toMatchObject({ state: 'recorded' });
  expect(f.writes).toEqual([first, first]);
  expect(await f.open().step()).toMatchObject({ state: 'review', preview: { source: '260' } });
});

test('a later revision resolves an uncertain write without asserting provenance or sending another command', async () => {
  const f = setup();
  await f.open().enroll(() => 'forward');
  f.move(250);
  f.behavior.reply = () => {
    f.measure.amount = '250';
    f.session.revision++;
    throw new Error();
  };
  expect(await f.open().step()).toMatchObject({ state: 'pending' });
  expect(await f.open().retry()).toEqual({ state: 'observed', amount: '250', revision: 2 });
  expect(f.writes).toHaveLength(1);
});

test('a definite native conflict requires review before any fresh key', async () => {
  const f = setup();
  await f.open().enroll(() => 'forward');
  f.move(251);
  f.behavior.reply = () =>
    json(409, {
      ...PROBLEMS.conflict,
      type: PROBLEM_TYPE_BASE + 'conflict',
      code: 'conflict',
      request_id: 'fixture',
      effect_status: 'not_applied',
    });
  expect(await f.open().step()).toMatchObject({ state: 'review', reason: 'conflict' });
  expect(await f.open().retry()).toMatchObject({ state: 'nothing_to_retry' });
  expect(await f.open().step()).toMatchObject({ state: 'review' });
  expect(f.writes).toHaveLength(1);
});

test('offline revocation defeats an outstanding enrollment and stops already-open agents before send', async () => {
  const enrolling = setup();
  await expect(
    enrolling.open().enroll(() => {
      revokeReaderSync(enrolling.store);
      return 'forward';
    }),
  ).rejects.toThrow();
  const f = setup();
  const host = f.open();
  await host.enroll(() => 'forward');
  f.move(300);
  f.behavior.afterRead = () => revokeReaderSync(f.store);
  await expect(host.step()).rejects.toThrow();
  await expect(f.open().preview()).rejects.toThrow();
  expect(f.writes).toHaveLength(0);
  expect(f.store.load().value).toEqual({ revoked: true, outstanding: false });
});

test('a token refresh cannot release a position after the owner has revoked the reader', async () => {
  const f = setup();
  await f.open().enroll(() => 'forward');
  let read = false;
  f.behavior.afterRead = () => {
    read = true;
  };
  const host = f.open({
    token: async () => {
      if (read) revokeReaderSync(f.store);
      return f.connection.token;
    },
  });
  await expect(host.agent.call('reader_sync_preview', {})).rejects.toThrow('Access changed');
  expect(f.store.load().value).toEqual({ revoked: true, outstanding: false });
});

test('revocation during a write remembers the outstanding effect and a late reply cannot revive consent', async () => {
  const f = setup();
  await f.open().enroll(() => 'forward');
  f.move(340);
  f.behavior.reply = () => {
    revokeReaderSync(f.store);
    f.session.revision++;
    f.measure.amount = '340';
    return Response.json({ progressSession: f.session });
  };
  await expect(f.open().step()).rejects.toThrow();
  expect(f.store.load().value).toEqual({ revoked: true, outstanding: true });
  await expect(f.open().retry()).rejects.toThrow();
  expect(f.writes).toHaveLength(1);
});

function calibre() {
  const f = setup('percent');
  const source: CalibreBinding = {
    kind: 'calibre',
    library: '/private/Reading Shelf',
    bookId: 42,
    bookUuid: crypto.randomUUID(),
    percentField: 'read_pct',
    updatedField: 'read_date',
  };
  const row = { id: 42, uuid: source.bookUuid, '*read_pct': 0, '*read_date': '2026-02-01T01:30:00.123456+01:30' };
  const selection = { ...f.selection, source };
  const options = { ...f.connection, selection, readCalibre: async () => JSON.stringify([row]) };
  return { ...f, options, row };
}

test('a paired calibre link stops during owner review and withholds the preview after a late connection switch', async () => {
  const f = calibre();
  const { personalSession, store, access } = f.paired;
  const { selection, readCalibre } = f.options;
  const host = createReaderSyncHost({
    personalSession,
    selection,
    readCalibre,
    store,
    access,
    observe(event) {
      if (event.phase === 'returned') personalSession.sessionId = crypto.randomUUID();
    },
  });
  await host.enroll(() => 'review');
  await expect(
    host.review(() => {
      personalSession.scopes = ['agent_progress:read'];
      return 'apply';
    }),
  ).rejects.toThrow();
  expect(f.writes).toHaveLength(0);
  expect(f.calls).toHaveLength(2);
  await expect(host.agent.call('reader_sync_preview', {})).rejects.toThrow('Access changed');
  expect(host.agent.tools).toHaveLength(0);
  await expect(host.preview()).rejects.toThrow();
});

test('withdrawal during a paired write leaves just the outstanding warning available to offline owner controls', async () => {
  const f = setup();
  const host = createReaderSyncHost(f.paired);
  await host.enroll(() => 'review');
  f.move(320);
  f.behavior.reply = () => {
    f.paired.personalSession.active = false;
    throw new Error('Lost reply');
  };
  await expect(host.review(() => 'apply')).rejects.toThrow();
  expect(f.writes).toHaveLength(1);
  await expect(host.status()).rejects.toThrow();
  const offline = inspectReaderSync(f.store);
  expect(offline.outstanding).toBe(true);
  expect(revokeReaderSync(f.store, offline.version)).toEqual({ state: 'revoked', outstanding: true });
  expect(f.store.load().value).toEqual({ revoked: true, outstanding: true });
});

test('calibre keeps zero and the original timestamp and retries only the same approved percent command', async () => {
  const f = calibre();
  f.measure.amount = '0';
  const host = createReaderSyncHost(f.options);
  expect(await host.enroll(() => 'forward')).toMatchObject({ reviewRequired: false });
  f.row['*read_pct'] = 12;
  f.row['*read_date'] = '2026-02-01T00:00:00.123Z';
  const view = await host.agent.call('reader_sync_preview', {});
  expect(view).toMatchObject({
    reason: 'older_or_replaced_source',
    updatedAt: Date.UTC(2026, 1, 1, 0, 0, 0, 123),
    previous: { source: '0' },
  });
  expect(JSON.stringify(view)).not.toContain(f.options.selection.source.library);
  f.row['*read_date'] = '2026-02-01T00:00:00.124000+00:00';
  f.behavior.reply = () => {
    throw new Error();
  };
  expect(await host.agent.call('reader_sync_step', {})).toMatchObject({ state: 'pending' });
  const original = f.writes[0]!;
  expect(original.body).toEqual({ revision: 1, measureId: 'percent', amount: '12' });
  delete f.behavior.reply;
  f.elapsedBackoff();
  const reopened = createReaderSyncHost(f.options);
  expect(await reopened.agent.call('reader_sync_retry', {})).toMatchObject({ state: 'recorded' });
  expect(f.writes).toEqual([original, original]);
  expect(f.calls.every((url) => url.startsWith(f.selection.origin + '/v1/progressSessions/'))).toBe(true);
});

test('a calibre link rejects a replaced item, remapping, provider mixing and private diagnostics', async () => {
  const f = calibre();
  const { selection } = f.options;
  const { source } = selection;
  const select = (change: Partial<CalibreBinding>) =>
    createReaderSyncHost({ ...f.options, selection: { ...selection, source: { ...source, ...change } } });
  expect(() => select({ percentField: source.updatedField })).toThrow();
  expect(() => select({ library: 'https://other.test' })).toThrow();
  expect(() => createReaderSyncHost({ ...f.options, selection: { ...selection, unit: 'second' } })).toThrow();
  const mixed = { ...f.options };
  Object.assign(mixed, { audiobookshelfToken: 'private' });
  expect(() => createReaderSyncHost(mixed)).toThrow();

  const host = createReaderSyncHost(f.options);
  await host.enroll(() => 'forward');
  const count = f.calls.length;
  for (const change of [{ library: '/other' }, { percentField: 'other' }, { updatedField: 'other' }])
    await expect(select(change).preview()).rejects.toThrow();
  expect(f.calls).toHaveLength(count);
  for (const change of [{ id: 43 }, { uuid: crypto.randomUUID() }, { title: 'private' }]) {
    const replaced = createReaderSyncHost({
      ...f.options,
      readCalibre: async () => JSON.stringify([{ ...f.row, ...change }]),
    });
    await expect(replaced.preview()).rejects.toThrow();
  }
  const failed = createReaderSyncHost({
    ...f.options,
    readCalibre: async (book) => {
      throw new Error(book.library);
    },
  });
  const error = await failed.agent.call('reader_sync_preview', {}).catch((cause: unknown) => cause);
  expect(error).toBeInstanceOf(Error);
  expect(String(error) + JSON.stringify(error)).not.toContain(source.library);
  expect(f.writes).toHaveLength(0);
});
