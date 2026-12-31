import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { rezicsAgent, type RezicsAgentOptions } from '@rezics/client/agent';
import { json } from './recording-client.ts';
import { agentToken } from './agent-token.ts';

const accountId = crypto.randomUUID();
const token = agentToken(accountId);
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
    token,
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
  expect(sent[0]!.headers.get('authorization')).toBe('Bearer ' + token);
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

const libraryWriter = { topics: ['library'], access: 'draft' } as const;
const withDiscard = { ...libraryWriter, allowDiscard: true };
const command = () => ({ key: crypto.randomUUID(), confirmed: true });

test('a progress retry keeps its exact zero and revision apart from later device edits and sparse changes', async () => {
  const sessionId = Bun.randomUUIDv7();
  const update = { ...command(), sessionId, revision: 3, change: { measureId: 'chapter', amount: '0' } };
  const receipt = {
    id: sessionId,
    subjectId: Bun.randomUUIDv7(),
    versionSubjectId: Bun.randomUUIDv7(),
    state: 'active',
    mode: 'scalar_amount',
    unit: 'volume',
    amount: '1',
    revision: 4,
    measures: [{ unit: 'chapter', total: null, amount: '0' }],
  };
  const current = { ...receipt, revision: 6, measures: [{ unit: 'chapter', total: null, amount: '8' }] };
  const change = { id: sessionId + ':4', revision: 4, intent: update.change, createdAt: '2026-01-01T00:00:00Z' };
  const changes = { changes: [change], next: first };
  const { agent, sent } = host(
    [
      json(503, {}),
      json(200, { progressSession: receipt }),
      json(200, { progressSession: current }),
      json(200, changes),
      json(200, { changes: [{ ...change, id: Bun.randomUUIDv7() + ':6', revision: 6 }], next: null }),
    ],
    libraryWriter,
  );
  await expect(
    agent.call('library_progress_record', { ...update, change: { ...update.change, clear: true } }),
  ).rejects.toThrow('Invalid arguments');
  await expect(agent.call('library_progress_clear', { ...update, clear: { all: true } })).rejects.toThrow('disabled');
  await expect(agent.call('library_progress_record', update)).rejects.toThrow();
  expect(sent).toHaveLength(1);
  expect(await agent.call('library_progress_record', update)).toEqual({ receipt, current, verification: 'changed' });
  for (const request of sent.slice(0, 2)) {
    expect(new URL(request.url).pathname).toBe('/v1/progressSessions/' + sessionId + ':record');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(update.key));
    expect(await request.json()).toEqual({ revision: 3, ...update.change });
  }
  const query = { sessionId, afterRevision: 2, limit: 1 };
  expect(await agent.call('library_progress_changes', query)).toEqual({ sessionId, ...changes });
  await expect(agent.call('library_progress_changes', { ...query, cursor: first })).rejects.toThrow('selection');
  expect(Object.fromEntries(new URL(sent[4]!.url).searchParams)).toEqual({
    cursor: first,
    limit: '1',
    afterRevision: '2',
  });
});

test('a failed read after a confirmed journal edit never invites a second write', async () => {
  const sessionId = Bun.randomUUIDv7();
  const fields = { finishDate: { year: 2020 }, assessment: { units: 0 } };
  const edit = { ...command(), sessionId, revision: 0, fields };
  const receipt = { sessionId, revision: 1, changed: true };
  const journal = {
    sessionId,
    revision: 1,
    startDate: null,
    finishDate: fields.finishDate,
    assessment: { meaningRevision: 1, units: 0 },
    reflection: null,
  };
  const { agent, sent } = host([json(200, { journal: receipt }), json(503, {}), json(200, { journal })], libraryWriter);
  await expect(agent.call('library_journal_update', { ...edit, fields: { assessment: null } })).rejects.toThrow(
    'Invalid arguments',
  );
  expect(await agent.call('library_journal_update', edit)).toMatchObject({
    receipt,
    verification: 'unavailable',
    recovery: { next: 'read_state', effect_status: 'applied' },
  });
  expect(await sent[0]!.json()).toEqual({ revision: 0, ...fields });
  expect(await agent.call('library_journal_get', { sessionId })).toEqual(journal);
  expect(sent.map((request) => request.method)).toEqual(['PATCH', 'GET', 'GET']);
});

