import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createAccess } from '../../src/access/index.ts';
import { ACCESS_EVIDENCE_TTL_MS } from '../../src/access/evidence-deadline.ts';
import { createPool, withQueryAccounting } from '../../src/database/pool.ts';
import { beginIdentityBirthTransaction } from '../../src/command/gate.ts';
import { composeSubjectReadingApplication } from '../../src/composition/semantic.ts';
import { startRelays } from '../../src/events/relays.ts';
import { Admission } from '../../src/http/admission.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import { ProblemError } from '../../src/http/problem.ts';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { createRealAccess } from './real-access.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';
import { decodeSession } from '../../src/tokens/session.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { activeRelease } from '../../src/semantic/definition-release-read.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import {
  subjectDetailHolderBatchSql,
  subjectDetailSingleHolderSql,
} from '../../src/semantic/subject-detail-primary-batch.ts';

import { observeSql } from '../content/support/sql-observer.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import anonymousPermission from '../../src/access/permission-check-anonymous.sql';
import permissionTime from '../../src/access/permission-time.sql';
import { subjectDetailEligibilityBatchSql, subjectDetailEligibilityClockSql } from '../../src/semantic/eligibility.ts';
import globalReleaseHeads from '../../src/semantic/definitions-global-heads.sql';
import releaseExists from '../../src/semantic/definitions-exists.sql';
import activeReleasePointer from '../../src/semantic/definitions-active.sql';
import readRelatedVisibility from '../../src/semantic/read-subject-related-states.sql';
import readLinkCheckpoint from '../../src/semantic/read-link-checkpoint.sql';
import readSubjectIdentity from '../../src/semantic/read-subject-identity.sql';
import readScalarHeads from '../../src/semantic/slots-read-global-heads.sql';
import readCompactScalars from '../../src/semantic/slots-read-global-compact.sql';
import readSummaries from '../../src/semantic/summaries-read.sql';
import readLanguageSummaries from '../../src/semantic/summaries-requested-language.sql';
import initializePublication from '../../src/semantic/subject-page-publication-initialize.sql';
import lockPublication from '../../src/semantic/subject-page-publication-lock.sql';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(databaseUrl);
const admin = new pg.Pool({ connectionString: databaseUrl, max: 2 });
const projection = linkProjection(pool);
const relays = startRelays(pool, [projection], { intervalMs: 50 });
afterAll(async () => {
  await relays.stop();
  await pool.end();
  await admin.end();
});

const tokens: KeyRing = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(9)]]) };
const receiptKeys = testReceiptKeys();
const routeKey = new Uint8Array(32).fill(13);
const accounts = {
  writer: '019a1b2c-3d4e-7f00-8a00-5ab1ec700001',
  reader: '019a1b2c-3d4e-7f00-8a00-4eade0000002',
  readFixtureWriter: '019a1b2c-3d4e-7f00-8a00-5ab1ec700003',
  moderator: '019a1b2c-3d4e-7f00-8a00-0d0000000012',
};
const realAccess = await createRealAccess(admin, accounts, [
  'subject:create',
  'subject:read',
  'moderation:hide',
  'definitions:publish',
  'definitions:activate',
  'gate:definition_publication',
]);
const kernel = createKernel({
  pool,
  access: realAccess.access,
  tokens,
  receiptKeys,
  routeKey,
  writeRate: realAccess.writeRate,
});

beforeAll(async () => {
  await bootstrapRelease(pool, bundledRelease);
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'writer', 'subject:create');
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'readFixtureWriter', 'subject:create');
  await realAccess.grant({ route: 0, id: GLOBAL_CONTEXT }, 'moderator', 'moderation:hide');
});

async function call(
  method: string,
  path: string,
  options: { token?: string; key?: string; body?: unknown; session?: string } = {},
) {
  const headers: Record<string, string> = {};
  if (options.token) {
    const credential = Object.hasOwn(accounts, options.token)
      ? realAccess.bearer(options.token as keyof typeof accounts)
      : options.token;
    headers.authorization = `Bearer ${credential}`;
  }
  if (options.key !== undefined) headers['idempotency-key'] = options.key;
  if (options.session) headers[SESSION_HEADER] = options.session;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const response = await kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
  );
  const bytes = await response.text();
  return { response, bytes, body: JSON.parse(bytes) as Record<string, any> };
}

async function catchUpLinks(id: string): Promise<void> {
  const route = routeOf(id)!;
  for (let step = 0; step < 200; step++) {
    const result = await projection.run(partitionOf(route));
    if (result.status === 'busy') {
      await new Promise((resolve) => setTimeout(resolve, 5));
      continue;
    }
    if (result.envelopes === 0) return;
  }
  throw new Error('Semantic link projection did not catch up');
}

const create = (body: Record<string, unknown>, key = `"${randomUUID()}"`, token = 'writer') =>
  call('POST', '/v1/subjects', { token, key, body: { type: 'schema:Book', ...body } });
async function createReadFixture(body: Record<string, unknown>, key?: string) {
  const created = await create(body, key, 'readFixtureWriter');
  expect(created.response.status, JSON.stringify(created.body)).toBe(201);
  return created;
}
const author = (id: string) => ({ property: { id: 'schema:author' }, value: { type: 'value', content: id } });

test('a Book create replays the same acknowledgement bytes for a quantity statement', async () => {
  const key = JSON.stringify(randomUUID());
  const property = 'schema:wordCount';
  const book = {
    labels: { en: 'Book with a word count' },
    statements: {
      [property]: [{ property: { id: property }, value: { type: 'value', content: { amount: '+100002', unit: '1' } } }],
    },
  };
  const original = await create(book, key);
  const replay = await create(book, key);
  expect(original.response.status).toBe(201);
  expect(replay.response.status).toBe(201);
  expect(replay.bytes).toBe(original.bytes);
});

