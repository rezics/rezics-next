import { suspendAccount } from '../support/native-suspension-driver.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { deletionBody as body, deletionPosts } from './support/post-deletion.ts';
import { types } from 'pg';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import readOwnCompletion from '../../src/command/read-own-completion.sql';
import readReceipt from '../../src/command/read-receipt.sql';
import { nativeReceiptKeyCandidates } from '../../src/command/receipt-key.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { clearErasedPostRevisions } from '../../src/content/erased-post-cleanup.ts';
import erase from '../../src/content/erase-content.sql';
import nullRevisions from '../../src/content/null-erased-revisions.sql';
import readScope from '../../src/content/read-erasure-scope.sql';
import { createKernel } from '../../src/http/kernel.ts';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { checkGrowth, openGrowthDatabase, seed, type Population } from '../support/growth.ts';
import { observeSql } from './support/sql-observer.ts';
import { openContentHttpAuth } from './support/http-auth.ts';
import { assertSetupResponse } from './support/setup-response.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { SUBJECT_THREAD_EVENT_FIELDS } from '../support/subject-thread-event.ts';

const route = 0x6b21;
const routeKey = new Uint8Array(32).fill(7);
const author = newId(0x7311);
const other = newId(0x7311);
const moderator = newId(0x7311);
const suspended = newId(0x7311);
const actions = ['post:delete', 'post:read', 'thread:read', 'board:read', 'moderation:takedown'];
let fixture: ReturnType<typeof deletionPosts>;
let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
let app: ReturnType<typeof createKernel>;
let auth: Awaited<ReturnType<typeof openContentHttpAuth>>;
let observer: ReturnType<typeof observeSql>;
let bearers: Map<string, string>;

beforeAll(async () => {
  db = await openGrowthDatabase();
  fixture = deletionPosts(db.admin, route, author, moderator);
  observer = observeSql(db.pool);
  auth = await openContentHttpAuth(db.admin, { web: actions }, 'https://author-delete.auth.test');
  bearers = await auth.accounts([author, other, moderator, suspended]);
  app = createKernel({
    pool: db.pool,
    routeKey,
    receiptKeys: testReceiptKeys(),
    writeRate: createWriteRateLimiter({ secret: 'author-delete-test-only-rate-secret-at-least-32-bytes' }),
    access: auth.access,
  });
});
afterAll(async () => {
  await closeDatabaseResources(
    () => observer?.close(),
    () => auth?.close(),
    () => db?.close(),
  );
});

function request(path: string, method = 'GET', account: string | null = null, key = randomUUID()) {
  return app.handle(
    new Request(`http://kernel.test/v1${path}`, {
      method,
      headers: {
        ...(account ? { authorization: `Bearer ${bearers.get(account)!}` } : {}),
        ...(method === 'DELETE' ? { 'Idempotency-Key': JSON.stringify(key) } : {}),
      },
    }),
  );
}
test('a terminal purge resumes only after acknowledged media and clears the native cursor on completion', async () => {
  const { post } = await fixture(author, 105);
  const key = [route, post];
  await db.admin.query(
    `UPDATE content.post SET availability='erased', deleted_at=statement_timestamp(), purge_started_at=statement_timestamp()
     WHERE route=$1 AND post_id=$2`,
    key,
  );
  const progress = async () =>
    (
      await db.admin.query(
        `SELECT purge_completed, purge_after_revision_id, purge_after_at::text
     FROM content.post WHERE route=$1 AND post_id=$2`,
        key,
      )
    ).rows[0];
  const input = { postId: post, accountErasure: true, collectPageSizes: false } as const;
  let deliveries = 0;
  const interrupt = (stopAt: number) =>
    clearErasedPostRevisions(
      db.pool,
      input,
      () => Date.now() + 20_000,
      () => new Date(),
      async (name, action) => {
        if (name.includes(':media:') && ++deliveries === stopAt) throw new Error('Interrupted media cleanup');
        return action();
      },
    );
  await expect(interrupt(100)).rejects.toThrow('Interrupted media cleanup');
  expect(await progress()).toEqual({ purge_completed: false, purge_after_revision_id: null, purge_after_at: null });
  deliveries = 0;
  await expect(interrupt(101)).rejects.toThrow('Interrupted media cleanup');
  expect(await progress()).toEqual({
    purge_completed: false,
    purge_after_revision_id: expect.any(String),
    purge_after_at: expect.any(String),
  });
  deliveries = 0;
  expect(await interrupt(0)).toEqual({ pageSizes: [], clearedRevisions: 0 });
  expect(deliveries).toBe(5);
  expect(await progress()).toEqual({ purge_completed: true, purge_after_revision_id: null, purge_after_at: null });
  expect(
    (
      await db.admin.query(
        "SELECT revision_id FROM content.revision WHERE route=$1 AND post_id=$2 AND availability='erased'",
        key,
      )
    ).rowCount,
  ).toBe(105);
});

