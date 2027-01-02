import { expect, setSystemTime, spyOn, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { rezicsAgent, type PersonalAgentSession } from '../src/agent/index.ts';
import * as hostedBook from '../src/hosted-book.ts';
import { json } from './recording-client.ts';
import { agentAccount, agentToken } from './agent-token.ts';

function routed() {
  const id = Bun.randomUUIDv7();
  return id.slice(0, 24) + 'b00c' + id.slice(28);
}
const host = { origin: 'https://kernel.test', ...agentAccount(routed()) };
const topics = ['studio'] as const;
const catalogueId = routed();
const documentId = routed();
const revisionId = routed();
const address = { catalogueId, documentId };
const metadata = { title: 'The gate', subjectIds: [routed()], licence: 'CC-BY-4.0' };

function transport(...responses: (Response | Error)[]) {
  const sent: Request[] = [];
  const fetch = (async (input, init) => {
    sent.push(new Request(input, init));
    const next = responses.shift();
    if (!next || next instanceof Error) throw next ?? new Error('Unexpected Studio request.');
    return next;
  }) as typeof globalThis.fetch;
  return {
    sent,
    fetch,
    agent: (access: 'read' | 'draft' | 'publish') => rezicsAgent({ ...host, topics, access, fetch }),
  };
}

function session(
  fetch: typeof globalThis.fetch,
  accountId: string,
  scopes: string[],
  only?: string,
): PersonalAgentSession {
  return {
    origin: host.origin,
    clientId: PERSONAL_AGENT_CLIENT_ID,
    sessionId: crypto.randomUUID(),
    accountId,
    expiresAt: Date.now() + 60_000,
    scopes,
    fetch,
    isActive: () => true,
    allows: (operation) => (!only || operation === only) && personalAgentAllows(scopes, operation),
  };
}

function saved(revisionId: string, ending: string, repeated = 'Wait.', count = 20) {
  let i = 0;
  const body = fromPlainText([...Array(count).fill(repeated), ending].join('\n'), 'blocks', () => 'p' + ++i);
  const sha256 = createHash('sha256').update(serializeDocument(body)).digest('hex');
  return {
    ...address,
    ...metadata,
    authorId: host.accountId,
    visibility: 'draft',
    revisionId,
    headRevisionId: revisionId,
    body,
    sha256,
  };
}

function evidence(...saves: ReturnType<typeof saved>[]) {
  return json(200, { items: saves.map(({ body: _body, ...selection }) => selection) });
}

test('a paired Studio reader can resume sparse chapter windows only on the requested structure', async () => {
  const selected = { catalogueId, revisionId, throughChapter: 212, search: 'Gate' };
  const page = { catalogueId, revisionId, chapterCount: 521, firstChapter: 133, lastChapter: 212, items: [] };
  const { sent, fetch } = transport(json(200, page), json(200, { ...page, revisionId: routed() }));
  const { call } = rezicsAgent({ topics, personalSession: session(fetch, host.accountId, ['agent_studio:read']) });
  await expect(call('studio_chapter_window', { ...selected, around: routed() })).rejects.toThrow();
  expect(await call('studio_chapter_window', selected)).toEqual(page);
  const url = new URL(sent[0]!.url);
  expect(url.pathname).toBe(`/v1/hostedCatalogues/${catalogueId}/outline/chapters`);
  expect(Object.fromEntries(url.searchParams)).toEqual({ revisionId, throughChapter: '212', search: 'Gate' });
  await expect(call('studio_chapter_window', selected)).rejects.toThrow('selection');
  expect(sent).toHaveLength(2);
});

test('only a selected author host can follow sparse inventory and read beyond the first window of an exact save', async () => {
  const cursor = 'withheld.20';
  const source = saved(revisionId, 'The last page.');
  const selected = { ...address, revisionId, sha256: source.sha256 };
  const current = { ...source, headRevisionId: routed() };
  const { sent, agent } = transport(
    json(200, { items: [], nextCursor: cursor }),
    json(200, { items: [{ ...selected, title: metadata.title, updatedAt: '2026-01-01T00:00:00Z' }], nextCursor: null }),
    json(200, source, { etag: JSON.stringify(revisionId) }),
    evidence(current),
    json(200, { ...source, revisionId: routed() }),
    json(200, { ...source, body: saved(revisionId, 'Another ending.').body }),
  );
  for (const disabled of [rezicsAgent({ ...host, access: 'publish' }), rezicsAgent({ origin: host.origin, topics })])
    await expect(disabled.call('studio_document', address)).rejects.toThrow('disabled');
  const reader = agent('read');
  await expect(reader.call('studio_edit', {})).rejects.toThrow('disabled');
  expect(await reader.call('studio_documents', { catalogueId })).toEqual({ items: [], nextCursor: cursor });
  expect(await reader.call('studio_documents', { catalogueId, cursor })).toMatchObject({ items: [selected] });
  expect(new URL(sent[1]!.url).searchParams.get('cursor')).toBe(cursor);
  const first = (await reader.call('studio_document', address)) as { visit: string };
  expect(first).toMatchObject({ nextBlock: 20, revisionId, visit: expect.any(String) });
  const next = { ...selected, visit: first.visit, fromBlock: 20 };
  await expect(reader.call('studio_document', { ...address, fromBlock: 20 })).rejects.toThrow();
  await expect(reader.call('studio_document', { ...selected, fromBlock: 20 })).rejects.toThrow('visit');
  await expect(agent('read').call('studio_document', next)).rejects.toThrow('visit');
  expect(await reader.call('studio_document', next)).toMatchObject({
    revisionId,
    headRevisionId: current.headRevisionId,
    blocks: [source.body.doc.content![20]],
    nextBlock: null,
  });
  const point = new URL(sent[3]!.url);
  expect(point.pathname).toBe('/v1/manuscripts/' + catalogueId + '/documents/' + documentId);
  expect(Object.fromEntries(point.searchParams)).toEqual({ view: 'review', revisionId });
  await expect(reader.call('studio_document', selected)).rejects.toThrow('selection');
  await expect(reader.call('studio_document', selected)).rejects.toThrow('selection');
  expect(sent).toHaveLength(6);
});

test('a one-request draft read returns its approved page without offering a reusable visit', async () => {
  const source = saved(revisionId, 'The last paragraph.');
  const { sent, fetch } = transport(json(200, source));
  const connection = session(fetch, host.accountId, ['agent_studio:read']);
  const client = rezicsAgent({
    topics,
    personalSession: { ...connection, allows: (id) => sent.length === 0 && connection.allows(id) },
  });
  const input = { ...address, revisionId };
  expect(await client.call('studio_document', input)).toMatchObject({
    blocks: source.body.doc.content!.slice(0, 20),
    nextBlock: 20,
    visit: null,
    continuation: expect.stringContaining('new connection'),
  });
  await expect(client.call('studio_document', input)).rejects.toThrow();
  expect(sent).toHaveLength(1);
});

test('a retained comparison pages one change index, refreshes both disclosures and stops on later revocation', async () => {
  const opening = { catalogueId, documentId: catalogueId };
  const after = { ...saved(routed(), 'Final.', 'Later.', 40), ...opening, accountLabel: 'Writer' };
  const before = { ...saved(revisionId, 'End.', 'Earlier.', 40), ...opening, headRevisionId: after.revisionId };
  const headRevisionId = routed();
  const earlier = { ...before, title: '', headRevisionId };
  const later = { ...after, accountLabel: 'Current name', headRevisionId };
  const pair = { ...opening, beforeRevisionId: revisionId, afterRevisionId: after.revisionId };
  const { sent, fetch } = transport(
    json(200, before),
    json(200, after),
    evidence(before, after),
    evidence(earlier, later),
    evidence(later),
    evidence(earlier, later),
    json(404, {
      ...PROBLEMS.not_found,
      code: 'not_found',
      type: PROBLEM_TYPE_BASE + 'not_found',
      effect_status: 'not_applied',
      request_id: crypto.randomUUID(),
    }),
  );
  const personalSession = session(fetch, host.accountId, ['agent_studio:read'], 'manuscript.get_document');
  const { call } = rezicsAgent({ topics, personalSession });
  const comparisons = spyOn(hostedBook, 'manuscriptBlockChanges');
  try {
    const first = (await call('studio_diff', pair)) as { visit: string };
    expect(first).toMatchObject({ edited: 41, nextOffset: 20, visit: expect.any(String) });
    const { visit } = first;
    const next = { ...pair, visit, offset: 20 };
    expect(await call('studio_diff', next)).toMatchObject({
      before: { title: '', headRevisionId },
      after: { byline: { label: 'Current name' }, headRevisionId },
      edited: 41,
      nextOffset: 40,
      visit,
    });
    const side = { ...opening, revisionId: after.revisionId, sha256: after.sha256, fromBlock: 40, visit };
    expect(await call('studio_document', side)).toMatchObject({ blocks: [after.body.doc.content![40]], visit });
    expect(await call('studio_diff', { ...next, offset: 40 })).toMatchObject({
      items: [{ before: { index: 40, text: 'End.' }, after: { index: 40, text: 'Final.' } }],
      nextOffset: null,
    });
    await expect(call('studio_diff', next)).rejects.toThrow();
    await expect(call('studio_document', side)).rejects.toThrow('visit');
    expect(comparisons).toHaveBeenCalledTimes(1);
    const both = { view: 'review', revisionId, compareRevisionId: after.revisionId };
    expect(sent.map((r) => Object.fromEntries(new URL(r.url).searchParams))).toEqual([
      { revisionId },
      { revisionId: after.revisionId },
      both,
      both,
      { view: 'review', revisionId: after.revisionId },
      both,
      both,
    ]);
  } finally {
    comparisons.mockRestore();
  }
});

test('an expired visit and a different digest cannot expose retained blocks or trigger an implicit full read', async () => {
  const save = saved(revisionId, 'Original.');
  const pin = { ...address, revisionId, sha256: save.sha256 };
  const { sent, fetch } = transport(
    json(200, save),
    evidence({ ...save, sha256: saved(revisionId, 'Different.').sha256 }),
    json(200, save),
    json(200, save),
  );
  const { call } = rezicsAgent({ ...host, topics, fetch, token: async () => agentToken(host.accountId) });
  const first = (await call('studio_document', pin)) as { visit: string };
  const next = { ...pin, fromBlock: 20, visit: first.visit };
  await expect(call('studio_document', next)).rejects.toThrow('selection');
  await expect(call('studio_document', next)).rejects.toThrow('visit');
  const restarted = (await call('studio_document', { ...next, visit: 'start' })) as { visit: string };
  expect(restarted).toMatchObject({ blocks: [save.body.doc.content![20]], visit: expect.any(String) });
  try {
    setSystemTime(new Date(Date.now() + 16 * 60_000));
    await expect(call('studio_document', { ...next, visit: restarted.visit })).rejects.toThrow('visit');
  } finally {
    setSystemTime();
  }
  const cli = rezicsAgent({ ...host, topics, fetch, dispatcherLifetime: 'call' });
  expect(await cli.call('studio_document', { ...next, visit: 'start' })).toMatchObject({
    blocks: [save.body.doc.content![20]],
    visit: null,
    continuation: expect.stringContaining('MCP'),
  });
  expect(sent).toHaveLength(4);
});

test('creating a Book and a private chapter never publishes or retries a stale full replacement', async () => {
  const body = fromPlainText('Opening.', 'blocks', () => 'paragraph-1');
  const sha256 = createHash('sha256').update(serializeDocument(body)).digest('hex');
  const opening = { catalogueId, documentId: catalogueId, revisionId: routed(), sha256 };
  const chapter = { ...address, revisionId, sha256 };
  const { sent, agent } = transport(
    new Error('Lost reply'),
    json(201, opening),
    json(201, chapter),
    json(412, {
      ...PROBLEMS.precondition_failed,
      code: 'precondition_failed',
      type: PROBLEM_TYPE_BASE + 'precondition_failed',
      effect_status: 'not_applied',
      request_id: crypto.randomUUID(),
    }),
  );
  const create = { key: crypto.randomUUID(), content: { ...metadata, text: 'Opening.' } };
  await expect(agent('draft').call('studio_create_book', create)).rejects.toThrow();
  const { call } = agent('draft');
  expect(await call('studio_create_book', create)).toEqual(opening);
  const content = { ...metadata, body };
  expect(await call('studio_create_chapter', { catalogueId, key: crypto.randomUUID(), content })).toEqual(chapter);
  await expect(
    call('studio_revise', {
      ...address,
      expectedRevisionId: revisionId,
      key: crypto.randomUUID(),
      replaceConfirmed: true,
      content: { ...content, title: 'Revised gate' },
    }),
  ).rejects.toThrow('precondition_failed');
  const books = host.origin + '/v1/manuscripts';
  expect(sent.map((request) => request.url)).toEqual([
    books,
    books,
    books + '/' + catalogueId + '/documents',
    books + '/' + catalogueId + '/documents/' + documentId,
  ]);
  for (const request of sent.slice(0, 3)) expect(await request.json()).toEqual(content);
  expect(sent[3]!.headers.get('if-match')).toBe(JSON.stringify(revisionId));
});

test('a private edit changes just the selected repeated paragraph and replays with the old validator after another save', async () => {
  const old = saved(revisionId, 'Wait.');
  const changed = saved(routed(), 'Go.');
  const receipt = { ...address, revisionId: changed.revisionId, sha256: changed.sha256 };
  const key = crypto.randomUUID();
  const edit = {
    ...address,
    expectedRevisionId: revisionId,
    sha256: old.sha256,
    key,
    changes: { paragraphs: [{ blockId: 'p21', before: 'Wait.', after: 'Go.' }] },
  };
  const previous = { ...old, headRevisionId: routed() };
  const { sent, agent } = transport(
    json(200, old),
    new Error('Lost reply'),
    json(200, previous),
    json(200, receipt),
    json(200, previous),
    json(200, changed),
    evidence({ ...previous, headRevisionId: changed.revisionId }, changed),
  );
  await expect(agent('draft').call('studio_edit', edit)).rejects.toThrow();
  expect(await agent('draft').call('studio_edit', edit)).toEqual(receipt);
  for (const request of [sent[1]!, sent[3]!]) {
    expect(request.method).toBe('PUT');
    expect(request.headers.get('if-match')).toBe(JSON.stringify(revisionId));
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(await request.json()).toEqual({ ...metadata, body: changed.body });
  }
  expect(
    await agent('read').call('studio_diff', {
      ...address,
      beforeRevisionId: revisionId,
      afterRevisionId: changed.revisionId,
    }),
  ).toMatchObject({
    added: 0,
    removed: 0,
    edited: 1,
    reordered: false,
    items: [{ before: { blockId: 'p21', text: 'Wait.' }, after: { blockId: 'p21', text: 'Go.' } }],
    nextOffset: null,
  });
  expect(sent.filter((req) => req.method !== 'GET')).toHaveLength(2);
});

test('opening publication needs its own approval and uses the selected opening validator even after a lost receipt', async () => {
  const opening = { ...saved(revisionId, 'Introduction.'), documentId: catalogueId, byline: null };
  const receipt = { catalogueId, documentId: catalogueId, revisionId: routed(), sha256: opening.sha256 };
  const input = {
    catalogueId,
    visibility: 'published',
    expectedRevisionId: revisionId,
    expectedPublishedRevisionId: null,
    sha256: opening.sha256,
    key: crypto.randomUUID(),
    permissionConfirmed: true,
  };
  const { sent, agent } = transport(
    json(200, opening),
    new Error('Lost acknowledgement'),
    json(200, {
      ...opening,
      visibility: 'published',
      headRevisionId: receipt.revisionId,
      publishedRevisionId: receipt.revisionId,
      openingChanged: false,
    }),
    json(200, receipt),
  );
  await expect(agent('draft').call('studio_opening_visibility', input)).rejects.toThrow('disabled');
  await expect(
    agent('publish').call('studio_opening_visibility', { ...input, permissionConfirmed: false }),
  ).rejects.toThrow();
  expect(sent).toHaveLength(0);
  await expect(agent('publish').call('studio_opening_visibility', input)).rejects.toThrow();
  expect(await agent('publish').call('studio_opening_visibility', input)).toEqual(receipt);
  for (const request of [sent[1]!, sent[3]!]) {
    expect(request.url).toBe(host.origin + '/v1/manuscripts/' + catalogueId + '/visibility');
    expect(request.headers.get('if-match')).toBe(JSON.stringify(revisionId));
    expect(await request.json()).toEqual({ visibility: 'published' });
  }
});

test('distinct placements of one document keep their own routed IDs and one move never replaces the outline', async () => {
  const target = { ...address, revisionId, sha256: 'a'.repeat(64) };
  const change = {
    catalogueId,
    title: 'Gate',
    placement: { kind: 'chapter', target },
    parentId: null,
    beforeOccurrenceId: null,
    expectedRevisionId: routed(),
    key: crypto.randomUUID(),
  };
  const first = { catalogueId, revisionId: routed() };
  const second = { catalogueId, revisionId: routed() };
  const { sent, agent } = transport(
    new Error('Lost reply'),
    json(200, first),
    json(200, second),
    json(200, { catalogueId, revisionId: routed() }),
  );
  const call = agent('draft').call;
  await expect(
    call('studio_insert', {
      ...change,
      placement: { ...change.placement, target: { ...target, catalogueId: routed() } },
    }),
  ).rejects.toThrow('selection');
  await expect(call('studio_insert', change)).rejects.toThrow();
  const a = (await call('studio_insert', change)) as { occurrenceId: string };
  const b = (await call('studio_insert', {
    ...change,
    expectedRevisionId: first.revisionId,
    key: crypto.randomUUID(),
  })) as { occurrenceId: string };
  expect(a.occurrenceId.slice(24, 28)).toBe(catalogueId.slice(24, 28));
  expect(a.occurrenceId).not.toBe(b.occurrenceId);
  expect(await sent[0]!.json()).toEqual(await sent[1]!.json());
  const move = {
    expectedRevisionId: second.revisionId,
    occurrenceId: b.occurrenceId,
    parentId: null,
    beforeOccurrenceId: a.occurrenceId,
  };
  await call('studio_move', { ...move, catalogueId, key: crypto.randomUUID() });
  expect(sent[3]!.url).toBe(host.origin + '/v1/hostedCatalogues/' + catalogueId + ':moveDraftPoint');
  expect(await sent[3]!.json()).toEqual(move);
  expect(sent).toHaveLength(4);
});

test('an assigned editor on another route can review just the title and recover a write-only approval', async () => {
  const accountId = catalogueId.slice(0, 24) + 'eda1' + catalogueId.slice(28);
  const etag = '"' + revisionId + '.' + 'a'.repeat(43) + '"';
  const before = { catalogueId, title: 'Over the river' };
  const exact = { catalogueId, etag, title: 'Across the river', key: crypto.randomUUID() };
  const receipt = { catalogueId, revisionId: routed() };
  const after = { catalogueId, title: 'A later draft' };
  const { sent, fetch } = transport(
    json(200, before, { etag }),
    new Error('Lost acknowledgement'),
    json(200, receipt),
    json(200, after, { etag: '"later"' }),
  );
  const reader = rezicsAgent({
    topics,
    personalSession: session(fetch, accountId, ['agent_studio:read'], 'manuscript.get_title'),
  });
  expect(await reader.call('rezics_capabilities', { operationId: 'manuscript.get_title' })).toMatchObject({
    tools: [{ name: 'studio_title', access: 'private', operations: ['manuscript.get_title'] }],
  });
  await expect(reader.call('studio_document', address)).rejects.toThrow('disabled');
  expect(await reader.call('studio_title', { catalogueId })).toEqual({ ...before, etag });
  const personalSession = session(fetch, accountId, ['agent_studio:write'], 'manuscript.edit_title');
  const { origin, sessionId, expiresAt } = personalSession;
  const policy = { origin, accountId, sessionId, expiresAt, rules: [{ tool: 'studio_edit_title', exact }] };
  const writer = () => rezicsAgent({ topics, personalSession, access: 'draft', host: { policy } });
  await expect(writer().call('studio_edit_title', { ...exact, title: 'Unapproved' })).rejects.toThrow('approval');
  await expect(writer().call('studio_edit_title', exact)).rejects.toThrow();
  expect(await writer().call('studio_edit_title', exact)).toEqual(receipt);
  expect(await reader.call('studio_title', { catalogueId })).toMatchObject(after);
  expect(sent.map((request) => request.method)).toEqual(['GET', 'PUT', 'PUT', 'GET']);
  for (const request of sent) {
    expect(request.url).toBe(host.origin + '/v1/manuscripts/' + catalogueId + '/title');
    if (request.method === 'GET') continue;
    expect(request.headers.get('if-match')).toBe(etag);
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(exact.key));
    expect(await request.json()).toEqual({ title: exact.title });
  }
});

