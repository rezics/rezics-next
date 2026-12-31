import { afterAll, beforeAll, expect, test } from 'bun:test';
import pg from 'pg';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { settleChangePage, type ProjectionPage } from '../../src/events/change-page.ts';
import {
  isProjectionCommandDeclined,
  isUnconfirmedCommandCommit,
  runProjectionReservation,
} from '../../src/command/command.ts';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { startRelays } from '../../src/events/relays.ts';
import { startRelationService } from '../../src/worker-relations.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import { createRealAccess } from './real-access.ts';
import { newId, routeOf, partitionOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { applyRelationProjection, linkProjection, LINKS_CONSUMER } from '../../src/semantic/links.ts';
import { LINKS_CHANGED } from '../../src/semantic/events.ts';
import type { RelationSourceEvent } from '../../src/semantic/relation-publication.ts';
import { initialLink, initialLinkDependency } from '../../src/semantic/initial-link-page.ts';
import { confirmInitialDependencies } from '../../src/semantic/subject-page-publication-store.ts';
import { createSubjectPagePublicationRelay } from '../../src/semantic/subject-page-publication-relay.ts';
import { createRelationDestinations } from '../../src/semantic/relation-destinations.ts';
import { labelOrderKey } from '../../src/semantic/link-keys.ts';
import { linksCaughtUp } from '../../src/semantic/link-freshness.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';
import { capture, openGrowthDatabase } from '../support/growth.ts';
import { explainPlanEntries, walkPlanTree } from '../support/growth-plan-walk.ts';
import { captureUnforcedIndexes } from './planner-fixtures.ts';
import { key, semanticRequests } from './support/http.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const growth = await openGrowthDatabase(databaseUrl);
const pool = growth.pool;
const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const relays = startRelays(pool, [linkProjection(pool)], { intervalMs: 50 });
afterAll(async () => {
  await relays.stop();
  await growth.close();
  await admin.end();
});

const accounts = {
  editor: '019a1b2c-3d4e-7f00-8a00-ed170e000001',
  acceptor: '019a1b2c-3d4e-7f00-8a00-acce97000002',
};
const actions = ['subject:create', 'subject:read', 'statement:propose', 'context:accept', 'context:adopt'];
const realAccess = await createRealAccess(admin, accounts, actions);
beforeAll(async () => {
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', 'subject:create');
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', 'statement:propose');
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'acceptor', 'context:accept');
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'acceptor', 'context:adopt');
  expect(await bootstrapRelease(pool, bundledRelease)).toBe(bundledDigest);
});

const tokens: KeyRing = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(3)]]) };
const kernel = createKernel({
  pool,
  access: realAccess.access,
  tokens,
  routeKey: new Uint8Array(32).fill(4),
  writeRate: realAccess.writeRate,
});

const sessions: Record<string, string> = {};
const call = semanticRequests(kernel, accounts, realAccess, sessions);
const statement = (property: string, content: unknown) => ({
  property: { id: property },
  value: { type: 'value', content },
});
const reference = { parts: [statement('schema:url', 'https://www.aozora.gr.jp/cards/000148/card773.html')] };
async function created(body: unknown, target = kernel): Promise<Record<string, any>> {
  const answer = await call('POST', '/v1/subjects', { token: 'editor', key: key(), body, kernel: target });
  expect(answer.response.status).toBe(201);
  return answer.body.subject;
}
const work = (title: string, statements: Record<string, unknown> = {}) =>
  created({ type: 'schema:Book', labels: { en: title }, statements });
const edition = (title: string, workId: string, statements: Record<string, unknown> = {}) =>
  created({
    type: 'bf:Instance',
    labels: { en: title },
    statements: { 'schema:exampleOfWork': [statement('schema:exampleOfWork', workId)], ...statements },
  });
const summaryOf = (source: Record<string, any>) => ({
  id: source.id,
  type: source.type,
  types: [source.type, ...bundledRelease.types[source.type]!.bases],
  label: { value: source.labels.en, language: 'en' },
  creativeWork:
    bundledRelease.types[source.type]!.bases.includes('schema:CreativeWork') || source.type === 'schema:CreativeWork',
  cover: null,
});
const linkOf = (source: Record<string, any>, property: string, includeLabels = true) => ({
  subject: source.id as string,
  property,
  statement: source.statements[property][0].id as string,
  ...(includeLabels
    ? {
        type: source.type as string,
        label: source.labels.en as string,
        summary: summaryOf(source),
      }
    : {}),
});
const fresh = (caught_up: boolean) => ({ consistency: 'eventual', target_seconds: 10, caught_up });
async function links(id: string, persona?: string, query = '') {
  const answer = await call('GET', `/v1/subjects/${id}/links${query}`, persona ? { token: persona } : {});
  expect(answer.response.status).toBe(200);
  return answer.body;
}
async function inbound(id: string) {
  const { rows } = await admin.query(
    `SELECT route, property, source_subject_id, statement_id, present FROM semantic.inbound_link
     WHERE subject_id = $1 ORDER BY property, source_subject_id, statement_id`,
    [id],
  );
  return rows;
}

test('an item-valued statement becomes an incoming link in the target partition only after the projection applies it', async () => {
  const kokoro = await work('Kokoro');
  await relays.pause();
  try {
    const penguin = await edition('Kokoro, Penguin Classics', kokoro.id);
    const link = linkOf(penguin, 'schema:exampleOfWork');
    expect(await inbound(kokoro.id)).toEqual([]);
    expect(await links(kokoro.id)).toEqual({ links: [], freshness: fresh(true), next: null });
    const started = performance.now();
    const stale = await captureUnforcedIndexes(
      growth,
      'stale links freshness check',
      1,
      () => links(kokoro.id, 'editor'),
      {
        'core.consumer_checkpoint': ['consumer_checkpoint_pkey', 'consumer_checkpoint_consumer_idx'],
      },
    );
    expect(performance.now() - started).toBeLessThan(3_000);
    expect(stale).toEqual({ links: [], freshness: fresh(false), next: null });
    relays.resume();
    const caughtUp = await captureUnforcedIndexes(
      growth,
      'fresh incoming link checkpoint and pending-merge probes',
      1,
      () => linksCaughtUp(pool, [], kokoro.id, undefined, [penguin.id]),
      {},
    );
    expect(caughtUp).toBe(true);
    const current = await links(kokoro.id, 'editor');
    expect(current).toEqual({ links: [link], freshness: fresh(true), next: null });
    expect(await inbound(kokoro.id)).toEqual([
      {
        route: routeOf(kokoro.id),
        property: 'schema:exampleOfWork',
        source_subject_id: penguin.id,
        statement_id: link.statement,
        present: true,
      },
    ]);
    expect(await inbound(penguin.id)).toEqual([]);
  } finally {
    relays.resume();
  }
});

test('a stale links read leaves at least half of the request deadline to authorization and the read', async () => {
  const boundedKernel = createKernel({
    pool,
    access: realAccess.access,
    tokens,
    routeKey: new Uint8Array(32).fill(4),
    writeRate: realAccess.writeRate,
    requestDeadlineMs: 2_000,
  });
  await relays.pause();
  try {
    const kokoro = await created({ type: 'schema:Book', labels: { en: 'Kokoro' } }, boundedKernel);
    await created(
      {
        type: 'bf:Instance',
        labels: { en: 'Kokoro, Penguin Classics' },
        statements: { 'schema:exampleOfWork': [statement('schema:exampleOfWork', kokoro.id)] },
      },
      boundedKernel,
    );
    const started = performance.now();
    const stale = await call('GET', `/v1/subjects/${kokoro.id}/links`, {
      token: 'editor',
      kernel: boundedKernel,
    });
    const elapsed = performance.now() - started;
    expect(stale.response.status).toBe(200);
    expect(stale.body).toEqual({ links: [], freshness: fresh(false), next: null });
    expect(elapsed).toBeLessThan(1_500);
  } finally {
    relays.resume();
  }
});

