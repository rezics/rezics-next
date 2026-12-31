import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { capacity, defaultView, emptyTable, type ResearchTable } from '@rezics/definitions/research-table';
import { fromPlainText, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { rezicsAgent, type PersonalAgentSession } from '../src/agent/index.ts';
import type {
  KnowledgeTableCreation,
  KnowledgeTableProposal,
  KnowledgeTableRevision,
  KnowledgeTableWindow,
} from '../src/agent/knowledge-table.ts';

const id = () => Bun.randomUUIDv7();
const accountId = id();
const tableId = id();
const versionId = id();
const name = 'Survey evidence';
const path = '/v1/accounts/' + accountId + '/knowledge/tables';
const noteRead = 'knowledge_document.private_read';
const read = 'knowledge_table.read';
const revise = 'knowledge_table.revise';

function personal(
  operations: string[],
  respond: (request: Request) => Response | Promise<Response>,
  owner = accountId,
) {
  const session: PersonalAgentSession = {
    accountId: owner,
    origin: 'https://kernel.test',
    clientId: 'fixture',
    sessionId: id(),
    expiresAt: Date.now() + 60000,
    scopes: [],
    isActive: () => true,
    allows: (operation) => operations.includes(operation),
    fetch: (async (input, init) => respond(new Request(input, init))) as typeof fetch,
  };
  return rezicsAgent({
    topics: ['knowledge'],
    personalSession: session,
    access: 'draft',
    host: { authorize: () => true },
  });
}

function savedNote(text: string | DocumentSnapshot, address = { notebookId: id(), documentId: id() }) {
  const body = typeof text === 'string' ? fromPlainText(text, 'blocks', () => 'rate') : text;
  const bytes = Buffer.from(serializeDocument(body));
  const point = { ...address, revisionId: id(), sha256: createHash('sha256').update(bytes).digest('hex') };
  const document = {
    ...point,
    canonicalBytes: bytes.toString('base64'),
    title: 'Rate estimate',
    references: [],
    placement: { placementId: id(), structureRevisionId: id() },
    publicationId: null,
  };
  return { point, document };
}
const { point: note, document: current } = savedNote('Corrected estimate of 2%');
const add = { title: 'Correction', finding: 'Use the corrected estimate.', note, blockId: 'rate' };

function snapshot(size = 13): ResearchTable {
  return {
    ...emptyTable,
    nextId: 1000,
    properties: [
      { key: 'p1', type: 'count', name: 'Visits' },
      { key: 'p2', type: 'choice', name: 'Confidence', options: ['Low', 'High'] },
    ],
    views: [{ name: 'Private saved view', view: { ...defaultView, board: true, group: 'p2', where: { p2: 'High' } } }],
    rows: Array.from({ length: size }, (_, i) => ({
      id: 20 + i,
      title: 'Same title',
      status: 'queue' as const,
      source: '',
      year: null,
      answers: { p1: 0 },
      finding: i === 12 ? 'Hidden unrelated finding' : '',
      ...(i === 12 && {
        reference: { notebookId: note.notebookId, target: { kind: 'document' as const, documentId: note.documentId } },
      }),
    })),
  };
}
function summary(table: ResearchTable) {
  const date = '2026-11-11T00:00:00.000Z';
  return { tableId, versionId, name, rowCount: table.rows.length, createdAt: date, savedAt: date };
}

test('follow same-name private tables and find missing slots past the first window without resolving stored links', async () => {
  const table = snapshot();
  const item = summary(table);
  const urls: URL[] = [];
  const agent = personal(['knowledge_table.list', read, revise], (request) => {
    const url = new URL(request.url);
    urls.push(url);
    if (url.pathname === path)
      return Response.json(
        url.searchParams.has('cursor')
          ? { items: [item], next: null }
          : { items: [{ ...item, tableId: id() }], next: 'page+2' },
      );
    return Response.json({ ...item, table });
  });
  const first = (await agent.call('knowledge_tables', {})) as { next: string };
  expect(await agent.call('knowledge_tables', { cursor: first.next })).toEqual({ items: [item], next: null });
  expect(Object.fromEntries(urls[1]!.searchParams)).toEqual({ cursor: 'page+2', limit: '20' });
  const page = (await agent.call('knowledge_table', {
    tableId,
    versionId,
    missing: 'reference',
    fields: ['p1'],
  })) as KnowledgeTableWindow;
  expect(page.matchCount).toBe(12);
  expect(page.rows).toHaveLength(10);
  expect(page.rows[0]).toEqual({
    id: 20,
    missing: ['source', 'finding', 'year', 'reference', 'p2'],
    values: { p1: 0 },
  });
  expect(JSON.stringify(page)).not.toContain('Same title');
  expect(await agent.call('knowledge_table', page.next)).toMatchObject({ rows: [{ id: 30 }, { id: 31 }], next: null });
  const hidden = await agent.call('knowledge_table', { tableId, versionId, recordIds: [32], fields: ['reference'] });
  expect(hidden).toMatchObject({ rows: [{ id: 32, values: { reference: table.rows[12]!.reference } }] });
  expect(JSON.stringify(hidden)).not.toContain('Hidden unrelated finding');
  item.versionId = id();
  await expect(agent.call('knowledge_table', page.next)).rejects.toThrow('changed');
  await expect(agent.call('knowledge_table_revise', {})).rejects.toThrow('disabled');
  expect(urls.slice(2).every((url) => url.pathname === path + '/' + tableId)).toBeTrue();
});

test('new tables bind private historical evidence to the current head, account, decision and original key', async () => {
  const old = savedNote('Initial estimate of 12%', { notebookId: note.notebookId, documentId: note.documentId });
  const earlier = { revisionId: old.point.revisionId, sha256: old.point.sha256 };
  const change: KnowledgeTableCreation = {
    name,
    properties: [{ key: 'p1', type: 'count', name: 'Visits' }],
    records: [{ ...add, earlier, finding: 'Initial estimate before correction', answers: { p1: 0 } }],
  };
  let head = current;
  let reads = 0;
  const writes: Request[] = [];
  const receipt = { tableId, versionId };
  const connect = (owner = accountId) =>
    personal(
      [noteRead, 'knowledge_table.create'],
      (request) => {
        if (request.method === 'GET') {
          ++reads;
          const selection = new URL(request.url).searchParams.get('revisionId');
          return Response.json({ document: selection === earlier.revisionId ? old.document : head });
        }
        writes.push(request);
        return Response.json(writes.length === 1 ? { tableId } : receipt);
      },
      owner,
    );
  const agent = connect();
  await expect(
    agent.call('knowledge_table_prepare_create', {
      name,
      records: [{ ...add, blockId: 'invented' }],
    }),
  ).rejects.toThrow('passage');
  // A separator added between two whitespace runs must not turn a spoiler into visible evidence.
  const bodyWithSpoiler = structuredClone(fromPlainText('Rate', 'blocks', () => 'rate'));
  bodyWithSpoiler.doc.content![0]!.content = [
    { type: 'text', text: ' ' },
    { type: 'text', text: 'Private', marks: [{ type: 'spoiler' }] },
    { type: 'text', text: ' ' },
  ];
  const concealed = savedNote(bodyWithSpoiler, { notebookId: note.notebookId, documentId: note.documentId });
  head = concealed.document;
  await expect(
    agent.call('knowledge_table_prepare_create', {
      name,
      records: [{ ...add, note: concealed.point }],
    }),
  ).rejects.toThrow('visible text');
  head = current;
  const { action } = (await agent.call('knowledge_table_prepare_create', change)) as KnowledgeTableProposal;
  expect(action.input.review.evidence[0]?.excerpt).toBe('Initial estimate of 12%');
  expect(writes).toHaveLength(0);
  const approved = { ...action.input, permissionConfirmed: true };
  const before = reads;
  await expect(agent.call(action.tool, action.input)).rejects.toThrow('arguments');
  await expect(connect(id()).call(action.tool, approved)).rejects.toThrow('reviewed change');
  await expect(agent.call(action.tool, { ...approved, key: id() })).rejects.toThrow('reviewed change');
  await expect(
    agent.call(action.tool, { ...approved, change: { ...change, name: 'Other destination' } }),
  ).rejects.toThrow('reviewed change');
  expect(reads).toBe(before);
  head = { ...current, revisionId: id() };
  await expect(agent.call(action.tool, approved)).rejects.toThrow('picked note changed');
  expect(writes).toHaveLength(0);
  head = current;
  await expect(agent.call(action.tool, approved)).rejects.toThrow('receipt');
  expect(await connect().call(action.tool, approved)).toMatchObject({
    receipt,
    recordIds: [1],
    open: '/knowledge?view=table',
    tableSuffix: tableId.slice(-8),
  });
  expect(writes).toHaveLength(2);
  for (const request of writes) {
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe(path);
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(approved.key));
  }
  const body = await writes[0]!.json();
  expect(await writes[1]!.json()).toEqual(body);
  expect(body).toMatchObject({
    name,
    table: {
      nextId: 2,
      rows: [
        {
          id: 1,
          answers: { p1: 0 },
          reference: {
            notebookId: note.notebookId,
            target: {
              kind: 'revision',
              documentId: note.documentId,
              blockId: 'rate',
              ...earlier,
            },
          },
        },
      ],
    },
  });
  expect(JSON.stringify(body)).not.toContain('Initial estimate of 12%');
});