test('a title read rejects unrelated private fields and a foreign receipt never confirms the edit', async () => {
  const input = { catalogueId, title: 'The river' };
  const etag = '"editor-interval"';
  const { sent, agent } = transport(
    json(200, { ...input, recipient: null }, { etag }),
    json(200, input, { etag: 'W/' + etag }),
    json(200, { catalogueId: routed(), revisionId }),
    json(404, {
      ...PROBLEMS.not_found,
      code: 'not_found',
      type: PROBLEM_TYPE_BASE + 'not_found',
      effect_status: 'not_applied',
      request_id: crypto.randomUUID(),
    }),
  );
  const { call } = agent('draft');
  await expect(call('studio_title', { catalogueId })).rejects.toThrow('selection');
  await expect(call('studio_title', { catalogueId })).rejects.toThrow('selection');
  const change = { ...input, etag, key: crypto.randomUUID() };
  await expect(call('studio_edit_title', { ...change, etag: '*' })).rejects.toThrow('Invalid arguments');
  await expect(call('studio_edit_title', change)).rejects.toThrow('receipt');
  // A revoked editor cannot use readback or another endpoint to settle that earlier uncertainty.
  await expect(call('studio_edit_title', change)).rejects.toThrow('earlier lost reply');
  expect(sent).toHaveLength(4);
});