test('a Global adoption is scoped to the target slot and replaying the whole log keeps both links', async () => {
  const kokoro = await work('Kokoro');
  const botchan = await work('Botchan');
  const penguin = await edition('Kokoro, Penguin Classics', kokoro.id);
  const original = linkOf(penguin, 'schema:exampleOfWork');
  expect((await links(kokoro.id, 'editor')).links).toEqual([original]);
  const proposal = await call('POST', `/v1/subjects/${penguin.id}/candidates`, {
    token: 'editor',
    key: key(),
    body: { statement: { ...statement('schema:exampleOfWork', botchan.id), references: [reference] } },
  });
  expect(proposal.response.status).toBe(201);
  const candidate = proposal.body.candidate as string;
  expect(await links(botchan.id, 'editor')).toEqual({ links: [], freshness: fresh(true), next: null });
  const accepted = await call('POST', `/v1/subjects/${penguin.id}/candidates/${candidate}:accept`, {
    token: 'acceptor',
    key: key(),
    body: { context: GLOBAL_CONTEXT, expected_head: null },
  });
  expect(accepted.response.status).toBe(200);
  expect((await links(kokoro.id, 'acceptor')).links).toEqual([original]);
  const adopted = await call('POST', `/v1/subjects/${penguin.id}:adopt`, {
    token: 'acceptor',
    key: key(),
    body: {
      context: GLOBAL_CONTEXT,
      property: 'schema:exampleOfWork',
      target: botchan.id,
      mode: 'replace',
      selection: [{ candidate, rank: 'normal' }],
      expected_head: null,
    },
  });
  expect(adopted.response.status).toBe(200);
  const moved = { ...original, statement: candidate };
  expect(await links(kokoro.id, 'acceptor')).toEqual({ links: [original], freshness: fresh(true), next: null });
  expect(await links(botchan.id, 'acceptor')).toEqual({ links: [moved], freshness: fresh(true), next: null });
  await relays.pause();
  await admin.query("UPDATE core.consumer_checkpoint SET epoch = NULL, position = 0 WHERE consumer = 'semantic_links'");
  relays.resume();
  expect(await links(botchan.id, 'acceptor')).toEqual({ links: [moved], freshness: fresh(true), next: null });
  expect(await links(kokoro.id, 'acceptor')).toEqual({ links: [original], freshness: fresh(true), next: null });
  expect((await inbound(kokoro.id)).map((row) => [row.statement_id, row.present])).toEqual([
    [original.statement, true],
  ]);
  expect((await inbound(botchan.id)).map((row) => [row.statement_id, row.present])).toEqual([[candidate, true]]);
});

test('a Work receiver visit includes backdated Editions, freezes its suffix and rejects a different viewer', async () => {
  const target = await work('A saved Work');
  await edition('Already present', target.id);
  const query = (mark: string) => `?property=schema%3AexampleOfWork&limit=1&arrivals=${mark}`;
  const read = (mark: string) => links(target.id, 'editor', query(mark));
  const opening = await read('start');
  expect(opening).toEqual({ links: [], next: null, freshness: fresh(true), arrivalCheckpoint: expect.stringMatching(/^a_/) });
  const firstEdition = await edition('Undated', target.id);
  // Close the first receiver installation before offering an earlier display key.
  await links(target.id, 'editor');
  const secondEdition = await edition('Backdated', target.id, {
    'schema:datePublished': [
      statement('schema:datePublished', {
        time: '+1901-01-01T00:00:00Z',
        precision: 11,
        calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
      }),
    ],
  });
  const first = await read(opening.arrivalCheckpoint);
  expect(first.next).toMatch(/^p_/);
  expect(first.arrivalCheckpoint).toBe(first.next);
  expect(first.arrivalReplay).toMatch(/^p_/);
  expect(first.links).toMatchObject([linkOf(firstEdition, 'schema:exampleOfWork')]);
  const later = await edition('Installed during the visit', target.id);
  const replay = await read(first.arrivalReplay);
  expect(replay.links).toEqual(first.links);
  expect(replay.arrivalReplay).not.toBe(first.arrivalReplay);
  const second = await read(replay.next);
  expect(second.next).toBeNull();
  expect(second.links).toMatchObject([linkOf(secondEdition, 'schema:exampleOfWork')]);
  const renewed = await read(second.arrivalReplay);
  expect(renewed.links).toEqual(second.links);
  expect(renewed.next).toBeNull();
  expect(renewed.arrivalCheckpoint).toBe(second.arrivalCheckpoint);
  expect(renewed.arrivalReplay).not.toBe(second.arrivalReplay);
  expect((await read(first.next)).arrivalCheckpoint).toBe(second.arrivalCheckpoint);
  const third = await read(second.arrivalCheckpoint);
  expect(third.links).toMatchObject([linkOf(later, 'schema:exampleOfWork')]);
  expect(await read(third.arrivalCheckpoint)).toMatchObject({
    arrivalCheckpoint: third.arrivalCheckpoint,
    next: null,
    links: [],
  });
  const path = `/v1/subjects/${target.id}/links${query(third.arrivalCheckpoint)}`;
  expect((await call('GET', path)).response.status).toBe(401);
  expect((await call('GET', path, { token: 'acceptor' })).response.status).toBe(400);
  expect((await call('GET', path + '&type=bf%3AInstance', { token: 'editor' })).response.status).toBe(400);
});

test('links are filtered by property and paged in declared order', async () => {
  const soseki = await created({ type: 'schema:Person', labels: { en: 'Natsume Sōseki' } });
  const baseline = await links(soseki.id, 'editor', '?property=schema%3Aauthor&arrivals=start');
  const books: Record<string, any>[] = [];
  for (const title of ['Kokoro', 'Botchan', 'Sanshirō']) {
    books.push(await work(title, { 'schema:author': [statement('schema:author', soseki.id)] }));
  }
  const translated = await edition('Kokoro, translated', books[0]!.id, {
    'schema:translator': [statement('schema:translator', soseki.id)],
  });
  const authored = books
    .map((book) => linkOf(book, 'schema:author', true))
    .sort((a, b) => (a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : 0));
  const translation = linkOf(translated, 'schema:translator', true);
  const arrivals = await links(soseki.id, 'editor', `?property=schema%3Aauthor&arrivals=${baseline.arrivalCheckpoint}`);
  expect(arrivals.next).toBeNull();
  expect(arrivals.links.map((row: { subject: string }) => row.subject).sort()).toEqual(authored.map((row) => row.subject));
  expect(await links(soseki.id, 'editor')).toEqual({
    links: [...authored, translation],
    freshness: fresh(true),
    next: null,
  });
  const credit = (source: Record<string, any>, property: string) => ({
    ...linkOf(source, property),
    assertion: source.statements[property][0],
    related: { [soseki.id]: summaryOf(soseki) },
    creditSlot: { property, target: soseki.id },
  });
  const authorCredits = authored.map(({ subject }) =>
    credit(
      books.find(({ id }) => id === subject)!,
      'schema:author',
    ),
  );
  const first = await links(soseki.id, 'editor', '?property=schema%3Aauthor&limit=2');
  expect(first).toEqual({
    links: authorCredits.slice(0, 2),
    freshness: fresh(true),
    next: expect.any(String),
  });
  const cursor = encodeURIComponent(first.next);
  expect(await links(soseki.id, 'editor', `?property=schema%3Aauthor&limit=2&cursor=${cursor}`)).toEqual({
    links: authorCredits.slice(2),
    freshness: fresh(true),
    next: null,
  });
  expect(await links(soseki.id, 'editor', '?property=schema%3Atranslator')).toEqual({
    links: [credit(translated, 'schema:translator')],
    freshness: fresh(true),
    next: null,
  });
  expect((await links(books[0]!.id, 'editor')).links).toEqual([linkOf(translated, 'schema:exampleOfWork')]);
  for (const query of [
    `?property=schema%3Atranslator&cursor=${cursor}`,
    `?cursor=${cursor}`,
    '?cursor=forged',
    '?limit=0',
    '?limit=101',
    '?property=schema%3AnotAProperty',
  ]) {
    const answer = await call('GET', `/v1/subjects/${soseki.id}/links${query}`);
    expect([query, answer.response.status]).toEqual([query, 400]);
  }
});