test('an author deletes their own post: removed slots preserve replies and neither removal nor late cleanup clears a revision', async () => {
  const f = await fixture(author, 205);
  const { post: reply } = await fixture(other, 1, f);
  const beforeRequest = new Request(`http://kernel.test/v1/threads/${f.thread}/posts`);
  const before = await (await assertSetupResponse(await app.handle(beforeRequest), beforeRequest, 200)).json();
  const key = randomUUID();
  const start = observer.records.length;
  const deleted = await request(`/posts/${f.post}`, 'DELETE', author, key);
  expect(deleted.status).toBe(204);
  expect(await deleted.text()).toBe('');
  expect(deleted.headers.get(SESSION_HEADER)).not.toBeNull();
  const executions = observer.records.slice(start);
  const statements = executions.map((row) => row.statement);
  // Discovery preparation preflights the receipt; the actual tombstone command
  // authorizes again at its own T. Each phase observes the scope exactly once.
  // .run() adds Reylo's source comment at dispatch; .sql is the uncommented text.
  const completionProbe = readOwnCompletion['~standard'].query.text;
  const receiptProbe = readReceipt['~standard'].query.text;
  const phases: string[][] = [];
  const active = new Map<number, string[]>();
  for (const { statement, connectionId } of executions) {
    if (statement.startsWith('BEGIN')) active.set(connectionId, []);
    const phase = active.get(connectionId);
    phase?.push(statement);
    if (statement === 'COMMIT' || statement === 'ROLLBACK') {
      if (phase?.includes(readScope.sql))
        phases.push(
          phase.filter((sql) =>
            [readScope.sql, completionProbe, receiptProbe, erase.sql].some((expected) => expected === sql),
          ),
        );
      active.delete(connectionId);
    }
  }
  expect(phases).toEqual([
    [readScope.sql, completionProbe],
    [readScope.sql, receiptProbe, erase.sql],
  ]);
  const probes = executions.filter(({ statement }) => statement === completionProbe || statement === receiptProbe);
  expect(probes).toHaveLength(2);
  for (const { parameters } of probes) {
    expect(parameters.slice(0, 4)).toEqual([partitionOf(route), 'account', author, 'content.post:delete']);
    const encoded = parameters[4];
    // PostgreSQL text-array OID: Reylo encodes arrays before entering the driver.
    const candidates =
      typeof encoded === 'string'
        ? types.getTypeParser(1009 as Parameters<typeof types.getTypeParser>[0], 'text')(encoded)
        : encoded;
    expect(candidates).toEqual(nativeReceiptKeyCandidates(db.pool, 'content.post:delete', author, key));
  }
  expect(statements.filter((sql) => sql === erase.sql)).toHaveLength(1);
  expect(statements).not.toContain(nullRevisions.sql);
  expect(
    (
      await db.admin.query(
        'SELECT count(*)::int AS n FROM content.revision WHERE route=$1 AND post_id=$2 AND body IS NOT NULL',
        [route, f.post],
      )
    ).rows[0].n,
  ).toBe(205);
  const after = await (await request(`/threads/${f.thread}/posts`)).json();
  expect(after.posts.map((post: { id: string }) => post.id)).toEqual(
    before.posts.map((post: { id: string }) => post.id),
  );
  expect(after.posts[0]).toMatchObject({ id: f.post, removed: true, body: null });
  expect(after.posts[1]).toMatchObject({ id: reply, parentId: f.post, availability: 'available' });
  expect(JSON.stringify(after.posts[0])).not.toContain('Authored sentinel');
  const thread = await (await request(`/threads/${f.thread}`)).json();
  expect(thread.thread).toMatchObject({ id: f.thread, title: null, firstPost: { removed: true, body: null } });
  expect((await (await request(`/posts/${f.post}`)).json()).post).toMatchObject({ removed: true, body: null });
  expect(await (await request(`/posts/${f.post}/revisions`, 'GET', author)).json()).toEqual({
    revisions: [],
    next: null,
  });
  expect((await request(`/posts/${f.post}/revisions/${f.revision}`, 'GET', author)).status).toBe(404);
  const { pageSizes: sizes } = await clearErasedPostRevisions(
    db.pool,
    { postId: f.post },
    Date.now() + 10_000,
    () => new Date(Date.now() + 31 * 86400000),
  );
  expect(sizes).toEqual([]);
  expect(
    (
      await db.admin.query(
        `SELECT count(*)::int AS n FROM content.revision WHERE route=$1 AND post_id=$2
    AND (body IS NULL OR search_text IS NULL OR availability <> 'available')`,
        [route, f.post],
      )
    ).rows[0].n,
  ).toBe(0);
  const stored = await db.admin.query(
    'SELECT * FROM content.revision WHERE route=$1 AND post_id=$2 ORDER BY recorded_at,revision_id',
    [route, f.post],
  );
  const replay = await clearErasedPostRevisions(
    db.pool,
    { postId: f.post },
    Date.now() + 10_000,
    () => new Date(Date.now() + 31 * 86400000),
  );
  expect(replay.clearedRevisions).toBe(0);
  expect(
    (
      await db.admin.query(
        'SELECT * FROM content.revision WHERE route=$1 AND post_id=$2 ORDER BY recorded_at,revision_id',
        [route, f.post],
      )
    ).rows,
  ).toEqual(stored.rows);
  expect((await request(`/posts/${reply}`)).status).toBe(200);
});