test('signed Book creation keeps a single lease through current Global authorization and rechecks it before replay', async () => {
  const isolated = createPool(databaseUrl!, { max: 1, pipeline: true });
  const writer = newId(0x6012);
  const signed = await createRealAccess(admin, { writer }, ['subject:create']);
  const parent = { route: 0, id: GLOBAL_CONTEXT };
  await signed.grant(parent, 'writer', 'subject:create');
  const app = createKernel({
    pool: isolated,
    access: (config) => createAccess({ ...config, auth: signed.auth }),
    writeRate: signed.writeRate,
    tokens,
    receiptKeys,
    routeKey,
  });
  const key = JSON.stringify(randomUUID());
  const property = 'schema:wordCount';
  const body = JSON.stringify({
    type: 'schema:Book',
    labels: { en: 'One signed writer' },
    statements: {
      [property]: [{ property: { id: property }, value: { type: 'value', content: { amount: '+257', unit: '1' } } }],
    },
  });
  const post = () =>
    app.handle(
      new Request('http://kernel.test/v1/subjects', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${signed.bearer('writer')}`,
          'content-type': 'application/json',
          'idempotency-key': key,
        },
        body,
      }),
    );
  const observer = observeSql(isolated, true);
  const entries: number[] = [];
  isolated.on('acquire', () => entries.push(observer.records.length));
  try {
    const initial = await post();
    expect(initial.status, await initial.clone().text()).toBe(201);
    const bytes = await initial.text();
    const records = observer.records;
    const at = records.findLastIndex(({ statement }) => statement.startsWith('SET TRANSACTION READ ONLY;'));
    const decision = records.findLastIndex(({ preparedName }) => preparedName === 'access_subject_creation_point_v1');
    const begin = records.findLastIndex(({ statement }) => statement === 'BEGIN ISOLATION LEVEL SERIALIZABLE');
    const commit = records.findLastIndex(({ statement }) => statement === 'COMMIT');
    expect(at).toBeGreaterThan(-1);
    expect(decision).toBeGreaterThan(at);
    expect(begin).toBeGreaterThan(decision);
    expect(commit).toBeGreaterThan(begin);
    expect(entries.filter((index) => index >= at && index <= commit)).toEqual([at]);

    // Change authority after account observation but before the actual grant query.
    const barrier = observer.hold({ statement: records[decision]!.statement }, 'before');
    const replay = post();
    try {
      await Promise.race([
        barrier.entered,
        replay.then(() => {
          throw new Error('Replay missed the grant check');
        }),
      ]);
      await signed.revoke(parent, 'writer', 'subject:create');
    } finally {
      barrier.release();
    }
    expect((await replay).status).toBe(403);
    expect(records.slice(commit + 1).some(({ statement }) => statement.startsWith('BEGIN ISOLATION'))).toBe(false);
    await signed.grant(parent, 'writer', 'subject:create');
    const restored = await post();
    expect(restored.status).toBe(201);
    expect(await restored.text()).toBe(bytes);

    // A candidate group requires the released preparation on the same one-slot pool.
    await admin.query(
      `INSERT INTO access.membership_inverse(route,account_id,kind,group_id,reservation_id,transaction_id)
       VALUES ($1,$2,'organization',$3,$4,$4)`,
      [routeOf(writer), writer, newId(0x6333), randomUUID()],
    );
    const start = records.length;
    const expanded = await post();
    expect(expanded.status).toBe(201);
    expect(await expanded.text()).toBe(bytes);
    const fallback = records.slice(start).map(({ preparedName }) => preparedName);
    expect(fallback).toContain('access_permission_formula_v1');
    expect(fallback).not.toContain('access_subject_creation_point_v1');
    await admin.query('UPDATE access.account SET membership_inverse_complete=false WHERE route=$1 AND account_id=$2', [
      routeOf(writer),
      writer,
    ]);
    expect((await post()).status).toBe(403);
  } finally {
    await observer.close();
    await isolated.end();
  }
}, 30_000);

test('a create is 201 with its location and session token, and its key replays it', async () => {
  const key = `"${randomUUID()}"`;
  const book = { type: 'schema:Book', labels: { en: 'Botchan', ja: '坊っちゃん' } };
  const first = await create(book, key);
  expect(first.response.status).toBe(201);
  const id = first.body.subject.id as string;
  expect(first.body).toEqual({
    subject: expect.objectContaining({
      id,
      type: 'schema:Book',
      revision: 1,
      context: GLOBAL_CONTEXT,
      labels: book.labels,
      descriptions: {},
      aliases: {},
      statements: {},
    }),
  });
  expect(first.response.headers.get('location')).toBe(`/v1/subjects/${id}`);
  expect(first.response.headers.get('etag')).toBe('"1"');
  const session = first.response.headers.get(SESSION_HEADER)!;
  expect(decodeSession(tokens, `account:${accounts.writer}`, session)).toHaveLength(1);

  // A different replica may already be writing on this basis shard. A persisted
  // receipt still receives current authorization and its original digest check.
  const competing = await admin.connect();
  try {
    expect(await beginIdentityBirthTransaction(competing, partitionOf(routeOf(id)!))).toBe('writer');
    const again = await create({ labels: { ja: '坊っちゃん', en: 'Botchan' } }, key);
    expect(again.response.status).toBe(201);
    expect(again.body.subject.id).toBe(id);
    expect(again.response.headers.get('location')).toBe(`/v1/subjects/${id}`);

    const reused = await create({ labels: { en: 'Kokoro' } }, key);
    expect(reused.response.status).toBe(422);
    expect(reused.body).toMatchObject({ code: 'idempotency_conflict', effect_status: 'not_applied' });
  } finally {
    await competing.query('ROLLBACK');
    competing.release();
  }
});

test('a committed Book create replays after its property leaves the current release', async () => {
  const authority = { route: 0, id: GLOBAL_CONTEXT };
  for (const action of ['definitions:publish', 'definitions:activate', 'gate:definition_publication'])
    await realAccess.grant(authority, 'moderator', action);
  const previous = (await activeRelease(pool))!;
  const property = 'schema:wordCount';
  const type = bundledRelease.types['schema:Book']!;
  const withoutProperty = (ids: readonly string[]) => ids.filter((id) => id !== property);
  const release = {
    ...bundledRelease,
    types: {
      ...bundledRelease.types,
      'schema:Book': {
        ...type,
        properties: withoutProperty(type.properties),
        facets: withoutProperty(type.facets ?? []),
        listPresentation: { ...type.listPresentation, keyFacts: withoutProperty(type.listPresentation!.keyFacts!) },
      },
    },
  };
  const published = await call('POST', '/v1/definitions/releases', {
    token: 'moderator',
    key: `"${randomUUID()}"`,
    body: { release },
  });
  expect(published.response.status, JSON.stringify(published.body)).toBe(201);
  const activate = (digest: string, head: number) =>
    call('POST', `/v1/definitions/releases/${digest}:activate`, {
      token: 'moderator',
      key: `"${randomUUID()}"`,
      body: { expected_head: head },
    });
  const key = `"${randomUUID()}"`;
  const book = {
    labels: { en: 'Book with original word count' },
    statements: {
      [property]: [{ property: { id: property }, value: { type: 'value', content: { amount: '+100002', unit: '1' } } }],
    },
  };
  const original = await create(book, key);
  expect(original.response.status, JSON.stringify(original.body)).toBe(201);
  const id = original.body.subject.id as string;
  const eventCount = async () =>
    (
      await admin.query<{ count: number }>(
        `SELECT count(*)::integer AS count FROM core.outbox
     WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.subject.created.v1'`,
        [partitionOf(routeOf(id)!), id],
      )
    ).rows[0]!.count;
  expect(await eventCount()).toBe(1);
  const changed = await activate(published.body.digest, previous.head);
  expect(changed.response.status, JSON.stringify(changed.body)).toBe(200);
  try {
    await catchUpLinks(id);
    const historical = await call('GET', `/v1/subjects/${id}`);
    expect(historical.response.status, JSON.stringify(historical.body)).toBe(200);
    expect(historical.body).toMatchObject({
      subject: { id, release: previous.digest },
      related: { [property]: { labels: bundledRelease.properties[property]!.labels } },
    });
    const replay = await create(book, key);
    expect(replay.response.status, JSON.stringify(replay.body)).toBe(201);
    expect(replay.body).toEqual(original.body);
    for (const header of ['location', 'etag'])
      expect(replay.response.headers.get(header)).toBe(original.response.headers.get(header));
    const session = (response: Response) =>
      decodeSession(tokens, `account:${accounts.writer}`, response.headers.get(SESSION_HEADER)!);
    expect(session(replay.response)).toEqual(session(original.response));
    expect((await create(book)).response.status).toBe(400);
    expect((await create({ ...book, labels: { en: 'Changed intent' } }, key)).response.status).toBe(422);
    await realAccess.revoke(authority, 'writer', 'subject:create');
    try {
      expect((await create(book, key)).response.status).toBe(403);
    } finally {
      await realAccess.grant(authority, 'writer', 'subject:create');
    }
    expect(await eventCount()).toBe(1);
  } finally {
    const restored = await activate(previous.digest, (await activeRelease(pool))!.head);
    expect(restored.response.status, JSON.stringify(restored.body)).toBe(200);
  }
}, 60_000);