test('discovery checks the published revision and preserves withheld wording without offering a consent change', async () => {
  const row = { catalogueId, revisionId, independent: true, enabled: true, title: null };
  const etag = '"decision"';
  const linked = { ...row, revisionId: routed(), independent: false, enabled: false, title: 'A public opening' };
  const { sent, fetch } = transport(
    json(200, row, { etag }),
    json(200, linked, { etag: '"new"' }),
    json(200, linked, { etag: '"new"' }),
  );
  const { call } = rezicsAgent({
    topics,
    access: 'publish',
    host: { authorize: () => true },
    personalSession: session(fetch, host.accountId, ['agent_studio:read', 'agent_studio:write']),
  });
  expect(await call('rezics_capabilities', { operationId: 'manuscript.set_discovery' })).toMatchObject({ tools: [] });
  expect(await call('studio_discovery', { catalogueId, revisionId })).toEqual({ ...row, etag });
  await expect(call('studio_discovery', { catalogueId, revisionId })).rejects.toThrow('selection');
  expect(await call('studio_discovery', { catalogueId })).toEqual({ ...linked, etag: '"new"' });
  expect(sent).toHaveLength(3);
  for (const request of sent) {
    expect(request.method).toBe('GET');
    expect(request.url).toBe(host.origin + '/v1/manuscripts/' + catalogueId + '/discovery');
  }
});