test('unknown and malformed subjects have the same links 404', async () => {
  const unknown = await call('GET', `/v1/subjects/${newId(1234)}/links`);
  const malformed = await call('GET', '/v1/subjects/not-an-id/links');
  for (const answer of [unknown, malformed]) {
    expect([answer.response.status, answer.body.code]).toEqual([404, 'not_found']);
  }
  const { request_id: _unknown, ...a } = unknown.body;
  const { request_id: _malformed, ...b } = malformed.body;
  expect(a).toEqual(b);
});

test('the kernel contract documents the links read', () => {
  const operation = committedOpenApi().paths['/v1/subjects/{id}/links']!.get!;
  expect(operation.operationId).toBe('subject.links');
  expect(Object.keys(operation.responses!)).toEqual(expect.arrayContaining(['200', '400', '401', '404', '503']));
});

test('command-created community suppressions preserve forward and inverse page continuations', async () => {
  const pageActions = [...actions, 'context:create'];
  const pageAccess = await createRealAccess(admin, { editor: newId(30_000) }, pageActions);
  for (const action of pageActions) {
    await pageAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', action);
  }
  const pageKernel = createKernel({
    pool,
    access: pageAccess.access,
    writeRate: pageAccess.writeRate,
    tokens,
    routeKey: new Uint8Array(32).fill(4),
  });
  let session: string | null = null;
  const request = async (method: string, path: string, body?: unknown) => {
    const response = await pageKernel.handle(
      new Request(`http://kernel.test${path}`, {
        method,
        headers: {
          authorization: `Bearer ${pageAccess.bearer('editor')}`,
          ...(session ? { 'rezics-session-token': session } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json', 'idempotency-key': key() }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    session = response.headers.get('rezics-session-token') ?? session;
    const result = (await response.json()) as any;
    expect({ method, path, status: response.status, code: result.code }).toEqual({
      method,
      path,
      status: method === 'POST' && !path.endsWith(':adopt') ? 201 : 200,
      code: undefined,
    });
    return result;
  };
  const create = async (item: unknown) => {
    const subject = (await request('POST', '/v1/subjects', item)).subject;
    await pageAccess.grant({ route: routeOf(subject.id)!, id: subject.id }, 'editor', 'subject:read');
    return subject;
  };
  const context = (await request('POST', '/v1/contexts', { labels: { en: 'Page seek Context' } })).context.id;
  const people = [];
  for (const name of ['A', 'B', 'C']) {
    people.push(await create({ type: 'schema:Person', labels: { en: name } }));
  }
  const book = await create({
    type: 'schema:Book',
    labels: { en: 'Page seek book' },
    statements: { 'schema:author': people.map((person) => statement('schema:author', person.id)) },
  });
  const others = [];
  for (const name of ['Other A', 'Other B']) {
    others.push(
      await create({
        type: 'schema:Book',
        labels: { en: name },
        statements: { 'schema:author': [statement('schema:author', people[0].id)] },
      }),
    );
  }
  await request('POST', `/v1/subjects/${book.id}:adopt`, {
    context,
    property: 'schema:author',
    target: people[0].id,
    mode: 'suppress',
    selection: [],
    expected_head: null,
  });
  const base = `property=schema%3Aauthor&context=${context}&limit=1`;
  const forward = `/v1/subjects/${book.id}/relations`;
  const first = await request('GET', `${forward}?${base}`);
  expect(first.relations.map((row: any) => row.target)).toEqual([people[1].id]);
  expect(first.next).toEqual(expect.any(String));
  const last = await request('GET', `${forward}?${base}&cursor=${encodeURIComponent(first.next)}`);
  expect(last.relations.map((row: any) => row.target)).toEqual([people[2].id]);
  expect(last.next).toBeNull();
  const inverse = `/v1/subjects/${people[0].id}/links`;
  const incoming = await request('GET', `${inverse}?${base}`);
  expect(incoming.next).toEqual(expect.any(String));
  const incomingLast = await request('GET', `${inverse}?${base}&cursor=${encodeURIComponent(incoming.next)}`);
  expect(incomingLast.next).toBeNull();
  expect([...incoming.links, ...incomingLast.links].map((row: any) => row.subject)).toEqual(
    others.map((subject) => subject.id).sort(),
  );
  const globalForward = await request('GET', `${forward}?property=schema%3Aauthor`);
  expect(globalForward.relations.map((row: any) => row.target)).toEqual(people.map((person) => person.id));
  const globalInverse = await request('GET', `${inverse}?property=schema%3Aauthor`);
  expect(globalInverse.links.map((row: any) => row.subject)).toEqual(
    [book, ...others].map((subject) => subject.id).sort(),
  );
});

test('a private holder binds the complete original, rejects late roles and survives a lost commit reply', async () => {
  await relays.pause();
  try {
    await realAccess.renew('editor');
    const labels = { en: 'Private holder target' };
    const target = (await created({ type: 'skos:Concept', labels })).id as string;
    let home: number | undefined;
    for (let attempt = 0; attempt < 8; attempt++) {
      const book = await work('Private holder', {
        'schema:keywords': [statement('schema:keywords', target)],
        'schema:wordCount': [statement('schema:wordCount', { amount: '+19000', unit: '1' })],
      });
      const source = partitionOf(routeOf(book.id)!);
      if (source === partitionOf(routeOf(target)!)) continue;
      const cut = await admin.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [source]);
      if (cut.rows[0].position === '1') {
        home = source;
        break;
      }
    }
    if (home === undefined) throw new Error('Expected an independent initial source');
    const partition = home;
    await admin.query(
      'INSERT INTO core.consumer_checkpoint(partition_no,consumer) VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [partition, LINKS_CONSUMER],
    );
    const origin = await readCommittedProjectionEnvelope(pool, { partition, epoch: 1, position: 1n }, 3, 'projector');
    const link = origin && initialLink([origin]);
    if (!link) throw new Error('Missing real initial holder');
    const payload = {
      epoch: 1,
      position: '1',
      events: link.origin.events.map(({ id, type, data }) => ({ id, type, data })),
      order: labelOrderKey(labels),
      type: 'skos:Concept',
    };
    for (const change of ['epoch', 'event', 'data']) {
      const stale = structuredClone(payload);
      if (change === 'epoch') stale.epoch++;
      if (change === 'event') stale.events[2]!.id = newId(link.route);
      if (change === 'data') {
        const data = stale.events[1]!.data as { changes: { order_key: string }[] };
        data.changes[0]!.order_key += 'stale';
      }
      const error = await runProjectionReservation(pool, {
        partition,
        operation: 'semantic_initial_holder',
        payload: stale,
      }).catch((e) => e);
      expect(isProjectionCommandDeclined(error)).toBe(true);
    }

    for (const refusal of ['role', 'seal']) {
      const client = await admin.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const tx = newId(link.route);
        await client.query('SELECT semantic.install_initial_holder($1,1,1,$2,$3)', [partition, tx, payload]);
        if (refusal === 'role') {
          await client.query(
            `INSERT INTO semantic.erasure_source_role(partition_no,transaction_id,account_id,role)
             VALUES ($1,$2,$3,'operator')`,
            [partition, tx, accounts.editor],
          );
        } else {
          await client.query(
            `INSERT INTO semantic.erasure_source_seal(partition_no,account_id,version,at)
             VALUES($1,'00000000-0000-8000-8000-000000000001',1,now())`,
            [partition],
          );
        }
        await expect(client.query('SET CONSTRAINTS semantic.confirm_initial_holder IMMEDIATE')).rejects.toThrow(
          refusal === 'role' ? 'Unproven private holder' : 'Semantic erased Source role admission is sealed',
        );
      } finally {
        try {
          await client.query('ROLLBACK');
        } finally {
          client.release();
        }
      }
    }
    const installed = async () =>
      (
        await admin.query(
          `SELECT l.recorded_transaction_id AS tx, l.order_key, n.value::int AS members,
        l.erasure_roles AS roles,
        EXISTS (SELECT FROM semantic.erasure_locator a WHERE (a.partition_no,a.store,a.record_key)=($1,'outbound_link',l.erasure_key)) AS located,
        EXISTS (SELECT FROM semantic.erasure_source_commit c WHERE (c.partition_no,c.transaction_id)=($1,l.recorded_transaction_id)) AS native,
        EXISTS (SELECT FROM editorial.write_basis b WHERE (b.partition_no,b.transaction_id)=($1,l.recorded_transaction_id)) AS authored
       FROM semantic.outbound_link l JOIN semantic.outbound_link_count n USING(route,subject_id,property,filter_value)
       WHERE l.route=$2 AND l.subject_id=$3 AND l.present`,
          [partition, link.route, link.subject],
        )
      ).rows;
    expect(await installed()).toEqual([]);
    let attempted = 0;
    const error = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _args, dispatch) {
          const result = await dispatch();
          if (sql.includes('semantic.install_initial_holder(')) attempted++;
          if (attempted && sql === 'COMMIT') throw new Error('Lost initial holder commit response');
          return result;
        },
      },
      () => linkProjection(pool).run(partition),
    ).catch((e) => e);
    expect(attempted).toBe(1);
    expect(isUnconfirmedCommandCommit(error)).toBe(true);
    const rows = await installed();
    expect(rows).toEqual([
      {
        tx: expect.any(String),
        order_key: payload.order,
        members: 1,
        roles: [],
        located: false,
        native: false,
        authored: false,
      },
    ]);
    expect(await inbound(target)).toEqual([]);
    const receipt = await admin.query(
      `SELECT d.receiver_position, d.receiver_transaction_id AS tx, d.holder_through::int AS observed, h.position::int AS head, p.position::int AS checkpoint
       FROM semantic.ordinary_link_delivery d JOIN core.partition h USING (partition_no)
       JOIN core.consumer_checkpoint p USING (partition_no)
       JOIN semantic.erasure_source_commit c ON (c.partition_no,c.epoch,c.position,c.transaction_id)=(d.partition_no,d.origin_epoch,d.origin_position,d.holder_original_v1)
       WHERE d.partition_no=$1 AND d.envelope_id=$2 AND p.consumer=$3`,
      [partition, link.eventId, LINKS_CONSUMER],
    );
    expect(receipt.rows).toEqual([{ receiver_position: null, tx: rows[0].tx, observed: 1, head: 1, checkpoint: 0 }]);
    expect((await linkProjection(pool).run(partition)).status).toBe('read');
    expect(await installed()).toEqual(rows);
    expect(await inbound(target)).toHaveLength(1);
    expect(
      (await admin.query('SELECT FROM semantic.ordinary_link_delivery WHERE partition_no=$1', [partition])).rows,
    ).toEqual([]);
    const replay = await runProjectionReservation(pool, {
      partition,
      operation: 'semantic_initial_holder',
      payload,
    }).catch((e) => e);
    expect(isProjectionCommandDeclined(replay)).toBe(true);
    expect(await installed()).toEqual(rows);
  } finally {
    relays.resume();
  }
}, 60_000);