for (const [outcome, withStatements] of [
  ['lost reply', false],
  ['native rollback', false],
  ['lost reply', true],
] as const) {
  const profile = withStatements ? 'Book with a keyword and quantity' : 'ordinary Subject';
  test(`${profile} POST reports a ${outcome} at COMMIT and recovers with the original key`, async () => {
    const key = randomUUID();
    const { route } = subjectTarget(routeKey, accounts.writer, key);
    const tag = withStatements
      ? (await createReadFixture({ type: 'skos:Concept', labels: { en: 'Retried Book keyword' } })).body.subject.id
      : undefined;
    const statement = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
    const input = {
      labels: { en: key },
      ...(withStatements && {
        statements: {
          'schema:keywords': [statement('schema:keywords', tag)],
          'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
        },
      }),
    };
    const post = () => create(input, JSON.stringify(key));
    const original = () =>
      admin.query(
        `SELECT s.subject_id, r.transaction_id FROM semantic.subject s
        JOIN core.receipt r ON r.partition_no = s.route / 16 AND r.transaction_id = s.recorded_transaction_id
        WHERE s.route = $1 AND s.canonical_name = $2 AND r.command_kind = 'subject.create'`,
        [route, key],
      );
    let faulted = false;
    let nativeRejection: unknown;
    const originals = new Map<pg.PoolClient, pg.PoolClient['query']>();
    const observe = (client: pg.PoolClient) => {
      if (originals.has(client)) return;
      originals.set(client, client.query);
      const query = client.query.bind(client);
      let settledSources = false;
      client.query = new Proxy(query, {
        apply(target, receiver, args) {
          const statement = typeof args[0] === 'string' ? args[0] : args[0]?.text;
          if (statement === 'SET CONSTRAINTS ALL IMMEDIATE') settledSources = true;
          if (!settledSources || faulted || statement !== 'COMMIT') return Reflect.apply(target, receiver, args);
          faulted = true;
          return (async () => {
            if (outcome === 'native rollback') {
              // This transaction's COMMIT receives the rejection directly from PostgreSQL.
              await query('CREATE TEMP TABLE commit_parent (id int PRIMARY KEY) ON COMMIT DROP');
              await query(
                'CREATE TEMP TABLE commit_probe (id int CONSTRAINT commit_probe_fk REFERENCES commit_parent DEFERRABLE INITIALLY DEFERRED) ON COMMIT DROP',
              );
              await query('SET CONSTRAINTS commit_probe_fk DEFERRED');
              await query('INSERT INTO commit_probe VALUES (1)');
              try {
                return await query('COMMIT');
              } catch (error) {
                nativeRejection = error;
                throw error;
              }
            }
            await query('COMMIT');
            throw new Error('Lost the committed Subject response');
          })();
        },
      });
    };
    pool.on('acquire', observe);
    try {
      const first = await post();
      expect(faulted).toBe(true);
      if (outcome === 'native rollback') expect(nativeRejection).toMatchObject({ code: '23503', severity: 'ERROR' });
      expect(first.response.status).toBe(500);
      const recorded = (await original()).rows;
      expect(recorded).toHaveLength(outcome === 'lost reply' ? 1 : 0);
      const recovered = await post();
      expect(recovered.response.status).toBe(201);
      const id = recovered.body.subject.id as string;
      expect(recovered.response.headers.get('location')).toBe(`/v1/subjects/${id}`);
      const rows = (await original()).rows;
      expect(rows).toEqual([{ subject_id: id, transaction_id: expect.any(String) }]);
      if (recorded.length) expect(rows).toEqual(recorded);
      if (withStatements) {
        expect(recovered.body.subject.statements['schema:keywords'][0].value.content).toBe(tag);
        expect(recovered.body.subject.statements['schema:wordCount'][0].value.content).toEqual({
          amount: '+100002',
          unit: '1',
        });
      }
      const repeated = await post();
      expect(repeated.body.subject.id).toBe(id);
      expect(repeated.bytes).toBe(recovered.bytes);
      expect((await original()).rows).toEqual(rows);
      expect(first.body).toMatchObject({
        code: 'internal_error',
        retryable: false,
        effect_status: outcome === 'lost reply' ? 'unknown' : 'not_applied',
      });
    } finally {
      pool.off('acquire', observe);
      for (const [client, original] of originals) client.query = original;
    }
  });
}

test('a queued creation checks the parent grant again after the competing writer releases its shard', async () => {
  const rawKey = randomUUID();
  const label = rawKey;
  const target = subjectTarget(routeKey, accounts.writer, rawKey);
  const parent = { route: 0, id: GLOBAL_CONTEXT };
  const holder = await admin.connect();
  let pending: ReturnType<typeof create> | undefined;
  try {
    expect(await beginIdentityBirthTransaction(holder, partitionOf(target.route))).toBe('writer');
    const { pid } = (await holder.query('SELECT pg_backend_pid() AS pid')).rows[0]!;
    pending = create({ labels: { en: label } }, JSON.stringify(rawKey));
    const waitForWriter = async () => {
      let waiting = false;
      const until = Date.now() + 1800;
      while (!waiting && Date.now() < until) {
        waiting = (
          await admin.query(
            "SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted AND $1::integer=ANY(pg_blocking_pids(pid))) AS waiting",
            [pid],
          )
        ).rows[0]!.waiting;
        if (!waiting) await Bun.sleep(10);
      }
      expect(waiting).toBe(true);
    };
    await waitForWriter();
    await realAccess.revoke(parent, 'writer', 'subject:create');
    await holder.query('ROLLBACK');
    expect((await pending).response.status).toBe(403);
    expect(
      (await admin.query('SELECT 1 FROM semantic.subject WHERE route=$1 AND canonical_name=$2', [target.route, label]))
        .rowCount,
    ).toBe(0);

    await realAccess.grant(parent, 'writer', 'subject:create');
    expect(await beginIdentityBirthTransaction(holder, partitionOf(target.route))).toBe('writer');
    pending = create({ labels: { en: label } }, JSON.stringify(rawKey));
    await waitForWriter();
    await holder.query('ROLLBACK');
    const resumed = await pending;
    expect(resumed.response.status).toBe(201);
    expect(resumed.response.headers.get('location')).toBe(`/v1/subjects/${resumed.body.subject.id}`);
    expect(
      (
        await admin.query('SELECT subject_id AS id FROM semantic.subject WHERE route=$1 AND canonical_name=$2', [
          target.route,
          label,
        ])
      ).rows,
    ).toEqual([{ id: resumed.body.subject.id }]);
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
    await pending?.catch(() => {});
    await realAccess.grant(parent, 'writer', 'subject:create');
  }
});

test('a fresh Book that exhausts its deadline inside a deferred source check rolls back before a receipt is committed', async () => {
  const rawKey = randomUUID();
  const key = JSON.stringify(rawKey);
  const label = 'Deferred source ' + rawKey;
  const { route } = subjectTarget(routeKey, accounts.writer, rawKey);
  await admin.query(`CREATE SEQUENCE public.book_source_check_calls;
    CREATE FUNCTION public.hold_book_source_check() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM nextval('public.book_source_check_calls'); PERFORM pg_sleep(4); RETURN NULL; END $$;
    CREATE CONSTRAINT TRIGGER hold_book_source_check AFTER INSERT ON semantic.subject DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW WHEN (NEW.route=${route}) EXECUTE FUNCTION public.hold_book_source_check()`);
  try {
    const delayed = await create({ labels: { en: label } }, key);
    expect((await admin.query('SELECT is_called FROM public.book_source_check_calls')).rows).toEqual([
      { is_called: true },
    ]);
    expect(delayed.body).toMatchObject({ status: 503, code: 'deadline_exceeded' });
  } finally {
    // Taking the table lock waits for the original backend's terminal outcome.
    await admin.query(
      'DROP TRIGGER hold_book_source_check ON semantic.subject; DROP FUNCTION public.hold_book_source_check(); DROP SEQUENCE public.book_source_check_calls',
    );
  }
  const persisted = () =>
    admin.query('SELECT subject_id FROM semantic.subject WHERE route=$1 AND canonical_name=$2', [route, label]);
  expect((await persisted()).rows).toEqual([]);
  const retry = await create({ labels: { en: label } }, key);
  expect(retry.response.status).toBe(201);
  const replay = await create({ labels: { en: label } }, key);
  expect(replay.response.status).toBe(201);
  expect(replay.body.subject.id).toBe(retry.body.subject.id);
  expect((await persisted()).rows).toEqual([{ subject_id: retry.body.subject.id }]);
}, 15_000);