test('a year-only diary bucket keeps repeated readings and releases the visit separately from page cursors', async () => {
  const occurrence = {
    id: Bun.randomUUIDv7(),
    subjectId: Bun.randomUUIDv7(),
    versionSubjectId: null,
    revision: 8,
    subject: null,
    versionSubject: null,
    state: 'completed',
    recordedStartedAt: '2026-02-07T14:00:00Z',
    recordedCompletedAt: '2026-02-07T15:00:00Z',
    reportedDates: { availability: 'available', revision: 2, startDate: null, finishDate: { year: 2023 } },
  };
  const prior = { ...occurrence, id: Bun.randomUUIDv7(), recordedStartedAt: '2025-02-07T14:00:00Z' };
  const visit = {
    order: 'recorded_started_desc_id_desc',
    continuation: 'stop',
    expiresAt: '2026-02-08T15:00:00Z',
    currentness: { state: 'snapshot', revision: '123' },
  };
  const selection = { year: 2023, month: 'unallocated', limit: 1 };
  const { agent, sent } = host(
    [
      json(200, { ...visit, occurrences: [occurrence], next: first }),
      json(200, { ...visit, occurrences: [prior], next: null }),
      json(200, { cancelled: true }),
    ],
    { topics: ['library'] },
  );
  expect(await agent.call('library_diary', { ...selection, startAt: occurrence.id })).toMatchObject({
    occurrences: [occurrence],
    next: first,
  });
  expect(await agent.call('library_diary', { ...selection, cursor: first })).toMatchObject({
    occurrences: [prior],
    next: null,
    ...visit,
  });
  expect(Object.fromEntries(new URL(sent[1]!.url).searchParams)).toEqual({
    cursor: first,
    year: '2023',
    month: 'unallocated',
    limit: '1',
  });
  expect(await agent.call('library_diary_cancel', { continuation: visit.continuation })).toEqual({ cancelled: true });
  expect(await sent[2]!.json()).toEqual({ continuation: 'stop' });
});

function chapter() {
  const text = 'x'.repeat(8191) + '📚';
  const snapshot = fromPlainText('Earlier block\n' + text);
  const blockId = String(snapshot.doc.content![1]!.attrs!.id);
  const bytes = Buffer.from(serializeDocument(snapshot));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const target = {
    catalogueId: Bun.randomUUIDv7(),
    documentId: Bun.randomUUIDv7(),
    revisionId: Bun.randomUUIDv7(),
    sha256,
  };
  const source = {
    catalogueId: target.catalogueId,
    publicationRevisionId: Bun.randomUUIDv7(),
    occurrenceId: Bun.randomUUIDv7(),
    targetDocumentId: target.documentId,
    targetRevisionId: target.revisionId,
    targetSha256: sha256,
    bodyLanguage: 'fr',
  };
  const document = {
    encoding: 'base64',
    canonicalBytes: bytes.toString('base64'),
    authorId: Bun.randomUUIDv7(),
    licence: 'CC-BY-4.0',
    sha256,
  };
  const metadata = {
    occurrenceId: source.occurrenceId,
    availability: 'available',
    parentId: null,
    kind: 'chapter',
    title: 'Le port',
    position: 1,
    target,
    bodyLanguage: 'fr',
  };
  const address = { ...source, documentPosition: { blockId, offset: 4 } };
  return { source, address, metadata, document };
}

