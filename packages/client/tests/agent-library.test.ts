import { expect, test } from 'bun:test';
import { rezicsAgent, type RezicsAgentOptions } from '@rezics/client/agent';
import { json } from './recording-client.ts';

const accountId = crypto.randomUUID();
const exporting = { topics: ['library'], access: 'draft', allowLibraryExport: true } as const;
const exportId = crypto.randomUUID();
const first = 'first/+?=%2F';
const capture = {
  exportId,
  privacy: 'private',
  fullExport: false,
  completeness: 'supported-native-facts',
  capturedAt: '2026-01-02T03:00:00Z',
  expiresAt: '2026-01-02T03:15:00Z',
  sections: ['labels'],
  omissions: { commerce: 'excluded' },
};
const collecting = { ...capture, state: 'collecting', first };

function host(replies: Response[], options: RezicsAgentOptions) {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    accountId,
    token: 'test-only',
    ...options,
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      return replies.shift()!;
    }) as typeof fetch,
  });
  return { agent, sent };
}

test('private Library requires explicit selection and export needs both host grants and confirmed commands', async () => {
  const unselected = host([], { access: 'publish', allowLibraryExport: true });
  await expect(unselected.agent.call('library_continue', {})).rejects.toThrow('disabled');
  await expect(unselected.agent.call('library_export_status', { exportId })).rejects.toThrow('disabled');
  for (const options of [
    { ...exporting, allowLibraryExport: false },
    { ...exporting, access: 'read' },
  ] as const) {
    const { agent } = host([], options);
    expect(agent.permissions.some(({ name }) => name.startsWith('library_export_'))).toBe(false);
    await expect(agent.call('library_export_page', { exportId, cursor: first })).rejects.toThrow('disabled');
  }
  const { agent, sent } = host([], exporting);
  await expect(agent.call('library_export_create', { key: crypto.randomUUID() })).rejects.toThrow('Invalid arguments');
  await expect(agent.call('library_export_cancel', { exportId })).rejects.toThrow('Invalid arguments');
  await expect(agent.call('library_continue', { accountId })).rejects.toThrow('Invalid arguments');
  await expect(agent.call('library_export_page', { exportId, cursor: first, path: '/' })).rejects.toThrow(
    'Invalid arguments',
  );
  expect(sent).toHaveLength(0);
});

test('private book reads, plan and queue edits and discards have independent grants and confirmations', async () => {
  const subjectId = crypto.randomUUID();
  const selection = { topics: ['library'] } as const;
  const command = { key: crypto.randomUUID(), revision: 1 };
  const member = { ...command, memberId: crypto.randomUUID(), confirmed: true };
  const plan = { ...command, subjectId, incarnationId: crypto.randomUUID() };
  const unselected = host([], { access: 'publish', allowDiscard: true });
  await expect(unselected.agent.call('library_books', { language: 'en' })).rejects.toThrow('disabled');
  const reader = host([], { ...selection, allowDiscard: true });
  await expect(reader.agent.call('library_books', { language: 'en', accountId })).rejects.toThrow('Invalid arguments');
  await expect(reader.agent.call('library_read_next_add', { ...command, subjectId, confirmed: true })).rejects.toThrow(
    'disabled',
  );
  await expect(reader.agent.call('library_book_plan_clear', { ...plan, confirmed: true })).rejects.toThrow('disabled');
  const writer = host([], { ...selection, access: 'draft' });
  await expect(writer.agent.call('library_read_next_move', { ...command, memberId: member.memberId })).rejects.toThrow(
    'Invalid arguments',
  );
  await expect(writer.agent.call('library_read_next_remove', { ...member, removeNoteConfirmed: true })).rejects.toThrow(
    'disabled',
  );
  const copy = { ...command, copyId: crypto.randomUUID(), confirmed: true };
  await expect(writer.agent.call('library_copy_purchase_clear', copy)).rejects.toThrow('disabled');
  await expect(writer.agent.call('library_copy_purchase', { ...copy, purchase: null })).rejects.toThrow(
    'Invalid arguments',
  );
  const discarder = host([], { ...selection, access: 'draft', allowDiscard: true });
  await expect(discarder.agent.call('library_read_next_remove', member)).rejects.toThrow('Invalid arguments');
  await expect(discarder.agent.call('library_book_plan_clear', plan)).rejects.toThrow('Invalid arguments');
  expect([...unselected.sent, ...reader.sent, ...writer.sent, ...discarder.sent]).toHaveLength(0);
});