test('a fresh Book publishes its first label on its original locked point and receipt replay leaves the publication intact', async () => {
  const key = JSON.stringify(randomUUID());
  const book = { labels: { en: 'Initial publication' } };
  const observer = observeSql(pool);
  try {
    const first = await create(book, key);
    expect(first.response.status).toBe(201);
    const id = first.body.subject.id as string;
    const point = async () =>
      (
        await admin.query(
          'SELECT readiness, generation::text, completed_position::text, change_position::text, public_effective_at, evidence, ctid::text AS version FROM semantic.subject_page_publication WHERE route=$1 AND subject_id=$2',
          [routeOf(id), id],
        )
      ).rows[0];
    const created = await point();
    expect(created).toMatchObject({
      readiness: 'ready',
      evidence: 'known',
      completed_position: '1',
      change_position: '1',
    });
    expect(created.public_effective_at).toBeInstanceOf(Date);
    const { rows: history } = await admin.query(
      `SELECT c.artifact_type, c.original_position::text, r.position::text
       FROM semantic.subject s
       JOIN core.receipt r ON (r.partition_no,r.transaction_id)=(s.route/16,s.recorded_transaction_id)
       JOIN core.record_history_source_set_copy c
         ON (c.partition_no,c.original_transaction)=(r.partition_no,r.transaction_id)
       WHERE (s.route,s.subject_id)=($1,$2)`,
      [routeOf(id), id],
    );
    expect(history.map(({ artifact_type }) => artifact_type)).toContain('command-receipt/v1');
    expect(history.map(({ artifact_type }) => artifact_type)).toContain('outbox-event/v1');
    expect(history.every(({ original_position, position }) => original_position === position)).toBe(true);
    const replay = await create(book, key);
    expect(replay.response.status).toBe(201);
    expect(replay.body.subject.id).toBe(id);
    expect(await point()).toEqual(created);
    const subjectReads = observer.records.filter(({ parameters }) => parameters.includes(id));
    expect(
      subjectReads.filter(({ statement }) => statement.includes('SELECT semantic.write_initial_subject_label_body')),
    ).toHaveLength(1);
    expect(
      subjectReads.filter(({ statement }) => statement === initializePublication['~standard'].query.text),
    ).toHaveLength(0);
    expect(subjectReads.filter(({ statement }) => statement === lockPublication['~standard'].query.text)).toHaveLength(
      0,
    );
    expect(observer.records.some(({ statement }) => statement.startsWith('WITH positioned AS ('))).toBe(false);
  } finally {
    await observer.close();
  }
}, 60_000);