test('a hosted save replay after a clear stays empty until a fresh confirmed save uses the observed fence', async () => {
  const { address, metadata } = chapter();
  const subjectId = Bun.randomUUIDv7();
  const save = { ...command(), subjectId, expectedRevision: '0', address };
  const receipt = { subjectId, address, revision: '1' };
  const changed = { state: 'saved', subjectId, revision: '9007199254740992', address, metadata };
  const empty = { state: 'none', subjectId, revision: '9007199254740993' };
  const restored = { subjectId, address, revision: '9007199254740994' };
  const { agent, sent } = host(
    [
      json(503, {}),
      json(200, changed),
      json(200, { subjectId, cleared: true }),
      json(200, empty),
      json(200, receipt),
      json(200, empty),
      json(409, {}),
      json(200, restored),
      json(200, { ...restored, state: 'saved', metadata }),
    ],
    withDiscard,
  );
  await expect(agent.call('library_hosted_save', save)).rejects.toThrow();
  expect(await agent.call('library_hosted_metadata', { subjectId })).toMatchObject({
    revision: changed.revision,
    address,
  });
  const clear = { ...command(), subjectId, expectedRevision: changed.revision };
  expect(await agent.call('library_hosted_clear', clear)).toMatchObject({ verification: 'current', current: empty });
  expect(await sent[2]!.json()).toEqual({ subjectId, expectedRevision: changed.revision });
  expect(await agent.call('library_hosted_save', save)).toEqual({ receipt, verification: 'changed', current: empty });
  for (const request of [sent[0]!, sent[4]!]) {
    expect(request.method).toBe('PUT');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(save.key));
    expect(await request.json()).toEqual({ subjectId, expectedRevision: '0', ...address });
  }
  // An earlier uncommitted edit receives a refusal. Never retry it with a newer guard.
  await expect(agent.call('library_hosted_save', { ...save, ...command() })).rejects.toThrow();
  expect(sent).toHaveLength(7);
  const restore = { ...save, ...command(), expectedRevision: empty.revision };
  expect(await agent.call('library_hosted_save', restore)).toMatchObject({
    verification: 'current',
    receipt: restored,
  });
  expect(sent[7]!.headers.get('idempotency-key')).toBe(JSON.stringify(restore.key));
  expect(await sent[7]!.json()).toEqual({ subjectId, expectedRevision: empty.revision, ...address });
});

test('a checkpoint restores only its verified block and withholds text on device changes or missing anchors', async () => {
  const { source, address, metadata, document } = chapter();
  const subjectId = Bun.randomUUIDv7();
  const input = { subjectId, expectedRevision: '7', address };
  const saved = { subjectId, revision: '7', state: 'saved', address, resume: { ...metadata, document } };
  const moved = { ...saved, revision: '8', address: { ...address, documentPosition: null } };
  const missing = { ...address, documentPosition: { blockId: 'missing', offset: 0 } };
  const { agent, sent } = host(
    [
      json(200, saved),
      json(200, saved),
      json(200, moved),
      json(200, { ...saved, address: missing }),
      json(200, { ...saved, resume: { ...saved.resume, availability: 'unavailable' } }),
    ],
    { topics: ['library'] },
  );
  const blockId = address.documentPosition.blockId;
  const next = { source, paragraph: 1, offset: 8191 };
  expect(await agent.call('library_hosted_resume', input)).toMatchObject({
    address,
    restoration: 'block',
    blocks: [{ blockId, offset: 0, text: 'x'.repeat(8191) }],
    next,
  });
  expect(await agent.call('library_hosted_resume', { ...input, position: next })).toMatchObject({
    blocks: [{ blockId, offset: 8191, text: '📚' }],
    next: null,
  });
  expect(await agent.call('library_hosted_resume', input)).toEqual({
    subjectId,
    state: 'changed',
    revision: '8',
    next: null,
  });
  expect(await agent.call('library_hosted_resume', { ...input, address: missing })).toMatchObject({
    restoration: 'block_unavailable',
    blocks: [],
    next: null,
  });
  const revoked = await agent.call('library_hosted_resume', input);
  expect(revoked).toEqual({
    address,
    state: 'saved',
    subjectId,
    revision: '7',
    next: null,
    metadata: { occurrenceId: source.occurrenceId, kind: 'chapter', availability: 'unavailable' },
  });
  expect(
    sent.every(({ method, url }) => method === 'GET' && new URL(url).pathname === '/v1/libraryHostedReading'),
  ).toBe(true);
});

test('a hosted chapter pins the publication, language, target kind, revision and actual bytes', async () => {
  const { source, metadata, document } = chapter();
  const { catalogueId, publicationRevisionId, occurrenceId, bodyLanguage, ...target } = source;
  const { target: pin, title, ...slot } = metadata;
  const occurrence = { ...slot, title, target: pin, selectedLanguage: bodyLanguage };
  const response = {
    catalogueId,
    revisionId: publicationRevisionId,
    kind: 'publication',
    occurrence,
    document,
    selectedLanguage: bodyLanguage,
  };
  const otherKind = {
    threadId: Bun.randomUUIDv7(),
    postId: pin.documentId,
    revisionId: pin.revisionId,
    sha256: pin.sha256,
  };
  const { agent, sent } = host(
    [
      json(200, response),
      json(200, { ...response, occurrence: { ...occurrence, target: otherKind } }),
      json(200, { ...response, selectedLanguage: 'en', occurrence: { ...occurrence, selectedLanguage: 'en' } }),
      json(200, {
        ...response,
        document: {
          ...document,
          canonicalBytes: Buffer.from(serializeDocument(fromPlainText('Changed'))).toString('base64'),
        },
      }),
    ],
    { topics: ['library'] },
  );
  expect(await agent.call('library_hosted_chapter', { source })).toMatchObject({
    source,
    title,
    availability: 'available',
  });
  const request = new URL(sent[0]!.url);
  expect(request.pathname).toBe('/v1/hostedCatalogues/' + catalogueId + '/occurrences/' + occurrenceId + '/body');
  expect(Object.fromEntries(request.searchParams)).toEqual({
    ...target,
    kind: 'publication',
    revisionId: publicationRevisionId,
    language: bodyLanguage,
  });
  for (let i = 0; i < 3; i++)
    await expect(agent.call('library_hosted_chapter', { source })).rejects.toThrow('selection');
  expect(sent).toHaveLength(4);
});