test('an assigned editor only sees valid adjacent pairs and reuses the exact opaque order validator', async () => {
  const first = { occurrenceId: routed(), ordinal: 42, title: 'Gate', canSwapNext: true };
  const second = { ...first, occurrenceId: routed(), ordinal: 43, canSwapNext: false };
  const page = { catalogueId, revisionId, items: [first, second], nextCursor: null };
  const etag = '"opaque-order.42"';
  const changed = { catalogueId, revisionId: routed() };
  const { sent, agent } = transport(
    json(200, { ...page, items: [first, { ...second, ordinal: 44 }] }, { etag }),
    json(200, page, { etag }),
    json(200, changed),
    json(
      200,
      {
        ...page,
        ...changed,
        items: [
          { ...first, occurrenceId: second.occurrenceId },
          { ...second, occurrenceId: first.occurrenceId },
        ],
      },
      { etag: '"opaque-order.43"' },
    ),
  );
  const { call } = agent('draft');
  await expect(call('studio_order', { catalogueId })).rejects.toThrow('selection');
  expect(await call('studio_order', { catalogueId })).toEqual({ ...page, etag });
  const pair = { firstOccurrenceId: first.occurrenceId, secondOccurrenceId: second.occurrenceId };
  expect(await call('studio_swap', { catalogueId, ...pair, etag, key: crypto.randomUUID() })).toEqual(changed);
  expect(sent[2]!.headers.get('if-match')).toBe(etag);
  expect(await sent[2]!.json()).toEqual(pair);
  expect(await call('studio_order', { catalogueId, focus: second.occurrenceId })).toMatchObject(changed);
  expect(new URL(sent[3]!.url).searchParams.get('focus')).toBe(second.occurrenceId);
  expect(sent.every((request) => new URL(request.url).pathname.endsWith('/order'))).toBe(true);
});