test('ordinary installation catches a first rename and restoration replaces a nonzero hidden key', async () => {
  await relays.pause();
  try {
    await realAccess.renew('editor');
    const tag = await call('POST', '/v1/subjects', {
      token: 'editor', key: key(), body: { type: 'skos:Concept', labels: { en: 'Before installation' } },
    });
    const target = tag.body.subject.id as string;
    const receiver = partitionOf(routeOf(target)!);
    const other = await created({ type: 'skos:Concept', labels: { en: 'Other keyword' } });
    const createHolder = () => work('Two keywords', {
      'schema:keywords': [target, other.id].map((id) => statement('schema:keywords', id)),
    });
    let holder = await createHolder();
    for (let i = 0; i < 3 && partitionOf(routeOf(holder.id)!) === receiver; i++) holder = await createHolder();
    expect(partitionOf(routeOf(holder.id)!)).not.toBe(receiver);
    const partition = partitionOf(routeOf(holder.id)!);
    const { rows: [receipt] } = await admin.query(
      'SELECT epoch, position FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type=$3',
      [partition, holder.id, LINKS_CHANGED],
    );
    const birth = await readCommittedProjectionEnvelope(
      pool, { partition, epoch: receipt.epoch, position: BigInt(receipt.position) }, 16, 'projector',
    );
    const change = birth?.events.find((event) => event.type === LINKS_CHANGED)?.data as RelationSourceEvent;
    expect(change.changes).toHaveLength(2);
    // Replay the real two-address payload with independent membership security cuts.
    const deliver = (security_revision: number, present: boolean) =>
      applyRelationProjection(pool, [{
        position: birth!.position,
        events: [{
          type: LINKS_CHANGED,
          data: {
            ...change,
            security_revision,
            changes: change.changes.map((row) => ({ ...row, present })),
          },
        }],
      }]);
    const relay = linkProjection(pool);
    let etag = tag.response.headers.get('etag')!;
    const rename = async (en: string) => {
      const response = await kernel.handle(new Request(`http://kernel.test/v1/subjects/${target}/terms`, {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${realAccess.bearer('editor')}`,
          'content-type': 'application/json',
          'idempotency-key': key(),
          'if-match': etag,
        },
        body: JSON.stringify({ labels: { en } }),
      }));
      expect(response.status).toBe(200);
      etag = response.headers.get('etag')!;
      expect((await relay.run(receiver)).status).toBe('read');
    };
    const installed = async () => (await admin.query(
      `SELECT order_key, target_revision, source_security_revision::int AS security
       FROM semantic.outbound_link WHERE route=$1 AND subject_id=$2 AND target_subject_id=$3 AND present`,
      [routeOf(holder.id), holder.id, target],
    )).rows;
    let interrupted = false;
    await withQueryAccounting({
      connection: (dispatch) => dispatch(),
      async query(sql, args, dispatch) {
        const result = await dispatch();
        if (!interrupted && sql.includes('semantic.current_label_fact') && JSON.stringify(args).includes(target)) {
          interrupted = true;
          await rename('During installation');
        }
        return result;
      },
    }, () => deliver(0, true));
    expect(interrupted).toBe(true);
    expect(await installed()).toEqual([
      { order_key: labelOrderKey({ en: 'During installation' }), target_revision: 2, security: 0 },
    ]);
    await deliver(1, false);
    await rename('While absent');
    expect(await installed()).toEqual([]);
    await deliver(2, true);
    expect(await installed()).toEqual([
      { order_key: labelOrderKey({ en: 'While absent' }), target_revision: 3, security: 2 },
    ]);
    expect((await inbound(target)).filter((row) => row.present && row.source_subject_id === holder.id)).toHaveLength(1);
  } finally {
    relays.resume();
  }
}, 60_000);

test('an interrupted set of Book holders resumes under one target commit and retries only unacknowledged origins', async () => {
  await relays.pause();
  try {
    await realAccess.renew('editor');
    await admin.query("UPDATE access.account SET rate_tier='trusted' WHERE route=$1 AND account_id=$2", [
      routeOf(accounts.editor),
      accounts.editor,
    ]);
    const tag = await call('POST', '/v1/subjects', {
      token: 'editor',
      key: key(),
      body: { type: 'skos:Concept', labels: { en: 'Shared tag' } },
    });
    expect(tag.response.status).toBe(201);
    const target = tag.body.subject.id as string;
    const receiver = partitionOf(routeOf(target)!);
    // Choose distinct fresh homes so that this case exercises real initial
    // enrollment even when another test has already advanced a checkpoint.
    const holders = new Map<number, string>();
    for (let attempt = 0; holders.size < 14 && attempt < 32; attempt++) {
      const book = await work(`Shared ${attempt}`, {
        'schema:keywords': [statement('schema:keywords', target)],
        'schema:wordCount': [statement('schema:wordCount', { amount: '+19000', unit: '1' })],
      });
      const home = partitionOf(routeOf(book.id)!);
      const { rows } = await admin.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [home]);
      if (home !== receiver && rows[0].position === '1') holders.set(home, book.id);
      else holders.delete(home);
    }
    expect(holders.size).toBe(14);
    const homes = [...holders.keys()];
    await admin.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer)
      SELECT unnest($1::int[]),$2 ON CONFLICT DO NOTHING`,
      [homes, LINKS_CONSUMER],
    );
    const settle = async (projection: ProjectionPage, selected = homes) => {
      const { rows } = await admin.query<{ partition_no: number; position: string }>(
        'SELECT partition_no, position::text FROM core.partition WHERE partition_no=ANY($1) ORDER BY partition_no',
        [selected],
      );
      return (await settleChangePage(pool, [{ consumer: LINKS_CONSUMER, homes: rows, projection }])).get(
        LINKS_CONSUMER,
      );
    };
    const first = linkProjection(pool);
    expect(await settle(first.projectionPage!)).toBeUndefined();
    for (const home of homes) expect(await first.run(home)).toEqual({ status: 'busy' });
    const outward = async () =>
      (
        await admin.query(
          `SELECT subject_id, recorded_transaction_id FROM semantic.outbound_link
       WHERE subject_id=ANY($1) AND target_subject_id=$2 AND present ORDER BY subject_id`,
          [[...holders.values()], target],
        )
      ).rows;
    const original = await outward();
    expect(original).toHaveLength(14);
    const privateHolders = await admin.query(
      `SELECT count(*)::int AS copies FROM semantic.ordinary_link_delivery r
       JOIN core.partition h ON (h.partition_no,h.epoch,h.position)=(r.partition_no,r.origin_epoch,r.origin_position)
       JOIN semantic.outbound_link l ON (l.route/16,l.erasure_key,l.recorded_transaction_id)
        =(r.partition_no,r.holder_key,r.receiver_transaction_id)
       WHERE r.partition_no=ANY($1) AND r.receiver_position IS NULL AND r.holder_through=1
         AND l.present AND l.target_subject_id=$2 AND r.holder_original_v1<>l.recorded_transaction_id`,
      [homes, target],
    );
    expect(privateHolders.rows).toEqual([{ copies: 14 }]);
    expect(await inbound(target)).toEqual([]);
    const checkpoints = async () =>
      (
        await admin.query(
          `SELECT partition_no FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=ANY($2) AND position=0`,
          [LINKS_CONSUMER, homes],
        )
      ).rows;
    expect(await checkpoints()).toHaveLength(14);
    const batch = homes.slice(0, 12);
    const delayed = homes.slice(12);

    const position = async () =>
      BigInt(
        (await admin.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [receiver])).rows[0]
          .position,
      );
    const before = await position();
    const restarted = linkProjection(pool);
    const lost = homes[0]!;
    const done = await settle(
      {
        ...restarted.projectionPage!,
        async receive(sources) {
          const [origin] = sources.get(lost)!;
          expect(initialLink([origin!])?.target).toBe(target);
          expect(initialLink([{ ...origin!, partition: receiver }])).toBeUndefined();
          const malformed = structuredClone(origin!);
          const relation = malformed.events[1]!.data as { changes: { target: string }[] };
          relation.changes[0]!.target = '00000000-0000-0000-0000-000000000000';
          expect(initialLink([malformed])).toBeUndefined();
          const received = await restarted.projectionPage!.receive!(sources);
          expect(received).toEqual(new Set(batch));
          return new Set(batch.filter((home) => home !== lost));
        },
      },
      batch,
    );
    expect(done?.size).toBe(11);
    expect(await position()).toBe(before + 1n);
    expect(await checkpoints()).toHaveLength(3);
    const installed = async () =>
      (
        await admin.query(
          `SELECT count(*)::int AS members, count(DISTINCT recorded_transaction_id)::int AS commits,
         min(recorded_transaction_id::text) AS original
       FROM semantic.inbound_link WHERE subject_id=$1 AND property='schema:keywords' AND present`,
          [target],
        )
      ).rows[0];
    const shared = await installed();
    expect(shared).toMatchObject({ members: 12, commits: 1 });
    expect((await linkProjection(pool).run(lost)).status).toBe('read');
    expect(await checkpoints()).toHaveLength(2);
    expect(await installed()).toEqual(shared);
    expect(await outward()).toEqual(original);
    expect(
      (
        await admin.query(
          `SELECT value::int FROM semantic.inbound_link_count
        WHERE subject_id=$1 AND property='schema:keywords'`,
          [target],
        )
      ).rows,
    ).toEqual([{ value: 12 }]);

    // The target rename can finish its inverse walk while two holders still
    // lack their inverse membership. They must not inherit the old sort key.
    const labels = { en: 'Updated shared tag' };
    const renamed = await kernel.handle(
      new Request(`http://kernel.test/v1/subjects/${target}/terms`, {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${realAccess.bearer('editor')}`,
          'content-type': 'application/json',
          'idempotency-key': key(),
          'if-match': tag.response.headers.get('etag')!,
        },
        body: JSON.stringify({ labels }),
      }),
    );
    expect(renamed.status).toBe(200);
    expect((await restarted.run(receiver)).status).toBe('read');
    expect(await settle(restarted.projectionPage!, delayed)).toBeUndefined();
    expect(await installed()).toEqual(shared);
    for (const home of delayed) expect((await restarted.run(home)).status).toBe('read');
    expect(await checkpoints()).toEqual([]);
    expect((await installed()).members).toBe(14);
    const keys = await admin.query(
      `SELECT order_key, target_revision FROM semantic.outbound_link
       WHERE subject_id=ANY($1) AND target_subject_id=$2 AND present`,
      [delayed.map((home) => holders.get(home)), target],
    );
    expect(keys.rows).toEqual(delayed.map(() => ({ order_key: labelOrderKey(labels), target_revision: 2 })));
  } finally {
    relays.resume();
  }
}, 60_000);

test('overlapping ordered grants pair initial inverse and Page membership with independent checkpoints', async () => {
  await relays.pause();
  try {
    await realAccess.renew('editor');
    await admin.query("UPDATE access.account SET rate_tier='trusted' WHERE route=$1 AND account_id=$2", [
      routeOf(accounts.editor),
      accounts.editor,
    ]);
    const originalLabels = { en: 'One shared owner' };
    const tag = await call('POST', '/v1/subjects', {
      token: 'editor',
      key: key(),
      body: { type: 'skos:Concept', labels: originalLabels },
    });
    expect(tag.response.status).toBe(201);
    const target = tag.body.subject.id as string;
    const receiver = partitionOf(routeOf(target)!);
    const destinations = createRelationDestinations();
    const pages = createSubjectPagePublicationRelay({
      pool,
      clock: () => new Date(),
      destinations,
    });
    const holders = new Map<number, string>();
    for (let attempt = 0; holders.size < 10 && attempt < 24; attempt++) {
      const book = await work(`Receiving ${attempt}`, {
        'schema:keywords': [statement('schema:keywords', target)],
        'schema:wordCount': [statement('schema:wordCount', { amount: '+19000', unit: '1' })],
      });
      const home = partitionOf(routeOf(book.id)!);
      const { rows } = await admin.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [home]);
      if (home !== receiver && rows[0].position === '1') holders.set(home, book.id);
      else holders.delete(home);
    }
    expect(holders.size).toBe(10);
    const homes = [...holders.keys()];
    const scalar = homes.slice(0, 4);
    const concurrent = homes.slice(4, 8);
    const solo = homes[8]!;
    const delayed = homes[9]!;
    await admin.query(
      `INSERT INTO core.consumer_checkpoint(partition_no,consumer)
       SELECT unnest($1::int[]),$2 ON CONFLICT DO NOTHING`,
      [homes, pages.consumer],
    );
    const positions = async () =>
      Number(
        (await admin.query('SELECT position FROM core.partition WHERE partition_no=$1', [receiver])).rows[0].position,
      );
    const reverse = async (group: number[]) =>
      (
        await admin.query(
          `SELECT count(*)::int AS members,
                  count(*) FILTER (WHERE d.xmin=l.xmin)::int AS paired,
                  count(DISTINCT l.recorded_transaction_id)::int AS commands
           FROM semantic.subject_page_owner_dependency d
           JOIN semantic.inbound_link l ON (l.route,l.subject_id,l.source_subject_id)
              =(d.route,$1,d.source_subject_id) AND l.present
           JOIN core.outbox e ON (e.partition_no,e.position,e.event_seq,e.id::text)
              =(d.source_route>>4,1,2,d.event_id)
           WHERE d.owner_kind='subject' AND d.owner_key=$1::uuid::text AND d.present
             AND d.source_version=1 AND d.source_subject_id=ANY($2::uuid[])`,
          [target, group.map((home) => holders.get(home))],
        )
      ).rows[0];
    const links = linkProjection(pool, undefined, { receivePageDependencies: true, destinations });
    const independent = linkProjection(pool, undefined, { receivePageDependencies: false, destinations });
    const before = await positions();
    for (const home of scalar) {
      expect((await independent.run(home)).status).toBe('read');
      expect((await pages.run(home)).status).toBe('read');
    }
    expect(await reverse(scalar)).toEqual({ members: 4, paired: 0, commands: 4 });
    const middle = await positions();
    expect(middle - before).toBe(8);
    // No discovery invitations or delayed grants. Only already running
    // holders can share this native receiver.
    const { value: outcomes, capture: measured } = await capture(growth, () =>
      Promise.all(concurrent.map((home) => links.run(home))),
    );
    expect(outcomes.map((result) => result.status)).toEqual(concurrent.map(() => 'read'));
    // Keep only relation, index and row counts. Bind values and row images
    // from the native holder and owner probes must stay out of diagnostics.
    const relations = ['consumer_checkpoint', 'erasure_source_commit', 'subject_page_owner'];
    const probes = [];
    for (const raw of measured.plans) {
      for (const { plan, queryText } of explainPlanEntries(raw)) {
        if (!queryText?.includes('i.live_transaction') && !queryText?.includes('prior.changed')) continue;
        for (const { node } of walkPlanTree(plan)) {
          const relation = String(node['Relation Name']);
          if (!relations.includes(relation)) continue;
          if (Number(node['Actual Loops']) > 0)
            probes.push({
              relation,
              index: node['Index Name'] ?? node['Node Type'],
              loops: Number(node['Actual Loops']),
              rows: Number(node['Actual Rows']),
              removed: Number(node['Rows Removed by Filter'] ?? 0),
            });
        }
      }
    }
    console.info('semantic-receiver-probes', JSON.stringify(probes));
    expect(new Set(probes.map((p) => p.relation))).toEqual(new Set(relations));
    expect(probes.every((p) => p.rows <= 1)).toBe(true);
    expect(
      (
        await admin.query(
          `SELECT count(*)::int AS n FROM core.consumer_checkpoint
           WHERE partition_no=ANY($1) AND consumer=$2 AND position=0`,
          [concurrent, pages.consumer],
        )
      ).rows[0].n,
    ).toBe(4);
    const installed = await reverse(concurrent);
    expect(installed.paired).toBeGreaterThanOrEqual(2);
    expect(installed.paired).toBe(installed.members);
    for (const home of concurrent) expect((await pages.run(home)).status).toBe('read');
    const result = await reverse(concurrent);
    expect(result.members).toBe(4);
    expect(result.paired).toBe(installed.paired);
    const after = await positions();
    expect(after - middle).toBe(result.commands + 4 - result.paired);
    expect(after - middle).toBeLessThan(8);
    console.info('semantic-receiver-comparison', { scalar: middle - before, concurrent: after - middle, ...result });

    // The first holder is alone. It can still share one target commit with
    // its own Page membership. Confirming Page cannot require another command.
    let commands = 0;
    await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _args, dispatch) {
          if (sql.includes('BEGIN ISOLATION LEVEL SERIALIZABLE')) commands++;
          return dispatch();
        },
      },
      async () => {
        expect((await links.run(solo)).status).toBe('read');
        expect((await pages.run(solo)).status).toBe('read');
      },
    );
    expect(commands).toBe(2);
    expect(await reverse([solo])).toEqual({ members: 1, paired: 1, commands: 1 });
    expect(await positions()).toBe(after + 1);

    // Rename after the private holder and its cut have been read but before
    // the target transaction. The direct receiving attempt must roll back.
    const labels = { en: 'After the holder' };
    let renamed = false;
    await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _args, dispatch) {
          const result = await dispatch();
          if (renamed || !sql.includes('i.live_transaction')) return result;
          renamed = true;
          const response = await kernel.handle(
            new Request(`http://kernel.test/v1/subjects/${target}/terms`, {
              method: 'PATCH',
              headers: {
                authorization: `Bearer ${realAccess.bearer('editor')}`,
                'content-type': 'application/json',
                'idempotency-key': key(),
                'if-match': tag.response.headers.get('etag')!,
              },
              body: JSON.stringify({ labels }),
            }),
          );
          expect(response.status).toBe(200);
          return result;
        },
      },
      () => links.run(delayed),
    );
    expect(renamed).toBe(true);
    expect(await reverse([delayed])).toEqual({ members: 0, paired: 0, commands: 0 });
    expect((await pages.run(delayed)).status).toBe('read');
    expect(await reverse([delayed])).toEqual({ members: 1, paired: 0, commands: 1 });
    expect(
      (
        await admin.query(
          `SELECT order_key,target_revision,present FROM semantic.outbound_link
           WHERE subject_id=$1 AND target_subject_id=$2`,
          [holders.get(delayed), target],
        )
      ).rows,
    ).toEqual([{ order_key: labelOrderKey(labels), target_revision: 2, present: true }]);
  } finally {
    relays.resume();
  }
}, 60_000);