test('a Book create and its replay spend once inside their single native permit', async () => {
  const admission = new Admission();
  const run = admission.run.bind(admission);
  let normalStages = 0;
  let spends = 0;
  let refuseNative = true;
  admission.run = async (lane, context, job) => {
    if (lane === 'normal') {
      normalStages++;
      if (refuseNative) throw new ProblemError('overloaded');
    }
    return run(lane, context, job);
  };
  const app = createKernel({
    pool,
    access: realAccess.access,
    tokens,
    receiptKeys,
    routeKey,
    writeRate: {
      ...realAccess.writeRate,
      spend(...args) {
        spends++;
        expect(admission.running.normal).toBe(1);
        return realAccess.writeRate.spend(...args);
      },
    },
    admission,
  });
  const observer = observeSql(pool);
  const key = JSON.stringify(randomUUID());
  const create = () =>
    app.handle(
      new Request('http://kernel.test/v1/subjects', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${realAccess.bearer('writer')}`,
          'content-type': 'application/json',
          'idempotency-key': key,
        },
        body: JSON.stringify({ type: 'schema:Book', labels: { en: 'Held outside native admission' } }),
      }),
    );
  try {
    const response = await create();
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'overloaded' });
    expect(normalStages).toBe(1);
    expect(spends).toBe(0);
    expect(
      observer.records.filter(({ statement }) => statement === globalReleaseHeads['~standard'].query.text),
    ).toEqual([]);
    refuseNative = false;
    const committed = await create();
    const replayed = await create();
    expect(committed.status).toBe(201);
    expect(replayed.status).toBe(201);
    expect(await replayed.text()).toBe(await committed.text());
    expect(normalStages).toBe(3);
    expect(spends).toBe(2);
  } finally {
    await observer.close();
  }
}, 30_000);

test('a create needs an account, a structured idempotency key, a valid item and the create grant', async () => {
  const book = { type: 'schema:Book', labels: { en: 'Kokoro' } };
  const anonymous = await call('POST', '/v1/subjects', { key: `"${randomUUID()}"`, body: book });
  expect(anonymous.response.status).toBe(401);
  expect(anonymous.body.code).toBe('authentication_required');
  expect(anonymous.response.headers.get('www-authenticate')).toBe('Bearer');

  for (const key of [undefined, 'unquoted', '""']) {
    const refused = await call('POST', '/v1/subjects', { token: 'writer', body: book, ...(key ? { key } : {}) });
    expect(refused.response.status).toBe(400);
    expect(refused.body.code).toBe('invalid_request');
  }

  const invalid = await create({ labels: { en: ' padded' } });
  expect(invalid.response.status).toBe(400);
  expect(invalid.body).toMatchObject({
    code: 'invalid_request',
    errors: [{ pointer: '/labels/en', code: 'invalid_format' }],
  });

  const key = `"${randomUUID()}"`;
  const forbidden = await create(book, key, 'reader');
  expect(forbidden.response.status).toBe(403);
  expect(forbidden.body).toMatchObject({ code: 'forbidden', effect_status: 'not_applied' });
  expect(realAccess.checks.at(-1)).toEqual({
    persona: 'reader',
    action: 'subject:create',
    resource: { route: 0, id: GLOBAL_CONTEXT },
  });
});

test('public Detail shares one normal permit and one current permission observation for its related labels', async () => {
  const property = 'schema:wordCount';
  const scalar = await createReadFixture({
    labels: { en: 'Single permit' },
    statements: {
      [property]: [{ property: { id: property }, value: { type: 'value', content: { amount: '+100002', unit: '1' } } }],
    },
  });
  const writer = await createReadFixture({ type: 'schema:Person', labels: { en: 'Public author' } });
  const hidden = await createReadFixture({ type: 'schema:Person', labels: { en: 'Hidden author' } });
  const writerId = writer.body.subject.id as string;
  const hiddenId = hidden.body.subject.id as string;
  const linked = await createReadFixture({
    labels: { en: 'Single permit with a related subject' },
    statements: { 'schema:author': [author(writerId), author(hiddenId)] },
  });
  const singleton = await createReadFixture({
    labels: { en: 'Single foreign disclosure' },
    statements: { 'schema:author': [author(writerId)] },
  });
  const concealed = await call('POST', `/v1/subjects/${hiddenId}:hide`, {
    token: 'moderator',
    key: `"${randomUUID()}"`,
    body: { reason: 'Keep the author hidden on the linked Detail.' },
  });
  expect(concealed.response.status).toBe(200);
  for (const created of [scalar, linked, singleton]) await catchUpLinks(created.body.subject.id);
  const admission = new Admission({ permits: 1, reserved: 1, queue: 2 });
  const prepare = spyOn(admission, 'prepare');
  const run = spyOn(admission, 'run');
  const app = createKernel({
    pool,
    access: (config) => createAccess({ ...config, auth: realAccess.auth }),
    tokens,
    receiptKeys,
    routeKey,
    admission,
  });
  const trace = observeSql(pool, true);
  const signedTraces: { start: number; end: number }[] = [];
  try {
    const singletonPath = `http://kernel.test/v1/subjects/${singleton.body.subject.id}`;
    const exact = await app.handle(new Request(singletonPath));
    expect(exact.status).toBe(200);
    const exactBody = await exact.text();
    expect(JSON.parse(exactBody).related[writerId]).toMatchObject({ labels: { en: 'Public author' }, cover: null });
    const packets = trace.records.filter(
      ({ preparedName }) => preparedName === 'semantic_book_detail_display_points_v1',
    );
    expect(packets).toHaveLength(2);
    expect(
      packets.map(({ parameters }) => JSON.parse(String(parameters[0])).map((key: { id: string }) => key.id)),
    ).toEqual([[singleton.body.subject.id], [writerId]]);
    expect(packets[0]!.statement).toBe(packets[1]!.statement);
    expect(
      trace.records.filter(({ statement }) => statement.startsWith('WITH identity_rows AS MATERIALIZED')),
    ).toHaveLength(0);
    const session = exact.headers.get(SESSION_HEADER)!;
    const causal = await app.handle(new Request(singletonPath, { headers: { [SESSION_HEADER]: session } }));
    expect(causal.status).toBe(200);
    expect(await causal.text()).toBe(exactBody);
    expect(causal.headers.get('etag')).toBe(exact.headers.get('etag'));
    expect(decodeSession(tokens, 'anonymous', causal.headers.get(SESSION_HEADER)!)).toEqual(
      decodeSession(tokens, 'anonymous', session),
    );

    const beforeReference = trace.hold({ statement: packets[1]!.statement, occurrence: 2 }, 'before');
    const inFlightSingleton = app.handle(new Request(singletonPath));
    try {
      await Promise.race([
        beforeReference.entered,
        inFlightSingleton.then(() => {
          throw new Error('Detail completed before its fresh reference read');
        }),
      ]);
      const hidden = await admin.query(
        "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)",
        [routeOf(writerId), writerId],
      );
      expect(hidden.rowCount).toBe(1);
      beforeReference.release();
      const withdrawn = await inFlightSingleton;
      expect(withdrawn.status).toBe(200);
      expect(await withdrawn.text()).not.toContain(writerId);
    } finally {
      beforeReference.release();
      await inFlightSingleton.catch(() => {});
      await admin.query(
        "UPDATE semantic.subject SET visibility='visible',security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)",
        [routeOf(writerId), writerId],
      );
    }

    for (const [created, related] of [
      [scalar, { [property]: { labels: bundledRelease.properties[property]!.labels } }],
      [linked, { [writerId]: { labels: { en: 'Public author' }, type: 'schema:Person' } }],
    ] as const) {
      const id = created.body.subject.id as string;
      const first = run.mock.calls.length;
      const firstStatement = trace.records.length;
      const path = `/v1/subjects/${id}`;
      const result = await app.handle(new Request(`http://kernel.test${path}`));
      expect(result.status).toBe(200);
      const response = await result.text();
      const body = JSON.parse(response);
      expect(body).toMatchObject({ subject: { id }, related });
      expect(body.related).not.toHaveProperty(hiddenId);
      expect(response).not.toContain(hiddenId);
      expect(run.mock.calls.slice(first).filter(([lane]) => lane === 'normal')).toHaveLength(1);
      expect(decodeSession(tokens, 'anonymous', result.headers.get(SESSION_HEADER)!)).toHaveLength(1);
      const statements = trace.records.slice(firstStatement);
      expect(statements.filter(({ statement }) => statement === subjectDetailSingleHolderSql)).toHaveLength(1);
      expect(
        statements.filter(({ statement }) => statement === readSubjectIdentity['~standard'].query.text),
      ).toHaveLength(0);
      expect(
        statements.filter(
          ({ statement, parameters }) =>
            statement === anonymousPermission['~standard'].query.text && JSON.stringify(parameters).includes(id),
        ),
      ).toHaveLength(0);
      expect(
        statements.filter(({ statement }) => statement === readLinkCheckpoint['~standard'].query.text),
      ).toHaveLength(0);
      expect(
        statements.filter(({ statement }) => statement === globalReleaseHeads['~standard'].query.text),
      ).toHaveLength(0);
      if (created === linked) {
        const authorBinding = ({ parameters }: (typeof statements)[number]) =>
          JSON.stringify(parameters, (_key, value) => (typeof value === 'bigint' ? value.toString() : value)).includes(
            writerId,
          );
        const labels = statements.findLastIndex(
          (execution) =>
            execution.statement.includes('definitions.digest AS "releaseDigest"') && authorBinding(execution),
        );
        const summary = statements.findIndex(
          (execution) =>
            [readSummaries['~standard'].query.text, readLanguageSummaries['~standard'].query.text].includes(
              execution.statement,
            ) && authorBinding(execution),
        );
        expect(labels).toBeGreaterThanOrEqual(0);
        expect(statements[labels]!.statement).toContain('AS "accessObservation"');
        expect(statements[labels]!.statement).toContain('FROM semantic.fact image');
        expect(summary).toBe(-1);
        expect(body.related[writerId]).toMatchObject({
          types: [...new Set(['schema:Person', ...bundledRelease.types['schema:Person']!.bases])],
          cover: null,
        });
        const connectionId = statements[labels]!.connectionId;
        const relatedRead = statements.slice(labels).filter((execution) => execution.connectionId === connectionId);
        const relatedCommit = relatedRead.findIndex((execution) => /^COMMIT/.test(execution.statement));
        expect(relatedCommit).toBeGreaterThan(0);
        const relatedSnapshot = relatedRead.slice(0, relatedCommit);
        expect(
          relatedSnapshot.some(({ statement }) => statement === activeReleasePointer['~standard'].query.text),
        ).toBe(false);
        expect(relatedSnapshot.some(({ statement }) => /^SET LOCAL plan_cache_mode/.test(statement))).toBe(false);
        expect(
          relatedSnapshot.filter(({ statement }) => statement === anonymousPermission['~standard'].query.text),
        ).toHaveLength(0);
        expect(relatedSnapshot.slice(1).some(({ statement }) => statement.includes('FROM core.partition'))).toBe(false);
        const beforeContinuation = trace.records.length;
        const continuation = await app.handle(
          new Request(`http://kernel.test${path}`, {
            headers: { [SESSION_HEADER]: result.headers.get(SESSION_HEADER)! },
          }),
        );
        expect(continuation.status).toBe(200);
        expect(await continuation.text()).toBe(response);
        expect(
          trace.records
            .slice(beforeContinuation)
            .some(({ statement }) => statement === readLinkCheckpoint['~standard'].query.text),
        ).toBe(true);
        const signedStart = run.mock.calls.length;
        const signedSqlStart = trace.records.length;
        const signed = await app.handle(
          new Request(`http://kernel.test${path}`, {
            headers: { authorization: `Bearer ${realAccess.bearer('reader')}` },
          }),
        );
        const signedBody = await signed.text();
        signedTraces.push({ start: signedSqlStart, end: trace.records.length });
        expect(signed.status, signedBody).toBe(200);
        expect(JSON.parse(signedBody)).toMatchObject({ subject: { id }, related });
        expect(JSON.parse(signedBody).related[writerId]).toEqual(body.related[writerId]);
        expect(
          trace.records
            .slice(signedSqlStart)
            .some(
              (execution) =>
                [readSummaries['~standard'].query.text, readLanguageSummaries['~standard'].query.text].includes(
                  execution.statement,
                ) && authorBinding(execution),
            ),
        ).toBe(true);
        expect(signedBody).not.toContain(hiddenId);
        expect(run.mock.calls.slice(signedStart).filter(([lane]) => lane === 'normal')).toHaveLength(1);
        const beforeWithdrawal = trace.records.length;
        const afterHolder = trace.hold({ statement: subjectDetailSingleHolderSql }, 'after');
        const inFlight = app.handle(new Request(`http://kernel.test${path}`));
        try {
          await Promise.race([
            afterHolder.entered,
            inFlight.then(() => {
              throw new Error('Detail returned before the holder query completed');
            }),
          ]);
          expect(
            trace.records.slice(beforeWithdrawal).some(({ statement }) => statement === subjectDetailSingleHolderSql),
          ).toBe(true);
          const result = await admin.query(
            "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)",
            [routeOf(writerId), writerId],
          );
          expect(result.rowCount).toBe(1);
          afterHolder.release();
          const withdrawn = await inFlight;
          expect(withdrawn.status).toBe(200);
          expect(await withdrawn.text()).not.toContain(writerId);
          const start = trace.records.length;
          const signedLater = await app.handle(
            new Request(`http://kernel.test${path}`, {
              headers: { authorization: `Bearer ${realAccess.bearer('reader')}` },
            }),
          );
          signedTraces.push({ start, end: trace.records.length });
          expect(signedLater.status).toBe(200);
          expect(await signedLater.text()).not.toContain(writerId);
        } finally {
          afterHolder.release();
          await inFlight.catch(() => {});
        }
      }
    }
    for (const { start, end } of signedTraces) {
      expect(
        trace.records
          .slice(start, end)
          .filter(
            ({ statement, preparedName }) =>
              statement === subjectDetailEligibilityBatchSql ||
              statement === subjectDetailEligibilityClockSql() ||
              preparedName === 'semantic_book_detail_display_points_v1',
          ),
      ).toHaveLength(0);
    }
    const anonymousStatements = trace.records.filter((_, index) =>
      signedTraces.every(({ start, end }) => index < start || index >= end),
    );
    expect(
      anonymousStatements.filter(({ statement }) =>
        statement.startsWith('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout'),
      ).length,
    ).toBeGreaterThanOrEqual(2);
    expect(anonymousStatements.filter(({ statement }) => statement === readRelatedVisibility.sql)).toHaveLength(0);
    expect(anonymousStatements.filter(({ statement }) => statement === releaseExists.sql)).toHaveLength(0);
  } finally {
    await trace.close();
  }
  expect(prepare.mock.calls[0]?.[2]).toEqual(expect.any(Function));
  expect(admission.running.normal).toBe(0);
  expect(admission.waiting).toBe(0);
}, 60_000);

test('distinct ready Details share holder reads and independently disclose their results', async () => {
  const writer = (await createReadFixture({ type: 'schema:Person', labels: { en: 'Batch author' } })).body.subject.id;
  const wordCount = (amount: string) => ({
    property: { id: 'schema:wordCount' },
    value: { type: 'value', content: { amount, unit: '1' } },
  });
  const book = (
    await createReadFixture({
      labels: { en: 'Batch Book' },
      statements: { 'schema:author': [author(writer)], 'schema:wordCount': [wordCount('+100001')] },
    })
  ).body.subject.id as string;
  let peer: string;
  do {
    peer = (
      await createReadFixture({
        labels: { en: 'Scalar batch peer' },
        statements: { 'schema:wordCount': [wordCount('+100002')] },
      })
    ).body.subject.id;
  } while (partitionOf(routeOf(book)!) === partitionOf(routeOf(peer)!));
  for (const id of [book, peer, writer]) await catchUpLinks(id);
  const policyTime = '2030-01-01T12:00:00.000Z';
  const app = createKernel({
    pool,
    access: realAccess.access,
    tokens,
    receiptKeys,
    routeKey,
    clock: () => new Date(policyTime),
  });
  const read = (id: string) => app.handle(new Request(`http://kernel.test/v1/subjects/${id}`));
  async function response(result: Response) {
    return {
      status: result.status,
      body: await result.text(),
      etag: result.headers.get('etag'),
      anchors: decodeSession(tokens, 'anonymous', result.headers.get(SESSION_HEADER)!),
    };
  }
  const initial = await read(book);
  const anchor = initial.headers.get(SESSION_HEADER)!;
  const expectedBook = await response(initial);
  const causal = await app.handle(
    new Request(`http://kernel.test/v1/subjects/${book}`, {
      headers: { [SESSION_HEADER]: anchor },
    }),
  );
  expect(await response(causal)).toEqual(expectedBook);
  const expectedPeer = await response(await read(peer));
  const expectedAuthor = await response(await read(writer));
  const trace = observeSql(pool);
  try {
    async function pair(ids: string[], afterHolder?: () => Promise<void>) {
      const start = trace.records.length;
      const compact = !ids.includes(writer);
      const opening = trace.hold({ statement: subjectDetailEligibilityBatchSql }, 'after');
      const holderSql = compact ? subjectDetailSingleHolderSql : subjectDetailHolderBatchSql;
      const holderRead = afterHolder && trace.hold({ statement: holderSql }, 'after');
      const replies = ids.map(read);
      async function reach(gate: Promise<unknown>, failure: string) {
        await Promise.race([
          gate,
          Promise.race(replies).then(() => {
            throw new Error(failure);
          }),
        ]);
      }
      try {
        await reach(opening.entered, 'Detail completed before both originals were ready');
        opening.release();
        if (holderRead) {
          await reach(holderRead.entered, 'Detail completed before the shared holder query');
          await afterHolder!();
          holderRead.release();
        }
        const values = await Promise.all(replies.map(async (reply) => response(await reply)));
        const executed = trace.records.slice(start);
        expect(executed.filter(({ statement }) => statement === permissionTime['~standard'].query.text)).toHaveLength(
          0,
        );
        for (const id of ids) {
          expect(
            executed.some(
              ({ statement, parameters }) =>
                statement === anonymousPermission['~standard'].query.text &&
                parameters.includes(policyTime) &&
                JSON.stringify(parameters).includes(id),
            ),
          ).toBe(!compact);
        }
        const prepared = executed.filter(({ statement }) => statement === subjectDetailEligibilityBatchSql);
        expect(prepared).toHaveLength(1);
        expect(executed.filter(({ statement }) => statement === subjectDetailEligibilityClockSql())).toHaveLength(0);
        const identity = executed.filter(({ statement }) => statement.startsWith('SELECT request.ordinal,identity.'));
        const holder = executed.filter(({ statement }) => statement === holderSql);
        expect(identity).toHaveLength(compact ? 0 : 1);
        expect(holder).toHaveLength(1);
        if (!compact) expect(holder[0]!.connectionId).toBe(identity[0]!.connectionId);
        for (const query of [...prepared, ...identity, ...holder]) {
          const keys = JSON.parse(String(query.parameters[0])) as { ordinal: number; subject_id: string }[];
          expect(keys.map(({ subject_id }) => subject_id).sort()).toEqual([...ids].sort());
          expect(keys.map(({ ordinal }) => ordinal)).toEqual([0, 1]);
        }
        for (const query of [readScalarHeads, readCompactScalars]) {
          const queries = executed.filter(
            ({ statement, connectionId }) =>
              connectionId === holder[0]!.connectionId &&
              (statement === query['~standard'].query.text || statement === query.sql),
          );
          // Both unedited, native holders are covered by the same authorized query.
          expect(queries).toHaveLength(0);
        }
        return values;
      } finally {
        opening.release();
        holderRead?.release();
        await Promise.allSettled(replies);
      }
    }
    // The meter owns each dispatch. It must never fund a peer's preparation.
    const metered = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query: (_sql, _parameters, dispatch) => dispatch(),
      },
      () => Promise.all([book, peer].map(async (id) => response(await read(id)))),
    );
    expect(metered).toEqual([expectedBook, expectedPeer]);
    expect(trace.records.filter(({ statement }) => statement === subjectDetailEligibilityClockSql())).toHaveLength(2);
    expect(trace.records.filter(({ statement }) => statement === subjectDetailEligibilityBatchSql)).toHaveLength(0);
    // A non-Book still requires the prior full holder snapshot and its independent ACL reads.
    expect(await pair([writer, peer])).toEqual([expectedAuthor, expectedPeer]);
    expect(await pair([book, peer])).toEqual([expectedBook, expectedPeer]);
    const [other, withdrawn] = await pair([peer, book], async () => {
      const result = await admin.query(
        "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)",
        [routeOf(writer), writer],
      );
      expect(result.rowCount).toBe(1);
    });
    expect(other).toEqual(expectedPeer);
    expect(withdrawn?.status).toBe(200);
    expect(withdrawn?.body).not.toContain(writer);
    expect(withdrawn).toEqual(await response(await read(book)));

    // The first phase issued two clocks. Changing only one Subject before
    // revalidation must leave the other request's authority and bytes intact.
    const prepared = trace.hold({ statement: subjectDetailEligibilityBatchSql }, 'after');
    const pending = [book, peer].map(read);
    try {
      await Promise.race([
        prepared.entered,
        Promise.race(pending).then(() => {
          throw new Error('Missing paired eligibility observation');
        }),
      ]);
      const changed = await admin.query(
        'UPDATE semantic.subject SET security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)',
        [routeOf(book), book],
      );
      expect(changed.rowCount).toBe(1);
      prepared.release();
      const [revoked, other] = await Promise.all(pending);
      expect(revoked!.status).toBe(404);
      expect(await revoked!.text()).not.toContain('Batch Book');
      expect(await response(other!)).toEqual(expectedPeer);
      expect(await response(await read(book))).toEqual(withdrawn!);
    } finally {
      prepared.release();
      await Promise.allSettled(pending);
    }
  } finally {
    await trace.close();
  }
}, 60_000);