const stageId = routed();
const where = { catalogueId, stageId };
const selection = {
  ...where,
  sourceRevisionId: routed(),
  candidateGenerationId: routed(),
  expectedPublicationId: routed(),
};
const retained = {
  ...where,
  stage: {
    locator: where,
    state: 'sealed',
    mode: 'selection',
    expectedHeadRevisionId: selection.sourceRevisionId,
    sourceRevisionId: selection.sourceRevisionId,
    expectedPublicationId: selection.expectedPublicationId,
    inputVersion: '2',
    inputCount: '513',
    settledInputCount: '513',
    candidateCount: '513',
    sourceFrontier: '512',
    sourceExhausted: true,
    closureFrontier: '512',
    closureCheckedCount: '513',
    closureMissingCount: '0',
    failure: null,
  },
  candidate: {
    candidateId: routed(),
    generationId: selection.candidateGenerationId,
    afterSourceOrder: '512',
    placementCount: '513',
    chapterCount: '512',
    rootCount: '1',
    coverageComplete: true,
    sealed: true,
  },
  candidateReady: true,
};
const checking = {
  ...where,
  candidateGenerationId: selection.candidateGenerationId,
  passId: routed(),
  state: 'checking',
  checkedTargetCount: '0',
  totalTargetCount: '513',
  publicationId: null,
  restartRequired: false,
};
const ready = { ...checking, checkedTargetCount: '513', state: 'ready' };
const key = () => crypto.randomUUID();