test('a lost reply replays the exact protected table once without rebasing on an unrelated later edit', async () => {
  const original = snapshot();
  let table = original;
  let version = versionId;
  const receipt = { tableId, versionId: id() };
  const writes: { key: string | null; expectedVersionId: string; table: ResearchTable }[] = [];
  const connect = () =>
    personal([read, noteRead, revise], async (request) => {
      if (request.method === 'GET')
        return new URL(request.url).pathname === path + '/' + tableId
          ? Response.json({ ...summary(table), versionId: version, table })
          : Response.json({ document: current });
      const body = (await request.json()) as { expectedVersionId: string; table: ResearchTable };
      writes.push({ key: request.headers.get('idempotency-key'), ...body });
      if (writes.length === 1) {
        table = body.table;
        version = receipt.versionId;
        throw new Error('Lost reply after committing');
      }
      return Response.json(receipt);
    });
  const change: KnowledgeTableRevision = {
    tableId,
    expectedVersionId: versionId,
    records: [{ recordId: 31, note, finding: 'Observed', answers: { p2: 'High' } }, add],
  };
  const agent = connect();
  const prepared = (await agent.call('knowledge_table_prepare_revision', change)) as KnowledgeTableProposal;
  expect(prepared.action.input.review.recordIds).toEqual([31, 1000]);
  expect(prepared.action.input.review.repeated).toHaveLength(2);
  expect(JSON.stringify(prepared)).not.toContain('Hidden unrelated finding');
  expect(JSON.stringify(prepared)).not.toContain('Private saved view');
  const { tool, input } = prepared.action;
  const approved = { ...input, permissionConfirmed: true, repeatConfirmed: true };
  await expect(agent.call(tool, { ...input, permissionConfirmed: true })).rejects.toThrow('repeatConfirmed');
  await expect(agent.call(tool, { ...approved, table: emptyTable })).rejects.toThrow();
  expect(writes).toHaveLength(0);
  await expect(agent.call(tool, approved)).rejects.toThrow('original key');
  expect(await connect().call(tool, approved)).toMatchObject({ receipt, recordIds: [31, 1000] });
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual(writes[0]);
  expect(writes[1]).toMatchObject({ key: JSON.stringify(input.key), expectedVersionId: versionId });
  expect(table.nextId).toBe(1001);
  expect(table.properties).toEqual(original.properties);
  expect(table.views).toEqual(original.views);
  expect(table.rows[0]).toMatchObject({ id: 1000, title: add.title });
  expect(table.rows[12]).toMatchObject({ id: 31, finding: 'Observed', answers: { p1: 0, p2: 'High' } });
  expect(table.rows.slice(1).filter(({ id }) => id !== 31)).toEqual(original.rows.filter(({ id }) => id !== 31));
  table.rows[2]!.source = 'Later edit elsewhere';
  version = id();
  await expect(connect().call(tool, approved)).rejects.toThrow('Reconcile');
  expect(writes).toHaveLength(2);
});

test('at capacity a blank still admits a finding, while an overwrite or a live retarget fails before any note read', async () => {
  const table = snapshot(capacity);
  let reads = 0;
  const agent = personal([read, noteRead], (request) => {
    if (new URL(request.url).pathname === path + '/' + tableId) return Response.json({ ...summary(table), table });
    ++reads;
    return Response.json({ document: current });
  });
  const prepare = (records: KnowledgeTableRevision['records']) =>
    agent.call('knowledge_table_prepare_revision', {
      tableId,
      expectedVersionId: versionId,
      records,
    });
  await expect(prepare([add])).rejects.toThrow('enough');
  await expect(prepare([{ recordId: 219, note, answers: { p1: 1 } }])).rejects.toThrow('already has an answer');
  await expect(prepare([{ recordId: 32, note, year: 2026 }])).rejects.toThrow('original reference');
  await expect(prepare([{ recordId: 219, note, answers: { p2: 'Unknown' } }])).rejects.toThrow('property');
  expect(reads).toBe(0);
  expect(await prepare([{ recordId: 219, note, finding: 'Selected last record' }])).toMatchObject({
    resultingCount: capacity,
    remaining: 0,
    effects: [{ recordId: 219 }],
  });
  expect(reads).toBe(1);
});