test('expired public holder evidence reports unavailability without concealing an existing Book as absent', async () => {
  const book = await createReadFixture({ labels: { en: 'Expired observation' } });
  const id = book.body.subject.id as string;
  await catchUpLinks(id);
  const app = createKernel({ pool, access: realAccess.access, tokens, receiptKeys, routeKey });
  const read = () => app.handle(new Request(`http://kernel.test/v1/subjects/${id}`));
  expect((await read()).status).toBe(200);
  const trace = observeSql(pool);
  const held = trace.hold({ statement: subjectDetailSingleHolderSql }, 'after');
  const response = read();
  try {
    await Promise.race([
      held.entered,
      response.then(() => {
        throw new Error('Expected the public holder statement');
      }),
    ]);
    await Bun.sleep(ACCESS_EVIDENCE_TTL_MS + 50);
    held.release();
    const expired = await response;
    expect(expired.status).toBe(503);
    expect(await expired.json()).toMatchObject({ code: 'deadline_exceeded' });
    expect((await read()).status).toBe(200);
  } finally {
    held.release();
    await response;
    await trace.close();
  }
}, 30_000);

test('queued anonymous Detail shares one read while later arrivals observe a committed hide', async () => {
  const book = await createReadFixture({ labels: { en: 'Read before withdrawal' } });
  const id = book.body.subject.id as string;
  await catchUpLinks(id);
  const admission = new Admission({ permits: 1, reserved: 1, queue: 2, normalQueue: 2 });
  const app = createKernel({
    pool,
    access: realAccess.access,
    tokens,
    receiptKeys,
    routeKey,
    admission,
    subjectReading: composeSubjectReadingApplication(),
  });
  const trace = observeSql(pool);
  const identity = readSubjectIdentity['~standard'].query.text;
  const afterIdentity = trace.hold({ statement: subjectDetailSingleHolderSql }, 'after');
  const blocker = Promise.withResolvers<void>();
  const held = admission.run('normal', { deadline: Date.now() + 12_000 }, () => blocker.promise);
  const requests: Promise<Response>[] = [];
  function request(signal?: AbortSignal) {
    const response = app.handle(new Request(`http://kernel.test/v1/subjects/${id}`, signal ? { signal } : undefined));
    requests.push(response);
    return response;
  }
  async function waitForQueue(expected: number) {
    const deadline = performance.now() + 2000;
    while (admission.waitingNormal !== expected && performance.now() < deadline) await Bun.sleep(1);
    expect(admission.waitingNormal).toBe(expected);
  }
  try {
    const first = request();
    await waitForQueue(1);
    const abandon = new AbortController();
    const cancelled = request(abandon.signal);
    await waitForQueue(2);
    abandon.abort();
    await waitForQueue(1);
    expect(
      await cancelled.then(
        (response) => response.text(),
        () => '',
      ),
    ).not.toContain(id);
    expect(trace.records.filter(({ statement }) => statement === identity)).toHaveLength(0);
    expect(trace.records.filter(({ statement }) => statement === subjectDetailSingleHolderSql)).toHaveLength(0);
    const waiting = request();
    await waitForQueue(2);
    expect((await request()).status).toBe(503);

    blocker.resolve();
    await Promise.race([
      afterIdentity.entered,
      first.then(() => {
        throw new Error('Detail completed before its authorized holder');
      }),
    ]);
    expect(admission.waitingNormal).toBe(0);
    expect(trace.records.filter(({ statement }) => statement === subjectDetailSingleHolderSql)).toHaveLength(1);
    const hidden = await admin.query(
      "UPDATE semantic.subject SET visibility='hidden', security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)",
      [routeOf(id), id],
    );
    expect(hidden.rowCount).toBe(1);
    const later = request();
    await waitForQueue(1);
    afterIdentity.release();

    const [original, joined, withdrawn] = await Promise.all([first, waiting, later]);
    expect([original.status, joined.status, withdrawn.status]).toEqual([200, 200, 404]);
    expect(await joined.text()).toBe(await original.text());
    for (const header of ['etag', 'cache-control', 'content-type', SESSION_HEADER])
      expect(joined.headers.get(header)).toBe(original.headers.get(header));
    expect(trace.records.filter(({ statement }) => statement === subjectDetailSingleHolderSql)).toHaveLength(1);
    expect(trace.records.filter(({ statement }) => statement === identity)).toHaveLength(1);
    expect(admission.waiting).toBe(0);
    expect(admission.running.normal).toBe(0);
  } finally {
    blocker.resolve();
    afterIdentity.release();
    await Promise.allSettled([held, ...requests]);
    await trace.close();
  }
});

