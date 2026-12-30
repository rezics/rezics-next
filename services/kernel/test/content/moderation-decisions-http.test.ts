import { provisionNativeDiscussionPlace } from './support/native-board-host.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import { randomUUID } from 'node:crypto';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { openApiDocument } from '../../src/http/openapi.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import resourceRoles from '../../src/access/resource-roles.json';
import { resourceRoleCatalogue } from '../../src/access/resource-roles.ts';
import { standingFixture } from '../access/standing-fixture.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import { contentEffects } from '../../src/content/relays.ts';
import type { WorkClient } from '../../src/work/client.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';

const routeKey = new Uint8Array(32).fill(17);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(18)]]) };
const snapshot = (text: string) =>
  normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { id: 'decision-paragraph' }, content: [{ type: 'text', text }] }],
    },
  });

describe('moderation decisions through HTTP and committed effects', () => {
  let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
  let fixture: Awaited<ReturnType<typeof standingFixture>>;
  let app: ReturnType<typeof createKernel>;
  const credentials = new Map<string, string>();
  const placeId = GLOBAL_CONTEXT;
  const reason = { reason: 'Policy violation' };

  beforeAll(async () => {
    db = await openGrowthDatabase();
    fixture = await standingFixture([
      'realm:read',
      'realm:manage',
      'realm:ban',
      'realm:publish',
      'realm:participate',
      'realm:join',
      'realm:create',
      'account:read',
    ]);
    const catalogue = resourceRoleCatalogue(fixture.access);
    if (!catalogue) throw new Error('Fixture Access has no resource role catalogue');
    const roles = catalogue.roles as Map<string, readonly string[]>;
    for (const [role, actions] of Object.entries(resourceRoles.roles))
      if (role.startsWith('community.realm.')) roles.set(role, actions);
    (catalogue.types as Map<string, Readonly<{ owner?: string; standing: readonly string[] }>>).set(
      'community.realm',
      resourceRoles.types['community.realm'],
    );
    await fixture.reset();
    const authenticate = fixture.access.authenticate;
    let issued = '';
    fixture.access.authenticate = (token, boundary) => {
      issued = token;
      return authenticate(token, { ...boundary, pool: db.pool });
    };
    try {
      for (const id of [fixture.actor, fixture.principal, fixture.recipient]) {
        await fixture.context(id);
        credentials.set(id, issued);
      }
    } finally {
      fixture.access.authenticate = (token, boundary) => authenticate(token, { ...boundary, pool: db.pool });
    }
    app = createKernel({
      pool: db.pool,
      routeKey,
      tokens,
      receiptKeys: testReceiptKeys(),
      access: fixture.access,
      writeRate: createWriteRateLimiter({ secret: 'moderation-http-fixture-secret-at-least-32-bytes' }),
    });
    await fixture.grant(fixture.actor, 'thread:create', { route: 0, id: GLOBAL_CONTEXT });
    await fixture.grant(fixture.actor, 'realm:create', { route: 0, id: GLOBAL_CONTEXT });
    // Author erasure initiation requires the initiator's own account read as well as post:delete.
    await fixture.grant(fixture.actor, 'account:read', { route: routeOf(fixture.actor)!, id: fixture.actor });
  });
  afterAll(async () => {
    await fixture?.close();
    await db?.close();
  });

  async function call(
    method: string,
    path: string,
    body?: unknown,
    key: string = randomUUID(),
    account: string | null = fixture.actor,
  ) {
    const response = await app.handle(
      new Request(`http://kernel.test${path}`, {
        method,
        headers: {
          ...(account === null ? {} : { authorization: `Bearer ${credentials.get(account)}` }),
          ...(method === 'POST' ? { 'idempotency-key': JSON.stringify(key) } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    return { response, body: await response.json() };
  }
  async function create(text = 'Authored erasure sentinel', targetPlace: string = placeId) {
    const result = await call('POST', '/v1/threads', {
      title: 'Erasure title sentinel',
      body: snapshot(text),
      licence: 'MIT',
      subjectIds: [],
      placeId: targetPlace,
      visibility: 'published',
    });
    expect(result.response.status, JSON.stringify(result.body)).toBe(201);
    return result.body.thread;
  }

  async function decide(kind: 'thread' | 'post' = 'thread', targetPlace: string = placeId) {
    const thread = await create('Authored erasure sentinel', targetPlace);
    const id = kind === 'thread' ? thread.id : thread.firstPost.id;
    await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(id)!, id });
    const key = randomUUID();
    const path = `/v1/${kind === 'thread' ? 'threads' : 'posts'}/${id}:takeDown`;
    const result = await call('POST', path, reason, key, fixture.principal);
    expect(result.response.status).toBe(200);
    return { thread, id, key, path, result };
  }
  async function deliver(id: string) {
    const effect = contentEffects(db.pool, {} as WorkClient, readTestRealmSubjectIdentityMappings).find(
      (effect) => effect.name === 'content_moderation_decision',
    );
    expect(effect).toBeDefined();
    const { rows } = await db.admin.query(
      "SELECT * FROM core.outbox WHERE type='com.rezics.content.moderation.takedown.v1' AND data->>'targetId'=$1 ORDER BY position,event_seq",
      [id],
    );
    for (const row of rows) {
      const event: CloudEvent = {
        specversion: '1.0',
        id: row.id,
        source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
        type: row.type,
        time: new Date(row.recorded_at).toISOString(),
        datacontenttype: 'application/json',
        sequence: String(row.position).padStart(19, '0'),
        data: row.data,
      };
      await effect!.run(event);
      await effect!.run(event);
    }
  }
  // Given: a moderator with exact target authority.
  // When: take down a thread or post and replay the same command.
  // Then: retain one decision with canonical reason, decider and time; replay adds no effect.
  test('each thread or post takedown stores one decision with its statement, decider and time, and a replay stores no second', async () => {
    for (const kind of ['thread', 'post'] as const) {
      const { id, key, path, result } = await decide(kind);
      const replay = await call('POST', path, reason, key, fixture.principal);
      expect(replay.response.status).toBe(200);
      expect(replay.body).toEqual(result.body);
      const { rows } = await db.admin.query(
        'SELECT * FROM content.moderation_decision WHERE route=$1 AND target_id=$2',
        [routeOf(id), id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        target_kind: kind,
        target_id: id,
        action: 'takedown',
        statement: reason.reason,
        decider_account_id: fixture.principal,
        security_revision: result.body.securityRevision,
      });
      expect(Number.isFinite(new Date(rows[0].decided_at).getTime())).toBe(true);
      expect(routeOf(rows[0].decision_id)).toBe(routeOf(id));
    }
  });
  // Given: an authored target and a stored moderation decision.
  // When: deliver and retrieve the decision after applying reader preferences.
  // Then: only the affected author sees the decision and appeal deadline.
  test("the target's author is sent the decision whatever their preferences and reads it with its appeal deadline, and anyone else gets 404", async () => {
    await db.admin.query(
      `INSERT INTO access.account_preferences (route,account_id,spoiler_level,suitability,version,notifications)
      VALUES ($1,$2,0,'show',1,'{"reply":false,"mention":false,"moderation_decision":false}') ON CONFLICT (route,account_id) DO UPDATE SET notifications=EXCLUDED.notifications`,
      [routeOf(fixture.actor), fixture.actor],
    );
    for (const kind of ['thread', 'post'] as const) {
      const { id, thread } = await decide(kind);
      await deliver(id);
      const { rows } = await db.admin.query(
        `SELECT n.*, d.decided_at FROM content.notice n JOIN content.moderation_decision d ON d.decision_id=n.decision_id
        WHERE d.target_id=$1 AND n.recipient_id=$2`,
        [id, fixture.actor],
      );
      expect(rows).toHaveLength(1);
      const notice = rows[0];
      expect(notice).toMatchObject({
        kind: 'moderation_decision',
        actor_id: null,
        source_id: notice.decision_id,
        thread_id: thread.id,
        post_id: kind === 'post' ? id : null,
      });
      const path = `/v1/moderation-decisions/${notice.decision_id}`;
      const author = await call('GET', path);
      expect(author.response.status).toBe(200);
      expect(author.response.headers.get('cache-control')).toBe('private, no-store');
      expect(author.body).toEqual({
        id: notice.decision_id,
        targetKind: kind,
        targetId: id,
        action: 'takedown',
        statement: reason.reason,
        decidedAt: new Date(notice.decided_at).toISOString(),
        appealDeadline: new Date(new Date(notice.decided_at).getTime() + 183 * 86400000).toISOString(),
        appeal: null,
        viewer: {
          affectedAuthor: true,
          observedAt: expect.any(String),
          appeal: { state: 'permitted' },
        },
        targetContext: expect.objectContaining({ state: expect.stringMatching(/^(concealed|unavailable)$/) }),
      });
      const moderator = await call('GET', path, undefined, undefined, fixture.principal);
      expect(moderator.response.status).toBe(200);
      const { viewer, targetContext: _moderatorContext, ...moderatorDecision } = moderator.body;
      const { viewer: _authorViewer, targetContext: _authorContext, ...authorDecision } = author.body;
      expect(moderatorDecision).toEqual(authorDecision);
      expect(viewer).toEqual({
        affectedAuthor: false,
        observedAt: expect.any(String),
        appeal: { state: 'unavailable', reason: 'not_affected_author' },
      });
      const stranger = await call('GET', path, undefined, undefined, fixture.recipient);
      const unknown = await call(
        'GET',
        `/v1/moderation-decisions/${newId(routeOf(id)!)}`,
        undefined,
        undefined,
        fixture.recipient,
      );
      expect(stranger.response.status).toBe(404);
      expect(unknown.response.status).toBe(404);
      expect(stranger.body.code).toBe(unknown.body.code);
      await db.admin.query(
        "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='moderation:takedown'",
        [routeOf(id), id, fixture.principal],
      );
      expect((await call('GET', path, undefined, undefined, fixture.principal)).response.status).toBe(404);
    }
    const operation = openApiDocument(app).paths?.['/v1/moderation-decisions/{id}']?.get;
    expect(operation?.operationId).toBe('moderation_decision.get');
  });
  // Given: a populated Board moderation history with a protected target.
  // When: page exact decisions and revoke access before another read.
  // Then: preserve cursor selection and skip the now-concealed target.
  test('board history pages exact decisions, binds selection, and skips a protected target after permission loss', async () => {
    const { realmId: historyPlace, policyId: historyBoard } = await provisionNativeDiscussionPlace(
      app,
      db.pool,
      { bearer: credentials.get(fixture.actor)! },
      { label: 'History' },
    );
    await fixture.grant(fixture.principal, 'moderation:takedown', {
      route: routeOf(historyPlace)!,
      id: historyPlace,
    });
    const older = await decide('thread', historyPlace);
    const newer = await decide('post', historyPlace);
    await deliver(older.id);
    await deliver(newer.id);
    try {
      const { rows: indexed } = await db.admin.query(
        `SELECT * FROM content.moderation_decision_board WHERE route=$1 AND board_id=$2
        ORDER BY decided_at DESC, decision_id DESC`,
        [routeOf(historyBoard), historyBoard],
      );
      expect(indexed).toHaveLength(2);
      expect(indexed[0]).not.toHaveProperty('statement');
      expect(indexed[0]).not.toHaveProperty('decider_account_id');
      const path = '/v1/publication-places/' + historyPlace + '/moderation-history?kind=discussion&limit=1';
      const first = await call('GET', path, undefined, undefined, fixture.principal);
      expect(first.response.status).toBe(200);
      expect(first.response.headers.get('cache-control')).toBe('private, no-store');
      expect(first.body.entries).toHaveLength(1);
      expect(first.body.entries[0].id).toBe(indexed[0].decision_id);
      expect(first.body.entries[0]).not.toHaveProperty('deciderAccountId');
      expect(first.body.entries[0]).not.toHaveProperty('evidence');
      expect(
        openApiDocument(app).paths?.['/v1/publication-places/{placeId}/moderation-history']?.get?.operationId,
      ).toBe('moderation_decision.list');
      const exact = await call(
        'GET',
        '/v1/moderation-decisions/' + first.body.entries[0].id,
        undefined,
        undefined,
        fixture.principal,
      );
      expect(exact.response.status).toBe(200);
      const cursor = first.body.nextCursor as string;
      expect(typeof cursor).toBe('string');
      const changedSelection = await call(
        'GET',
        path + '&targetKind=thread&cursor=' + encodeURIComponent(cursor),
        undefined,
        undefined,
        fixture.principal,
      );
      expect(changedSelection.response.status).toBe(400);
      const hidden = indexed[1]!;
      await db.admin.query(
        "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='moderation:takedown'",
        [routeOf(hidden.target_id), hidden.target_id, fixture.principal],
      );
      const sparse = await call(
        'GET',
        path + '&cursor=' + encodeURIComponent(cursor),
        undefined,
        undefined,
        fixture.principal,
      );
      expect(sparse.response.status).toBe(200);
      expect(sparse.body).toEqual({ entries: [], nextCursor: null, viewer: { kind: 'board-moderator' } });
      expect(JSON.stringify(sparse.body)).not.toContain(hidden.decision_id);
      expect(JSON.stringify(sparse.body)).not.toContain(hidden.target_id);
      await db.admin.query(
        "UPDATE content.post SET availability='erased',security_revision=security_revision+1 WHERE route=$1 AND post_id=$2",
        [routeOf(newer.id), newer.id],
      );
      const erased = await call('GET', path, undefined, undefined, fixture.principal);
      expect(erased.body.entries).toEqual([]);
      expect(typeof erased.body.nextCursor).toBe('string');
      const erasedExact = '/v1/moderation-decisions/' + indexed[0].decision_id;
      expect((await call('GET', erasedExact, undefined, undefined, fixture.principal)).response.status).toBe(404);
      expect((await call('GET', erasedExact)).response.status).toBe(200);
    } finally {
      await db.admin.query(
        "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='moderation:takedown'",
        [routeOf(historyPlace), historyPlace, fixture.principal],
      );
    }
  });
  test('a deleted author is sent nothing', async () => {
    const { id } = await decide();
    await db.admin.query("UPDATE access.account SET state='deleted' WHERE route=$1 AND account_id=$2", [
      routeOf(fixture.actor),
      fixture.actor,
    ]);
    try {
      await deliver(id);
      const { rows } = await db.admin.query('SELECT * FROM content.notice WHERE thread_id=$1', [id]);
      expect(rows).toHaveLength(0);
    } finally {
      await db.admin.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [
        routeOf(fixture.actor),
        fixture.actor,
      ]);
    }
  });
  // Given: three sizes of per-target decision history.
  // When: run native point writes and reads against each size.
  // Then: check the declared growth bound rather than treating wall-clock variance as a result.
  test('moderation decision writes and reads stay constant as decisions per target grow', async () => {
    // Use a populated, analyzed receipt table from the first scale. A tiny
    // sequential scan otherwise counts unrelated prior requests as decisions.
    await db.admin.query(
      `INSERT INTO core.receipt
         (partition_no,principal_kind,principal_id,command_kind,idempotency_key,request_digest,epoch,position,transaction_id,response)
       SELECT 1,'account',$1,'content.fixture', 'other-' || n, decode(repeat('00',32),'hex'),1,n,gen_random_uuid(),'{}'
         FROM generate_series(1,512) AS n`,
      [newId(16)],
    );
    await db.admin.query('ANALYZE core.receipt');
    for (const operation of ['takedown', 'read'] as const) {
      const { id } = await decide();
      const route = routeOf(id)!;
      let readId = '';
      await checkGrowth(db, {
        name: `moderation decision ${operation}`,
        scales: [16, 64, 256],
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        async grow(database, scale, previous) {
          const {
            rows: [current],
          } = await database.admin.query(
            `SELECT count(*)::integer AS count FROM content.moderation_decision WHERE route=$1 AND target_kind='thread' AND target_id=$2`,
            [route, id],
          );
          const ids = Array.from({ length: scale - current.count }, () => newId(route));
          readId ||= ids[0]!;
          await database.admin.query(
            `INSERT INTO content.moderation_decision
            (route,decision_id,target_kind,target_id,action,statement,decider_account_id,security_revision,prior_visibility)
            SELECT $1,decision_id,'thread',$3,'takedown','Historical statement',$4,10000+$5+ordinality,'published'
            FROM unnest($2::uuid[]) WITH ORDINALITY AS decisions(decision_id,ordinality)`,
            [route, ids, id, fixture.principal, previous],
          );
        },
        async operation(_database, scale, repetition) {
          const result =
            operation === 'takedown'
              ? await call(
                  'POST',
                  `/v1/threads/${id}:takeDown`,
                  reason,
                  `decision-growth-${operation}-${scale}-${repetition}`,
                  fixture.principal,
                )
              : await call('GET', `/v1/moderation-decisions/${readId}`);
          expect(result.response.status).toBe(200);
        },
      });
    }
  }, 180_000);
});