test('an ordered inverse page survives restart before any holder, without lending checkpoint or Page authority', async () => {
  await relays.pause();
  try {
    await realAccess.renew('editor');
    await admin.query("UPDATE access.account SET rate_tier='trusted' WHERE route=$1 AND account_id=$2", [
      routeOf(accounts.editor),
      accounts.editor,
    ]);
    const tag = await call('POST', '/v1/subjects', {
      token: 'editor',
      key: key(),
      body: { type: 'skos:Concept', labels: { en: 'Before any holder' } },
    });
    expect(tag.response.status).toBe(201);
    const target = tag.body.subject.id as string;
    const receiver = partitionOf(routeOf(target)!);
    const books = new Map<number, string>();
    for (let i = 0; books.size < 8 && i < 24; i++) {
      const { id } = await work(`Ordered ${i}`, {
        'schema:keywords': [statement('schema:keywords', target)],
        'schema:wordCount': [statement('schema:wordCount', { amount: '+19000', unit: '1' })],
      });
      const home = partitionOf(routeOf(id)!);
      const { rows } = await admin.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [home]);
      if (home !== receiver && rows[0].position === '1') books.set(home, id);
      else books.delete(home);
    }
    expect(books.size).toBe(8);
    const homes = [...books.keys()];
    const pages = createSubjectPagePublicationRelay({
      pool,
      clock: () => new Date(),
    });
    for (const [consumer, selected] of [
      [LINKS_CONSUMER, homes],
      [pages.consumer, homes.slice(0, 7)],
    ] as const)
      await admin.query(
        'INSERT INTO core.consumer_checkpoint(partition_no,consumer) SELECT unnest($1::int[]),$2 ON CONFLICT DO NOTHING',
        [selected, consumer],
      );
    const fresh = () => linkProjection(pool, undefined, { receivePageDependencies: true });
    const offer = async (projection: ProjectionPage) =>
      (
        await settleChangePage(pool, [
          {
            consumer: LINKS_CONSUMER,
            homes: homes.map((partition_no) => ({ partition_no, position: '1' })),
            projection,
          },
        ])
      ).get(LINKS_CONSUMER);
    const position = async () =>
      Number(
        (await admin.query('SELECT position FROM core.partition WHERE partition_no=$1', [receiver])).rows[0].position,
      );
    const receipts = async () =>
      (
        await admin.query(
          `SELECT count(*)::int AS n, count(DISTINCT l.recorded_transaction_id)::int AS commands,
                count(*) FILTER (WHERE l.xmin=d.xmin AND l.xmin=r.xmin)::int AS paired
         FROM semantic.ordinary_link_delivery r
         JOIN semantic.erasure_source_commit c ON (c.partition_no,c.epoch,c.position,c.transaction_id)
           =(r.receiver_partition,r.receiver_epoch,r.receiver_position,r.receiver_transaction_id)
         JOIN semantic.inbound_link l ON (l.route,l.subject_id,l.recorded_transaction_id)
           =($1,$2,c.transaction_id) AND l.route/16=r.receiver_partition
         JOIN core.outbox e ON (e.partition_no,e.epoch,e.position,e.event_seq,e.id,e.subject)
           =(r.partition_no,r.origin_epoch,r.origin_position,0,r.envelope_id,l.source_subject_id::text)
         LEFT JOIN semantic.subject_page_owner_dependency d ON (d.route,d.owner_key,d.source_subject_id)
           =(l.route,l.subject_id::text,l.source_subject_id) AND d.source_version=1 AND d.present
         WHERE r.partition_no=ANY($3::integer[]) AND r.page_key='in:'||r.receiver_partition||':0' AND l.present`,
          [routeOf(target), target, homes],
        )
      ).rows[0];
    const before = await position();
    const missed = fresh().projectionPage!;
    // Same event IDs and a well-shaped change, but no longer the native payload.
    await offer({
      ...missed,
      async receive(sources) {
        const copy = structuredClone(sources);
        const event = copy.get(homes.at(-1)!)![0]!.events[1]!;
        (event.data as { changes: { order_key: string }[] }).changes[0]!.order_key = 'different';
        return missed.receive!(copy);
      },
    });
    expect(await position()).toBe(before);
    expect(await inbound(target)).toEqual([]);
    expect((await receipts()).n).toBe(0);

    expect(await offer(fresh().projectionPage!)).toBeUndefined();
    expect(await receipts()).toEqual({ n: 8, commands: 1, paired: 7 });
    expect(await position()).toBe(before + 1);
    expect(
      (await admin.query('SELECT 1 FROM semantic.outbound_link WHERE subject_id=ANY($1)', [[...books.values()]])).rows,
    ).toEqual([]);
    expect(
      (
        await admin.query(
          'SELECT 1 FROM core.consumer_checkpoint WHERE partition_no=ANY($1) AND consumer=ANY($2) AND position>0',
          [homes, [LINKS_CONSUMER, pages.consumer]],
        )
      ).rows,
    ).toEqual([]);
    // Crash before any holder. Re-offer, advance Page first, then just one holder.
    expect(await offer(fresh().projectionPage!)).toBeUndefined();
    const first = homes[0]!;
    const origin = await readCommittedProjectionEnvelope(
      pool,
      { partition: first, epoch: 1, position: 1n },
      3,
      'projector',
    );
    const delta = initialLinkDependency(initialLink([origin!])!)!;
    const exact = (row: typeof delta) => confirmInitialDependencies(pool, receiver, [row]);
    expect(await exact(delta)).toBe(true);
    expect(await exact({ ...delta, eventId: origin!.events[0]!.id })).toBe(false);
    expect(await exact({ ...delta, time: { ...delta.time, effectiveAt: '2000-01-01T00:00:00Z' } })).toBe(false);
    expect(await exact({ ...delta, sourceVersion: '2' })).toBe(false);
    expect(await exact({ ...delta, present: false })).toBe(false);
    const conflict = await admin.connect();
    try {
      await conflict.query('BEGIN');
      await conflict.query('SELECT 1 FROM core.partition WHERE partition_no=$1 FOR UPDATE', [receiver]);
      expect(await exact(delta)).toBe(false);
    } finally {
      await conflict.query('ROLLBACK');
      conflict.release();
    }
    // The committed owner row can answer a replay, but neither that read
    // nor an inverse receipt owns the source checkpoint.
    let reads = 0;
    let writes = 0;
    let commands = 0;
    const countPage = <T>(run: () => Promise<T>) =>
      withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          async query(sql, _args, dispatch) {
            const result = await dispatch();
            if (sql.includes('BEGIN ISOLATION LEVEL SERIALIZABLE')) commands++;
            if (sql.includes('INSERT INTO semantic.subject_page_owner_dependency')) writes++;
            if (sql.includes('AS receipt_epoch') && ++reads === 1) throw new Error('Lost owner receipt result');
            return result;
          },
        },
        run,
      );
    await expect(countPage(() => pages.run(first))).rejects.toThrow('Lost owner receipt result');
    expect(
      (
        await admin.query('SELECT position::int FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2', [
          first,
          pages.consumer,
        ])
      ).rows,
    ).toEqual([{ position: 0 }]);
    const paired = homes.slice(0, 6);
    const settled = await countPage(() =>
      settleChangePage(pool, [
        {
          consumer: pages.consumer,
          homes: paired.map((partition_no) => ({ partition_no, position: '1' })),
          projection: pages.projectionPage!,
        },
      ]),
    );
    expect(settled.get(pages.consumer)).toEqual(new Set(paired));
    expect((await countPage(() => pages.run(homes[6]!))).status).toBe('read');
    expect({ reads, writes, commands }).toEqual({ reads: 3, writes: 0, commands: 0 });
    // The eighth home had no Page predecessor. Its inverse alone cannot
    // certify the missing owner row, so the actual owner command must run.
    expect((await countPage(() => pages.run(homes[7]!))).status).toBe('read');
    expect({ reads, writes, commands }).toEqual({ reads: 4, writes: 1, commands: 1 });
    expect(await position()).toBe(before + 2);
    const heads = async () =>
      (
        await admin.query(
          'SELECT partition_no, position::text FROM core.partition WHERE partition_no=ANY($1) ORDER BY partition_no',
          [homes],
        )
      ).rows;
    const beforeFirst = await heads();
    expect((await fresh().run(homes[0]!)).status).toBe('read');
    expect(await heads()).toEqual(beforeFirst);
    expect(await receipts()).toEqual({ n: 7, commands: 1, paired: 6 });
    const labels = { en: 'While holders are missing' };
    const renamed = await kernel.handle(
      new Request(`http://kernel.test/v1/subjects/${target}/terms`, {
        method: 'PATCH',
        headers: {
          authorization: `Bearer ${realAccess.bearer('editor')}`,
          'content-type': 'application/json',
          'idempotency-key': key(),
          'if-match': tag.response.headers.get('etag')!,
        },
        body: JSON.stringify({ labels }),
      }),
    );
    expect(renamed.status).toBe(200);
    const restarted = fresh();
    expect((await restarted.run(receiver)).status).toBe('read');
    const renamedPosition = await position();
    // Rename propagation can advance the first holder independently. Compare
    // only the work owed by the remaining seven initial holders.
    const beforeRemaining = await heads();
    for (const home of homes.slice(1)) expect((await restarted.run(home)).status).toBe('read');
    expect((await receipts()).n).toBe(0);
    expect(await position()).toBe(renamedPosition);
    expect(await heads()).toEqual(beforeRemaining);
    expect(
      (
        await admin.query(
          'SELECT order_key FROM semantic.outbound_link WHERE subject_id=ANY($1) AND target_subject_id=$2 AND present',
          [[...books.values()], target],
        )
      ).rows,
    ).toEqual(homes.map(() => ({ order_key: labelOrderKey(labels) })));
    expect(
      (
        await admin.query(
          "SELECT value::int FROM semantic.inbound_link_count WHERE subject_id=$1 AND property='schema:keywords'",
          [target],
        )
      ).rows,
    ).toEqual([{ value: 8 }]);
  } finally {
    relays.resume();
  }
}, 60_000);