test('a visible Book cannot reuse a prepared public floor across a security revision', async () => {
  const book = await createReadFixture({ labels: { en: 'Changed public eligibility' } });
  const id = book.body.subject.id as string;
  await catchUpLinks(id);
  const trace = observeSql(pool);
  const prepared = trace.hold({ statement: subjectDetailEligibilityClockSql() }, 'after');
  const read = () => call('GET', `/v1/subjects/${id}`);
  const initial = read();
  try {
    await Promise.race([
      prepared.entered,
      initial.then(() => {
        throw new Error('Detail skipped public eligibility preparation');
      }),
    ]);
    const changed = await admin.query(
      'UPDATE semantic.subject SET security_revision=security_revision+1 WHERE (route,subject_id)=($1,$2)',
      [routeOf(id), id],
    );
    expect(changed.rowCount).toBe(1);
    prepared.release();
    const stale = await initial;
    expect(stale.response.status).toBe(404);
    expect(stale.bytes).not.toContain('Changed public eligibility');
    expect(trace.records.filter(({ statement }) => statement === subjectDetailSingleHolderSql)).toHaveLength(1);
    const current = await read();
    expect(current.response.status).toBe(200);
    expect(current.body.subject.labels.en).toBe('Changed public eligibility');
    expect(trace.records.filter(({ statement }) => statement === subjectDetailSingleHolderSql)).toHaveLength(1);
  } finally {
    prepared.release();
    await initial.catch(() => {});
    await trace.close();
  }
});