test('a first release keeps the exact draft and null prior selection on recovery from a mismatched receipt', async () => {
  const intent = {
    catalogueId,
    key: key(),
    expectedRevisionId: selection.sourceRevisionId,
    expectedPublicationId: null,
    mode: 'whole',
  };
  const locator = { catalogueId, stageId: await hostedBook.hostedOccurrenceId(catalogueId, intent.key) };
  const stage = {
    ...retained.stage,
    locator,
    expectedPublicationId: null,
    mode: 'whole',
    state: 'building',
    inputVersion: '0',
    inputCount: '0',
    settledInputCount: '0',
    candidateCount: '0',
    sourceExhausted: false,
    sourceFrontier: '-1',
    closureFrontier: '-1',
    closureCheckedCount: '0',
  };
  const initial = { ...locator, stage, candidate: null, candidateReady: false };
  const { sent, agent } = transport(
    json(202, { ...initial, stage: { ...stage, expectedPublicationId: routed() } }),
    json(202, initial),
  );
  await expect(agent('draft').call('studio_release_prepare', intent)).rejects.toThrow('receipt');
  expect(await agent('draft').call('studio_release_prepare', intent)).toMatchObject({
    ...locator,
    next: 'advance',
    selection: null,
  });
  for (const request of sent) {
    expect(request.url).toBe(host.origin + '/v1/hostedCatalogues/' + catalogueId + ':prepareRelease');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(intent.key));
    expect(await request.json()).toEqual({
      stageId: locator.stageId,
      expectedRevisionId: selection.sourceRevisionId,
      expectedPublicationId: null,
      mode: 'whole',
    });
  }
});