test('another account, a moderator without post:delete, anonymous and suspended accounts delete nothing; replay returns the stored outcome', async () => {
  const f = await fixture();
  const s = await fixture(suspended);
  await suspendAccount(db.admin, suspended);
  for (const [account, target, status] of [
    [other, f.post, 403],
    [moderator, f.post, 403],
    [null, f.post, 401],
    [suspended, s.post, 401],
  ] as const) {
    expect((await request(`/posts/${target}`, 'DELETE', account)).status).toBe(status);
    expect(
      (
        await db.admin.query(
          'SELECT availability,security_revision::text FROM content.post WHERE route=$1 AND post_id=$2',
          [route, target],
        )
      ).rows[0],
    ).toEqual({ availability: 'available', security_revision: '1' });
  }
  const key = randomUUID();
  const deleted = await request(`/posts/${f.post}`, 'DELETE', author, key);
  expect(deleted.status).toBe(204);
  const outcome = (
    await db.admin.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [partitionOf(route)])
  ).rows[0];
  const replay = await request(`/posts/${f.post}`, 'DELETE', author, key);
  expect(replay.status).toBe(204);
  expect(await replay.text()).toBe('');
  expect(replay.headers.get(SESSION_HEADER)).toBe(deleted.headers.get(SESSION_HEADER));
  expect(
    (await db.admin.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [partitionOf(route)]))
      .rows[0],
  ).toEqual(outcome);
});