test('the relation executor independently publishes both mirrors and releases its sessions on drain', async () => {
  await relays.pause();
  try {
    const options = { databaseUrl, sessions: 3, routeKey: new Uint8Array(32).fill(4), receiptKeys: testReceiptKeys() };
    let deaths = 0;
    const unexpectedExit = () => {
      deaths++;
    };
    await expect(
      startRelationService(
        {
          ...options,
          receiptKeys: { current: 0, keys: new Map() },
        },
        unexpectedExit,
      ),
    ).rejects.toThrow('Relation service startup failed');
    await realAccess.renew('editor');
    const target = (await created({ type: 'skos:Concept', labels: { en: 'Independent receiver' } })).id as string;
    const { id } = await work('Independent projection', {
      'schema:keywords': [statement('schema:keywords', target)],
      'schema:wordCount': [statement('schema:wordCount', { amount: '+19000', unit: '1' })],
    });
    const progress = async () =>
      (
        await admin.query(
          `SELECT (SELECT count(*)::int FROM core.consumer_checkpoint c JOIN core.outbox e
         ON e.partition_no=c.partition_no AND e.position<=c.position
         WHERE c.consumer IN ($3,'semantic_subject_page_publication')
           AND e.type='com.rezics.subject.created.v1' AND e.subject=$1::uuid::text) AS checkpoints,
         EXISTS(SELECT FROM semantic.inbound_link WHERE source_subject_id=$1 AND subject_id=$2
           AND property='schema:keywords' AND present) AS inverse,
         EXISTS(SELECT FROM semantic.subject_page_owner_dependency WHERE source_subject_id=$1
           AND owner_kind='subject' AND owner_key=$2::uuid::text AND present) AS dependency`,
          [id, target, LINKS_CONSUMER],
        )
      ).rows[0];
    expect(await progress()).toEqual({ checkpoints: 0, inverse: false, dependency: false });
    const service = await startRelationService(options, unexpectedExit);
    try {
      const until = Date.now() + 30_000;
      while ((await progress()).checkpoints !== 2 && Date.now() < until) await Bun.sleep(50);
      expect(await progress()).toEqual({ checkpoints: 2, inverse: true, dependency: true });
    } finally {
      await Promise.all([service.stop(), service.stop()]);
    }
    expect(deaths).toBe(0);
    expect(
      (
        await admin.query(
          "SELECT count(*)::int AS active FROM pg_stat_activity WHERE datname=current_database() AND application_name='rezics-relations'",
        )
      ).rows[0].active,
    ).toBe(0);
  } finally {
    relays.resume();
  }
}, 60_000);