test('Copy selection advances through an empty window and a sparse edit never sends another holding’s facts', async () => {
  const subjectId = Bun.randomUUIDv7();
  const query = { subjectId, status: 'owned', location: null, limit: 2 };
  const copy = {
    id: Bun.randomUUIDv7(),
    subjectId,
    status: 'owned',
    kind: 'physical',
    revision: 4,
    location: null,
    purchase: 'other',
    note: 'private note',
    platformAccount: 'private account',
  };
  const other = { ...copy, id: Bun.randomUUIDv7() };
  const moved = { ...copy, revision: 5, location: 'Desk' };
  const { agent, sent } = host(
    [
      json(200, { copies: [], next: first }),
      json(200, { copies: [other, copy], next: null }),
      json(200, { copy: moved }),
      json(200, { copy: moved }),
    ],
    libraryWriter,
  );
  expect(await agent.call('library_copies', query)).toMatchObject({ copies: [], next: first });
  const inventory = await agent.call('library_copies', { ...query, cursor: first });
  expect(inventory).toMatchObject({ copies: [{ id: other.id }, { id: copy.id }], next: null });
  expect(JSON.stringify(inventory)).not.toContain('private');
  expect(Object.fromEntries(new URL(sent[1]!.url).searchParams)).toEqual({
    subjectId,
    status: 'owned',
    locationState: 'unassigned',
    limit: '2',
    cursor: first,
    view: 'FULL',
  });
  const target = { ...command(), copyId: copy.id, revision: 4 };
  await expect(agent.call('library_copy_update', { ...target, fields: { note: null } })).rejects.toThrow(
    'Invalid arguments',
  );
  const result = await agent.call('library_copy_update', { ...target, fields: { location: 'Desk' } });
  expect(result).toMatchObject({ verification: 'current', receipt: { copyId: copy.id, revision: 5 } });
  expect(JSON.stringify(result)).not.toContain('private');
  expect(new URL(sent[2]!.url).pathname).toBe('/v1/copies/' + copy.id);
  expect(await sent[2]!.json()).toEqual({ revision: 4, location: 'Desk' });
});

test('Copy deletion needs a discard grant and an exact retained deletion receipt for undo', async () => {
  const copyId = Bun.randomUUIDv7();
  const deletionId = Bun.randomUUIDv7();
  const remove = { ...command(), copyId, revision: 2 };
  const restored = { id: copyId, subjectId: Bun.randomUUIDv7(), revision: 4, kind: 'physical', status: 'owned' };
  const writer = host([], libraryWriter);
  await expect(writer.agent.call('library_copy_delete', remove)).rejects.toThrow('disabled');
  const deleted = { copyId, deletionId, revision: 3 };
  const { agent, sent } = host(
    [
      new Response(null, { status: 204 }),
      new Response(null, {
        status: 204,
        headers: { 'Library-Copy-Deletion-Id': deletionId, 'Library-Copy-Deletion-Revision': '3' },
      }),
      json(200, { copy: restored }),
      json(200, { copy: { ...restored, revision: 5, status: 'disposed' } }),
    ],
    withDiscard,
  );
  await expect(agent.call('library_copy_delete', remove)).rejects.toThrow('original key');
  expect(await agent.call('library_copy_delete', remove)).toEqual({ receipt: deleted });
  expect(sent[0]!.headers.get('idempotency-key')).toBe(sent[1]!.headers.get('idempotency-key'));
  expect(await agent.call('library_copy_restore', { ...command(), ...deleted })).toMatchObject({
    receipt: { copyId, revision: 4 },
    verification: 'changed',
    current: { revision: 5, status: 'disposed' },
  });
  expect(new URL(sent[2]!.url).pathname).toBe('/v1/copies/' + copyId + ':restore');
  expect(await sent[2]!.json()).toEqual({ deletionId, revision: 3 });
});