test('delete is one bounded tombstone with one Trash registration regardless of history size', async () => {
  const neighbour = await fixture();
  const population: Population = {
    name: 'author-delete-neighbours',
    hotPartition: partitionOf(route),
    hotShare: 1,
    rows: ({ ordinal }) => {
      const post = newId(route),
        revision = newId(route),
        account = newId(routeOf(author)!),
        group = newId(routeOf(author)!);
      const position = 1000 + ordinal * 10;
      const grant = {
        route,
        resource_id: post,
        subject_id: author,
        valid: '(,)',
        transaction_id: revision,
      };
      return {
        // Grow the parent relation too, so point reads use its index at every scale.
        'content.thread': [
          {
            route,
            thread_id: post,
            author_account_id: author,
            board_id: neighbour.board,
            publication_place_id: SUBJECT_THREAD_EVENT_FIELDS.placeId,
            title: 'Neighbour thread',
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: revision,
          },
        ],
        'content.post': [
          {
            route,
            thread_id: neighbour.thread,
            post_id: post,
            author_account_id: author,
            head_revision_id: revision,
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: revision,
          },
        ],
        'content.revision': [
          {
            route,
            thread_id: neighbour.thread,
            post_id: post,
            revision_id: revision,
            body,
            body_sha256: createHash('sha256').update(body).digest(),
            search_text: 'Neighbour',
            licence: 'CC-BY-4.0',
            subject_ids: [],
            board_id: neighbour.board,
            availability: 'available',
            recorded_transaction_id: revision,
          },
        ],
        // Unrelated native Access rows keep point probes honest at every scale.
        'access.account': [
          { route: routeOf(account), account_id: account, kind: 'actor', state: 'active', transaction_id: revision },
          { route: routeOf(group), account_id: group, kind: 'organization', state: 'active', transaction_id: revision },
        ],
        'access.membership_inverse': [
          {
            route: routeOf(account),
            account_id: account,
            kind: 'organization',
            group_id: group,
            reservation_id: revision,
            transaction_id: revision,
          },
        ],
        'access.organization_member': [
          {
            route: routeOf(group),
            organization_id: group,
            member_account_id: account,
            role: 'owner',
            valid: '(,)',
            transaction_id: revision,
          },
        ],
        'access.resource_grant': [{ ...grant, action: 'post:delete' }],
        'access.resource_role_grant': [{ ...grant, grant_role: 'content.post.owner' }],
        'access.resource_denial': [{ ...grant, action: 'post:delete', reason: 'resource' }],
        'access.write_rate_counter': [
          {
            route: routeOf(account),
            identity_digest: createHash('sha256').update(account).digest('hex'),
            family: 'content',
            count: 1,
            expires_at: '2099-01-01T00:00:00Z',
          },
        ],
        'core.receipt': [
          {
            partition_no: partitionOf(route),
            principal_kind: 'account',
            principal_id: author,
            command_kind: 'content.post:delete',
            idempotency_key: post,
            request_digest: Buffer.alloc(32),
            epoch: 1,
            position,
            transaction_id: revision,
            response: { postId: post },
          },
        ],
        'core.outbox': [
          {
            partition_no: partitionOf(route),
            position,
            event_seq: 0,
            event_count: 1,
            epoch: 1,
            id: revision,
            type: 'com.rezics.content.post.created.v1',
            subject: post,
            data: {
              threadId: neighbour.thread,
              itemId: post,
              revisionId: revision,
              actorId: author,
              ...SUBJECT_THREAD_EVENT_FIELDS,
            },
          },
        ],
        'editorial.write_basis': [
          {
            partition_no: partitionOf(route),
            transaction_id: revision,
            epoch: 1,
            position,
            principal_kind: 'account',
            principal_id: author,
            client_id: 'web',
          },
        ],
      };
    },
    async finish(admin, range) {
      await admin.query('UPDATE core.partition SET position = GREATEST(position, $2) WHERE partition_no = $1', [
        partitionOf(route),
        1000 + range.to * 10,
      ]);
    },
  };
  let probe: Awaited<ReturnType<typeof fixture>>;
  let warmupProbe: Awaited<ReturnType<typeof fixture>>;
  const bounds = { rows: 'constant', statements: 'constant', blocks: 'logarithmic' } as const;
  const report = await checkGrowth(db, {
    name: 'Author post delete',
    rule: 'series',
    // Content Cost: two scope seeks and two tombstone/parent seeks; Access P/Q:
    // two account observations, account/inverse preparation and 13 local/Global formula probes;
    // command C: receipt, basis, outbox and receipt write; one write-rate counter.
    indexProbes: 4 + 2 + 2 + 13 + 4 + 1,
    scales: [256, 1024, 4096],
    bounds,
    repetitions: 1,
    async grow(_database, scale, previous) {
      await seed(db, population, { from: previous, to: scale });
      probe = await fixture(author, 205, neighbour);
      warmupProbe = await fixture(author, 205, neighbour);
    },
    async warmup() {
      expect((await request(`/posts/${warmupProbe.post}`, 'DELETE', author)).status).toBe(204);
    },
    async operation() {
      const start = observer.records.length;
      expect((await request(`/posts/${probe.post}`, 'DELETE', author)).status).toBe(204);
      const sql = observer.records.slice(start).map((row) => row.statement);
      expect(sql.filter((statement) => statement === erase.sql)).toHaveLength(1);
      expect(sql).not.toContain(nullRevisions.sql);
    },
  });
  expect(report.samples.map(({ scale }) => scale)).toEqual([256, 1024, 4096]);
  for (const { cost } of report.samples) {
    expect(cost.rows).toBeGreaterThan(0);
    expect(cost.statements).toBeGreaterThan(0);
  }
});