test('the reviewed purchase answer changes one field and returns no Copy notes', async () => {
  const copyId = crypto.randomUUID();
  const key = crypto.randomUUID();
  const { agent, sent } = host([json(200, { copy: { id: copyId, revision: 5, purchase: 'other', note: 'private' } })], {
    topics: ['library'],
    access: 'draft',
  });
  expect(
    await agent.call('library_copy_purchase', { copyId, revision: 4, purchase: 'other', confirmed: true, key }),
  ).toEqual({ copyId, revision: 5, purchase: 'other' });
  expect(await sent[0]!.json()).toEqual({ revision: 4, purchase: 'other' });
  expect(sent[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(key));
});

test('a denied queue read keeps private error details inside the host and cannot imply an empty queue', async () => {
  const { agent, sent } = host([json(403, { detail: 'private explanation' })], { topics: ['library'] });
  await expect(agent.call('library_read_next', {})).rejects.toThrow('Check the host grant and current Library access.');
  expect(sent).toHaveLength(1);
  expect(sent[0]!.headers.get('authorization')).toBe('Bearer test-only');
  expect(new URL(sent[0]!.url).searchParams.get('curatorAccountId')).toBe(accountId);
});

test('Continue separates preparation from exhaustion and keeps the original session after a Subject merge', async () => {
  const query = { limit: 1, realmId: crypto.randomUUID() };
  const cursor = 'scan/+?=%2F';
  const label = { value: 'Estuary', language: 'en' };
  const row = {
    subjectId: crypto.randomUUID(),
    state: null,
    lastActivityAt: '2026-01-02T03:04:05.123456Z',
    activeProgressSession: {
      id: crypto.randomUUID(),
      subjectId: crypto.randomUUID(),
      versionSubjectId: crypto.randomUUID(),
      state: 'active',
      mode: 'scalar_amount',
      unit: 'page',
      amount: '12.50',
      total: null,
      locator: null,
      position: null,
      completedUnitCount: 0,
      revision: 2,
      startedAt: '2026-01-02T03:01:00Z',
      completedAt: null,
    },
  };
  const subject = { id: row.subjectId, label, description: { value: 'omit', language: 'en' } };
  const { agent, sent } = host(
    [
      json(202, { preparing: true }, { 'X-Rezics-Continue-Cursor': cursor, 'Retry-After': '7' }),
      json(200, { subjects: [{ ...row, subject }], next: 'more' }),
      json(200, { subjects: [], next: null }),
      json(202, { preparing: true }, { 'Retry-After': '1' }),
      json(200, {
        subjects: [{ ...row, subject: { ...subject, id: row.activeProgressSession.subjectId } }],
        next: null,
      }),
    ],
    { topics: ['library'] },
  );
  expect(await agent.call('library_continue', query)).toEqual({ preparing: true, cursor, retryAfterSeconds: 7 });
  expect(sent).toHaveLength(1);
  expect(await agent.call('library_continue', { ...query, cursor })).toEqual({
    subjects: [{ ...row, label }],
    next: 'more',
  });
  const url = new URL(sent[1]!.url);
  expect(url.pathname).toBe('/v1/libraryContinue');
  expect(Object.fromEntries(url.searchParams)).toEqual({ ...query, limit: '1', cursor, view: 'FULL' });
  expect(await agent.call('library_continue', { ...query, cursor: 'more' })).toEqual({ subjects: [], next: null });
  await expect(agent.call('library_continue', query)).rejects.toThrow('Incomplete Continue');
  await expect(agent.call('library_continue', query)).rejects.toThrow('Unexpected Continue Subject');
});

test('an uncertain capture reuses its key and an empty export page advances only on the next explicit call', async () => {
  const create = { key: crypto.randomUUID(), permissionConfirmed: true };
  const empty = { exportId, state: 'collecting', records: [], next: 'more', manifest: null };
  const record = { section: 'labels', label_id: crypto.randomUUID(), normalized_name: 'fiction' };
  const totals = { rows: 1, recordBytes: JSON.stringify(record).length };
  const manifest = { ...capture, ...totals, sectionTotals: { labels: totals } };
  const ready = { exportId, state: 'ready', records: [record], next: null, manifest };
  const cancelled = { ...capture, state: 'cancelled', first: null };
  const { agent, sent } = host(
    [
      json(503, {}),
      ...[collecting, empty, ready, { ...collecting, state: 'ready' }, cancelled].map((body) => Response.json(body)),
    ],
    exporting,
  );
  await expect(agent.call('library_export_create', create)).rejects.toThrow();
  expect(sent).toHaveLength(1);
  expect(await agent.call('library_export_create', create)).toEqual(collecting);
  for (const request of sent) {
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(create.key));
    expect(await request.text()).toBe('');
  }
  expect(await agent.call('library_export_page', { exportId, cursor: first })).toEqual(empty);
  expect(sent).toHaveLength(3);
  expect(new URL(sent[2]!.url).searchParams.get('cursor')).toBe(first);
  expect(await agent.call('library_export_page', { exportId, cursor: empty.next })).toEqual(ready);
  expect(await agent.call('library_export_status', { exportId })).toMatchObject({ exportId, first });
  expect(await agent.call('library_export_cancel', { exportId, cancelConfirmed: true })).toEqual(cancelled);
  const path = '/v1/libraryExports/' + exportId;
  expect(sent.map((request) => [request.method, new URL(request.url).pathname])).toEqual([
    ['POST', '/v1/libraryExports'],
    ['POST', '/v1/libraryExports'],
    ['GET', path + '/pages'],
    ['GET', path + '/pages'],
    ['GET', path],
    ['DELETE', path],
  ]);
  expect(sent[5]!.headers.has('idempotency-key')).toBe(false);
});

test('reject mismatched captures, foreign owner records and data attached to a stopped export', async () => {
  const other = crypto.randomUUID();
  const stopped = { exportId, state: 'stale', records: [], next: null, manifest: null };
  const ready = { ...stopped, state: 'ready', manifest: capture };
  const { agent } = host([Response.json({ ...collecting, exportId: other }), Response.json(stopped)], exporting);
  await expect(agent.call('library_export_status', { exportId })).rejects.toThrow('Invalid Library export');
  for (const page of [
    { ...ready, exportId: other },
    { ...ready, manifest: { ...capture, exportId: other } },
    { ...ready, records: [{ section: 'annotations', accountId: other }] },
    { ...stopped, records: [{ section: 'labels' }] },
  ]) {
    const invalid = host([Response.json(page)], exporting);
    await expect(invalid.agent.call('library_export_page', { exportId, cursor: first })).rejects.toThrow(
      'Invalid Library export',
    );
  }
  expect(await agent.call('library_export_page', { exportId, cursor: first })).toEqual(stopped);
});