test('a hosted session start binds the edition and exact Post while a later progress read can withhold its link', async () => {
  const { source } = chapter();
  const { targetDocumentId, ...pin } = source;
  const hostedSource = { ...pin, targetPostId: targetDocumentId };
  const subjectId = Bun.randomUUIDv7();
  const versionSubjectId = Bun.randomUUIDv7();
  const body = { subjectId, versionSubjectId, mode: 'scalar_amount', unit: 'page', hostedSource };
  const session = {
    subjectId,
    versionSubjectId,
    id: Bun.randomUUIDv7(),
    revision: 1,
    state: 'active',
    mode: 'scalar_amount',
    unit: 'page',
    amount: null,
    total: null,
    completedUnitCount: 0,
    locator: null,
    position: null,
    completedAt: null,
    startedAt: '2026-01-01T00:00:00Z',
  };
  const { agent, sent } = host(
    [
      json(201, { progressSession: session }),
      json(200, { progressSession: session }),
      json(200, { progressSession: { ...session, hostedSource } }),
      json(200, { progressSession: session }),
    ],
    libraryWriter,
  );
  const start = { ...command(), ...body };
  await expect(
    agent.call('library_progress_start', { ...start, hostedSource: { ...hostedSource, targetDocumentId } }),
  ).rejects.toThrow('Invalid arguments');
  expect(await agent.call('library_progress_start', start)).toMatchObject({
    identityChanged: false,
    verification: 'current',
  });
  expect(await sent[0]!.json()).toEqual(body);
  const selection = { sessionId: session.id };
  expect(await agent.call('library_progress_get', selection)).toMatchObject({ ...session, hostedSource });
  expect(await agent.call('library_progress_get', selection)).toEqual({
    ...session,
    subject: null,
    versionSubject: null,
  });
  expect(Object.fromEntries(new URL(sent[3]!.url).searchParams)).toEqual({ view: 'FULL', presentation: 'FULL' });
  expect(sent).toHaveLength(4);
});

function passage() {
  const { source, address, metadata, document } = chapter();
  const { catalogueId, publicationRevisionId, bodyLanguage } = source;
  const book = { catalogueId, publicationRevisionId };
  const blockId = address.documentPosition.blockId;
  const bookmark = {
    id: Bun.randomUUIDv7(),
    name: 'My place',
    address: { ...source, documentPosition: { blockId, offset: 0 } },
  };
  const selection = { ...book, id: bookmark.id };
  const body = {
    catalogueId,
    revisionId: publicationRevisionId,
    kind: 'publication',
    document,
    occurrence: { ...metadata, selectedLanguage: bodyLanguage },
    selectedLanguage: bodyLanguage,
  };
  return { source, book, blockId, bookmark, selection, body, edition: { state: 'ready', rows: [bookmark] } };
}

test('a bookmark follows its own block and rechecks its exact publication on every window without sending private positions to Content', async () => {
  const { book, selection, source, blockId, body, edition } = passage();
  const missing = { state: 'ready', rows: [] };
  const { agent, sent } = host(
    [json(200, edition), json(200, body), json(200, edition), json(200, body), json(200, missing)],
    libraryWriter,
  );
  const open = 'library_hosted_bookmark_open';
  const firstWindow = (await agent.call(open, selection)) as { next: unknown };
  expect(firstWindow).toMatchObject({
    state: 'ready',
    source,
    documentPosition: { blockId, offset: 0 },
    blocks: [{ blockId, offset: 0, text: 'x'.repeat(8191) }],
  });
  const position = firstWindow.next;
  await expect(agent.call(open, { ...selection, id: Bun.randomUUIDv7(), position })).rejects.toThrow('bookmark');
  expect(sent).toHaveLength(2);
  expect(await agent.call(open, { ...selection, position })).toMatchObject({
    state: 'ready',
    blocks: [{ blockId, offset: 8191, text: '📚' }],
    next: null,
  });
  expect(await agent.call(open, { ...selection, position })).toEqual({ ...selection, state: 'missing', next: null });
  expect(sent.map((request) => request.method)).toEqual(['GET', 'GET', 'GET', 'GET', 'GET']);
  const { catalogueId, publicationRevisionId, occurrenceId, bodyLanguage, ...target } = source;
  for (const request of sent) {
    const url = new URL(request.url);
    if (url.pathname === '/v1/libraryPassageBookmarks') expect(Object.fromEntries(url.searchParams)).toEqual(book);
    else {
      expect(url.pathname).toContain(catalogueId);
      expect(url.pathname).toContain(occurrenceId);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        kind: 'publication',
        revisionId: publicationRevisionId,
        language: bodyLanguage,
        ...target,
      });
    }
  }
});