test('a retained batch beyond the direct outline limit survives retry and source sealing does not imply readiness', async () => {
  const batch = { ...where, occurrenceIds: Array.from({ length: 513 }, routed), key: key() };
  const collecting = {
    ...where,
    stage: { ...retained.stage, state: 'collecting', inputVersion: '1', settledInputCount: '0', candidateCount: '0' },
    candidateReady: false,
    candidate: null,
  };
  const partial = {
    ...retained,
    candidateReady: false,
    candidate: {
      ...retained.candidate,
      placementCount: '20',
      chapterCount: '19',
      coverageComplete: false,
      sealed: false,
    },
  };
  const { sent, agent } = transport(
    new Error('Disconnected'),
    json(200, { ...collecting, batch: { firstInputPosition: '0', inputVersion: '1', itemCount: 513, replayed: true } }),
    json(200, { ...collecting, savedOccurrenceIds: [batch.occurrenceIds[0]!] }),
    json(200, { ...collecting, stage: { ...collecting.stage, state: 'building' } }),
    json(200, partial),
    json(200, { ...retained, candidateReady: false, candidate: { ...retained.candidate, sealed: false } }),
    json(200, retained),
    json(200, { ...collecting, stage: { ...collecting.stage, state: 'cancelled' } }),
  );
  const call = agent('draft').call;
  const duplicate = batch.occurrenceIds[0]!;
  await expect(call('studio_release_append', { ...batch, occurrenceIds: [duplicate, duplicate] })).rejects.toThrow();
  await expect(call('studio_release_append', batch)).rejects.toThrow();
  expect(await agent('draft').call('studio_release_append', batch)).toMatchObject({ batch: { itemCount: 513 } });
  expect(await sent[0]!.json()).toEqual(await sent[1]!.json());
  expect(sent[0]!.headers.get('idempotency-key')).toBe(JSON.stringify(batch.key));
  expect(sent[1]!.headers.get('idempotency-key')).toBe(JSON.stringify(batch.key));
  expect(
    await call('studio_release_progress', { ...where, checkOccurrenceIds: [duplicate], key: key() }),
  ).toMatchObject({ savedOccurrenceIds: [duplicate] });
  expect(await call('studio_release_freeze', { ...where, inputCount: '513', key: key() })).toMatchObject({
    next: 'advance',
  });
  expect(await sent[3]!.json()).toEqual({ expectedInputCount: '513' });
  expect(await call('studio_release_advance', { ...where, key: key() })).toMatchObject({
    selection: null,
    next: 'advance',
  });
  expect(await call('studio_release_progress', { ...where, key: key() })).toMatchObject({
    selection: null,
    next: 'seal',
  });
  expect(await call('studio_release_seal', { ...where, key: key() })).toMatchObject({ selection, next: 'review' });
  expect(await call('studio_release_cancel', { ...where, key: key(), cancelConfirmed: true })).toMatchObject({
    next: null,
  });
  expect(sent.map((req) => new URL(req.url).pathname.split(':').at(-1))).toEqual([
    'appendSelectionBatch',
    'appendSelectionBatch',
    'progress',
    'freezeSelection',
    'advance',
    'progress',
    'seal',
    'cancel',
  ]);
});