test('a read returns the subject, its session token and the labels of its properties and readable subjects', async () => {
  const authorFixture = await createReadFixture({ type: 'schema:Person', labels: { en: 'Natsume Sōseki' } });
  const soseki = authorFixture.body.subject.id as string;
  const secret = (await createReadFixture({ type: 'schema:Person', labels: { en: 'Unreadable' } })).body.subject
    .id as string;
  const source = { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.org/kokoro' } };
  const created = await createReadFixture({
    type: 'schema:Book',
    labels: { en: 'Kokoro' },
    statements: { 'schema:author': [{ ...author(soseki), references: [{ parts: [source] }] }, author(secret)] },
  });
  const id = created.body.subject.id as string;
  const hidden = await call('POST', `/v1/subjects/${secret}:hide`, {
    token: 'moderator',
    key: `"${randomUUID()}"`,
    body: { reason: 'Hidden for the read test.' },
  });
  expect(hidden.response.status).toBe(200);

  await catchUpLinks(id);
  const page = { language: 'en', limit: '12', context: GLOBAL_CONTEXT };
  const relations = await call(
    'GET',
    `/v1/subjects/${id}/relations?${new URLSearchParams({ ...page, property: 'schema:author' })}`,
  );
  expect(relations.response.status).toBe(200);
  expect(relations.body.relations.map((relation: any) => relation.target)).toEqual([soseki]);
  const inbound = await call(
    'GET',
    `/v1/subjects/${soseki}/links?${new URLSearchParams({ ...page, property: 'schema:author' })}`,
  );
  expect(inbound.response.status).toBe(200);
  expect(inbound.body.links.map((link: any) => [link.subject, link.property])).toEqual([[id, 'schema:author']]);
  const emptyRelations = await call(
    'GET',
    `/v1/subjects/${id}/relations?${new URLSearchParams({ ...page, property: 'schema:exampleOfWork' })}`,
  );
  expect(emptyRelations.response.status).toBe(200);
  expect(emptyRelations.body.relations).toEqual([]);
  const emptyInbound = await call(
    'GET',
    `/v1/subjects/${soseki}/links?${new URLSearchParams({ ...page, property: 'rezics:alternativeVersion' })}`,
  );
  expect(emptyInbound.response.status).toBe(200);
  expect(emptyInbound.body.links).toEqual([]);

  const read = await call('GET', `/v1/subjects/${id}`, { session: created.response.headers.get(SESSION_HEADER)! });
  expect(read.response.status).toBe(200);
  expect(read.response.headers.get('etag')).toBe('"1"');
  expect(read.body.subject).toEqual({
    ...created.body.subject,
    statements: { 'schema:author': [created.body.subject.statements['schema:author'][0]] },
  });
  expect(read.body.account).toBeNull();
  expect(read.body.related).toEqual({
    'schema:author': { labels: bundledRelease.properties['schema:author']!.labels },
    'schema:url': { labels: bundledRelease.properties['schema:url']!.labels },
    [soseki]: {
      labels: { en: 'Natsume Sōseki' },
      type: 'schema:Person',
      types: ['schema:Person', ...bundledRelease.types['schema:Person']!.bases],
      cover: null,
    },
  });
  expect(decodeSession(tokens, 'anonymous', read.response.headers.get(SESSION_HEADER)!)).toHaveLength(1);
  expect(
    realAccess.readChecks.filter(({ action }) => action === 'subject:read').map(({ resource }) => resource.id),
  ).toEqual(expect.arrayContaining([id, soseki]));
  expect(
    realAccess.readChecks.filter(({ action }) => action === 'subject:read').map(({ resource }) => resource.id),
  ).not.toContain(secret);

  const platform = (await createReadFixture({ type: 'skos:Concept', labels: { en: 'Test platform' } })).body.subject
    .id as string;
  const gamePlatform = {
    property: { id: 'schema:gamePlatform' },
    value: { type: 'value', content: platform },
    qualifiers: [{ property: { id: 'schema:inLanguage' }, value: { type: 'value', content: 'ja' } }],
    references: [
      {
        parts: [
          { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.org/vn-platform' } },
        ],
      },
    ],
  };
  const game = await createReadFixture({
    type: 'schema:VideoGame',
    labels: { en: 'VN game work' },
    statements: { 'schema:gamePlatform': [gamePlatform] },
  });
  const gameId = game.body.subject.id as string;
  await catchUpLinks(gameId);
  const reader = await call(
    'GET',
    `/v1/subjects/${gameId}?${new URLSearchParams({
      context: GLOBAL_CONTEXT,
      language: 'en',
      includeViewerActions: 'true',
    })}`,
  );
  expect(reader.response.status).toBe(200);
  expect(reader.body.subject).toMatchObject({ id: gameId, type: 'schema:VideoGame' });
  expect(reader.body.subject.release).toBe(game.body.subject.release);
  expect(reader.body.subject.statements).toEqual(game.body.subject.statements);
  expect(reader.body.related[platform]).toMatchObject({
    labels: { en: 'Test platform' },
    type: 'skos:Concept',
    types: expect.arrayContaining(['skos:Concept']),
    cover: null,
  });
  expect(reader.body.viewerActions).toEqual({ state: 'available', actions: [] });
  expect(
    realAccess.readChecks.filter(({ action }) => action === 'subject:read').map(({ resource }) => resource.id),
  ).toEqual(expect.arrayContaining([gameId, platform]));
});

test('anonymous inverse relation pages keep current summaries and continuation across source homes', async () => {
  const authorFixture = await createReadFixture({ type: 'schema:Person', labels: { en: 'Cross-home author' } });
  const person = authorFixture.body.subject.id as string;
  const homes = new Set<number>();
  const books: string[] = [];
  for (let index = 0; index < 3; index++) {
    let key = '';
    for (let attempt = 0; attempt < 10_000; attempt++) {
      const value = randomUUID();
      const home = partitionOf(subjectTarget(routeKey, accounts.readFixtureWriter, value).route);
      if (homes.has(home)) continue;
      homes.add(home);
      key = `"${value}"`;
      break;
    }
    if (!key) throw new Error('Unable to select distinct source homes for the inverse page fixture');
    const created = await createReadFixture(
      {
        labels: { en: `Cross-home book ${index}` },
        statements: { 'schema:author': [author(person)] },
      },
      key,
    );
    const id = created.body.subject.id as string;
    books.push(id);
    await catchUpLinks(id);
  }

  const query = new URLSearchParams({ property: 'schema:author', language: 'en', limit: '2' });
  const path = `/v1/subjects/${person}/links?${query}`;
  const first = await call('GET', path);
  expect(first.response.status).toBe(200);
  expect(first.body.links).toHaveLength(2);
  expect(first.body.next).toBeString();
  const second = await call('GET', `${path}&${new URLSearchParams({ cursor: first.body.next })}`);
  expect(second.response.status).toBe(200);
  expect(second.body.links).toHaveLength(1);
  expect(second.body.next).toBeNull();
  const links = [...first.body.links, ...second.body.links];
  expect(new Set(links.map((link) => link.subject))).toEqual(new Set(books));
  expect(links.every((link) => link.summary?.type === 'schema:Book' && link.label.startsWith('Cross-home book '))).toBe(
    true,
  );
});

test('a malformed, missing or unreadable subject is the same 404', async () => {
  const person = await createReadFixture({ type: 'schema:Person', labels: { en: 'Sanshirō' } });
  const id = person.body.subject.id as string;
  const hidden = await call('POST', `/v1/subjects/${id}:hide`, {
    token: 'moderator',
    key: `"${randomUUID()}"`,
    body: { reason: 'Hidden for the 404 test.' },
  });
  expect(hidden.response.status).toBe(200);
  const answers = await Promise.all(
    ['not-an-id', newId(0x0042), id].map((subject) => call('GET', `/v1/subjects/${subject}`, { token: 'reader' })),
  );
  for (const { response, body } of answers) {
    expect(response.status).toBe(404);
    expect(response.headers.get(SESSION_HEADER)).toBeNull();
    const { request_id: _, ...problem } = body;
    expect(problem).toEqual({
      type: 'https://rezics.com/problems/not_found',
      title: 'Not Found',
      status: 404,
      code: 'not_found',
      retryable: false,
      effect_status: 'not_applicable',
    });
  }
});

test('the kernel contract documents both subject operations with their actions and problems', () => {
  const paths = committedOpenApi().paths;
  const created = paths['/v1/subjects']!.post!;
  expect(created).toMatchObject({
    operationId: 'subject.create',
    'x-action': 'subject:create',
    security: [{ bearerAuth: [] }],
  });
  expect(Object.keys(created.responses!).sort()).toEqual([
    '201',
    '400',
    '401',
    '403',
    '413',
    '422',
    '429',
    '500',
    '503',
  ]);
  expect(created.parameters).toEqual(
    expect.arrayContaining([expect.objectContaining({ in: 'header', name: 'idempotency-key', required: true })]),
  );
  const read = paths['/v1/subjects/{id}']!.get!;
  expect(read).toMatchObject({
    operationId: 'subject.get',
    'x-action': 'subject:read',
    security: [{ bearerAuth: [] }, {}],
  });
  expect(Object.keys(read.responses!).sort()).toEqual(['200', '308', '400', '401', '403', '404', '409', '500', '503']);
});