test('a withheld bookmark discloses no position and neither a new language nor a different digest can supply a continuation', async () => {
  const { selection, bookmark, source, body, edition } = passage();
  const withdrawn = { ...body, document: null, occurrence: { ...body.occurrence, availability: 'unavailable' } };
  const other = { ...bookmark, address: { ...bookmark.address, bodyLanguage: 'it' } };
  const changed = { ...bookmark, address: { ...bookmark.address, targetSha256: 'a'.repeat(64) } };
  const { agent, sent } = host(
    [
      json(200, edition),
      json(200, withdrawn),
      json(200, { state: 'ready', rows: [other] }),
      json(200, { state: 'ready', rows: [changed] }),
      json(200, edition),
      json(403, {}),
    ],
    libraryWriter,
  );
  const open = 'library_hosted_bookmark_open';
  expect(await agent.call(open, selection)).toEqual({ ...selection, state: 'withheld', next: null });
  const position = {
    source,
    paragraph: 1,
    offset: 8191,
    bookmarkId: selection.id,
    blockId: bookmark.address.documentPosition.blockId,
  };
  for (let i = 0; i < 2; i++)
    expect(await agent.call(open, { ...selection, position })).toEqual({ ...selection, state: 'changed', next: null });
  expect(sent).toHaveLength(4);
  await expect(agent.call(open, { ...selection, position })).rejects.toThrow();
  expect(sent).toHaveLength(6);
});

test('a reviewed bookmark retries its exact block start after a lost reply and never promises to rename a duplicate', async () => {
  const { source, blockId, bookmark, body, edition } = passage();
  const preview = 'library_hosted_bookmark_preview',
    save = 'library_hosted_bookmark_save';
  const input = { source, blockId, name: 'Second label' };
  const { agent, sent } = host(
    [
      json(200, body),
      json(200, { state: 'ready', rows: [] }),
      json(503, {}),
      json(200, { state: 'ready' }),
      json(200, edition),
      json(200, body),
      json(200, edition),
    ],
    libraryWriter,
  );
  await expect(agent.call(preview, { ...input, offset: 4 })).rejects.toThrow();
  const { command } = (await agent.call(preview, input)) as { command: { key: string; review: typeof input } };
  const approved = { ...command, confirmed: true };
  await expect(agent.call(save, { ...approved, review: { ...input, name: 'changed' } })).rejects.toThrow('reviewed');
  expect(sent).toHaveLength(2);
  await expect(agent.call(save, approved)).rejects.toThrow();
  const current = { id: bookmark.id, nameMatches: false };
  expect(await agent.call(save, approved)).toEqual({ receipt: { state: 'ready' }, verification: 'present', current });
  expect(await agent.call(preview, input)).toEqual({ state: 'already_saved', current, command: null });
  expect(sent.map((request) => request.method)).toEqual(['GET', 'GET', 'POST', 'POST', 'GET', 'GET', 'GET']);
  for (const request of sent.slice(2, 4)) {
    expect(new URL(request.url).pathname).toBe('/v1/libraryPassageBookmarks');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(command.key));
    expect(await request.json()).toEqual({ name: input.name, address: bookmark.address });
  }
});

test('a concurrent full release stops the bookmark command without removing or replacing anything', async () => {
  const { source, blockId, body } = passage();
  const { agent, sent } = host(
    [json(200, body), json(200, { state: 'ready', rows: [] }), json(200, { state: 'limit' })],
    withDiscard,
  );
  const { command } = (await agent.call('library_hosted_bookmark_preview', { source, blockId, name: 'Start' })) as {
    command: object;
  };
  expect(await agent.call('library_hosted_bookmark_save', { ...command, confirmed: true })).toEqual({
    receipt: { state: 'limit' },
    next: 'stop',
  });
  expect(sent.map((request) => request.method)).toEqual(['GET', 'GET', 'POST']);
});