test('a sparse review pins the candidate before activation and the same two keys recover a lost publication', async () => {
  const cursor = 'next-delta';
  const part = { kind: 'part', title: 'Morning', ordinal: 1, parentId: null, parentTitle: null };
  const outline = [{ occurrenceId: routed(), unavailable: false, before: part, after: { ...part, ordinal: 0 } }];
  const reviewPage = { ...selection, outline, items: [], nextCursor: cursor };
  const after = { title: 'Gate', isDefault: true, target: { ...address, revisionId, sha256: 'c'.repeat(64) } };
  const change = { occurrenceId: routed(), language: 'fr', change: 'added', before: null, after };
  const last = { ...selection, outline: [], items: [change], nextCursor: null };
  const wrong = { ...retained, candidate: { ...retained.candidate, generationId: routed() } };
  const activated = { ...ready, state: 'activated', publicationId: routed() };
  const { sent, agent } = transport(
    json(200, reviewPage),
    json(200, { ...last, expectedPublicationId: null }),
    json(200, last),
    json(200, checking),
    json(200, ready),
    json(200, wrong),
    json(200, retained),
    new Error('Lost publication reply'),
    json(200, retained),
    json(200, activated),
  );
  const draft = agent('draft');
  expect(await draft.call('studio_release_review', selection)).toMatchObject({
    review: null,
    outline,
    nextCursor: cursor,
  });
  await expect(draft.call('studio_release_review', { ...selection, cursor })).rejects.toThrow('selection');
  const result = (await draft.call('studio_release_review', { ...selection, cursor })) as {
    review: Record<string, unknown>;
  };
  const { review } = result;
  expect(result).toMatchObject({ review: selection, items: [change] });
  expect(Object.fromEntries(new URL(sent[2]!.url).searchParams)).toEqual({
    cursor,
    candidateGenerationId: selection.candidateGenerationId,
    expectedPublicationId: selection.expectedPublicationId,
  });
  expect(await draft.call('studio_release_start_check', { review, key: key() })).toMatchObject({ next: 'check' });
  expect(await draft.call('studio_release_check', { review, key: key() })).toMatchObject({
    next: 'await_approval',
    publicationId: null,
  });
  const approve = { review, key: key(), permissionConfirmed: true };
  await expect(draft.call('studio_release_activate', approve)).rejects.toThrow('disabled');
  const publisher = agent('publish');
  await expect(publisher.call('studio_release_activate', { ...approve, permissionConfirmed: false })).rejects.toThrow();
  await expect(
    publisher.call('studio_release_activate', { ...approve, review: { ...review, stageId: routed() } }),
  ).rejects.toThrow('selection');
  expect(sent).toHaveLength(5);
  await expect(publisher.call('studio_release_activate', { ...approve, key: key() })).rejects.toThrow('selection');
  expect(sent).toHaveLength(6);
  await expect(publisher.call('studio_release_activate', approve)).rejects.toThrow();
  expect(await agent('publish').call('studio_release_activate', approve)).toMatchObject({
    ...activated,
    next: 'read_back',
  });
  const path = host.origin + '/v1/hostedCatalogues/' + catalogueId + '/publicationPreparations/' + stageId;
  expect(sent.slice(5).map((req) => req.url)).toEqual([
    path + ':progress',
    path + ':progress',
    path + ':activate',
    path + ':progress',
    path + ':activate',
  ]);
  const keys = sent.slice(6).map((req) => req.headers.get('idempotency-key'));
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).not.toBe(JSON.stringify(approve.key));
  expect(keys).toEqual([keys[0], JSON.stringify(approve.key), keys[0], JSON.stringify(approve.key)]);
  for (const request of sent.slice(3)) expect(await request.json()).toEqual({});
});