test('a chapter appearance joins its own placement, survives pagination and cannot be inferred from the work cast', async () => {
  const person = (en: string) => created({ type: 'wd:Q95074', labels: { en } });
  const guest = await person('The ferryman');
  const passenger = await person('The passenger');
  const captain = await person('The captain');
  const cast = 'schema:character';
  const entry = 'rezics:chapter';
  const first = await created({
    type: 'schema:Chapter',
    labels: { en: 'The crossing' },
    statements: { [cast]: [{ ...statement(cast, guest.id), references: [reference] }] },
  });
  const second = await created({
    type: 'schema:Chapter',
    labels: { en: 'The crossing' },
    statements: {
      [cast]: [
        {
          ...statement(cast, passenger.id),
          qualifiers: [statement('rezics:spoilerLevel', { amount: '+2', unit: '1' })],
        },
      ],
    },
  });
  const book = await work('Two crossings', {
    [entry]: [first, second].map(({ id }, index) => ({
      ...statement(entry, id),
      qualifiers: [statement('schema:position', String(index + 1))],
    })),
    [cast]: [
      statement(cast, captain.id),
      { ...statement(cast, guest.id), qualifiers: [statement('wdt:P518', second.id)] },
    ],
  });
  const query = { scope: { kind: 'catalogue' }, context: GLOBAL_CONTEXT, languages: ['en'], spoilerThreshold: 0 };
  const read = (method: string, body: unknown) =>
    call('POST', '/v1/subjects/' + book.id + '/chapters:' + method, { token: 'editor', body });
  const byGuest = { ...query, characters: { match: 'any', ids: [guest.id] }, limit: 1 };
  const page = await read('search', byGuest);
  expect(page.response.status).toBe(200);
  expect(page.body.items.map((x: any) => x.chapter.id)).toEqual([first.id]);
  expect(page.body.items[0].matched.appearances).toEqual([
    { character: guest.id, holder: first.id, statement: first.statements[cast][0].id, cited: true },
  ]);
  expect(page.body.next).toBeString();
  const last = await read('search', { ...byGuest, cursor: page.body.next });
  expect(last.body.items.map((x: any) => x.chapter.id)).toEqual([second.id]);
  expect(last.body.items[0].matched.appearances).toEqual([
    {
      character: guest.id,
      holder: book.id,
      statement: book.statements[cast].find((item: any) => item.value.content === guest.id).id,
      cited: false,
    },
  ]);
  expect(last.body.next).toBeNull();
  const through = (item: any) => ({
    subject: item.chapter.id,
    statement: item.placement.statement,
    position: item.placement.position,
  });
  const recap = {
    ...query,
    characters: { match: 'all', ids: [guest.id] },
    through: through(last.body.items[0]),
    limit: 1,
  };
  const recent = await read('search', recap);
  expect(recent.body.items[0].chapter).toEqual({ id: second.id, label: { value: '', language: 'und' } });
  expect(recent.body.labels).toEqual([]);
  expect(recent.body.next).toBeString();
  const earlier = await read('search', { ...recap, cursor: recent.body.next });
  expect(earlier.body.items[0].chapter.id).toBe(first.id);
  expect(earlier.body.next).toBeNull();
  const shorter = { ...recap, through: through(page.body.items[0]) };
  expect((await read('search', shorter)).body.next).toBeNull();
  expect((await read('search', { ...shorter, cursor: recent.body.next })).response.status).toBe(400);
  expect(
    (await read('search', { ...shorter, through: { ...shorter.through, subject: second.id } })).response.status,
  ).toBe(404);
  const both = { ...query, characters: { match: 'all', ids: [guest.id, passenger.id] } };
  expect((await read('search', { ...both, cursor: page.body.next })).response.status).toBe(400);
  expect((await read('search', both)).body.items).toEqual([]);
  const disclosed = await read('search', { ...both, spoilerThreshold: 2 });
  expect(disclosed.body.items.map((x: any) => x.chapter.id)).toEqual([second.id]);
  const facets = await read('facets', { ...query, facets: [{ property: cast }] });
  expect(facets.body.facets[0].items.map((x: any) => x.id)).toEqual([guest.id]);
});
