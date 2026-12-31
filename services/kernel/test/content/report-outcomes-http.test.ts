import { moderationBearers, moderationRequests, moderationScopes } from './support/moderation-http.ts';
import { eraseAccountNoticesPage, type NoticeErasureCursor } from '../../src/content/notices.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { threadTarget } from '../../src/content/commands.ts';
import { createReportOutcomeEffect } from '../../src/content/report-outcomes.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { committedOpenApi } from '../support/committed-openapi.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { standingFixture } from '../access/standing-fixture.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import { contentEffects } from '../../src/content/relays.ts';
import type { WorkClient } from '../../src/work/client.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';

import { seedReportGrowth, type ReportGrowthRow } from './support/report-growth.ts';

const routeKey = new Uint8Array(32).fill(17);
const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(18)]]) };

describe('report outcomes through HTTP and committed effects', () => {
  let db: Awaited<ReturnType<typeof openGrowthDatabase>>;
  let fixture: Awaited<ReturnType<typeof standingFixture>>;
  let call: ReturnType<typeof moderationRequests>['call'];
  let create: ReturnType<typeof moderationRequests>['create'];
  let credentials: Map<string, string>;
  const placeId = GLOBAL_CONTEXT;
  let boardId: string;
  const reason = { reason: 'Policy violation' };

  beforeAll(async () => {
    db = await openGrowthDatabase();
    fixture = await standingFixture(
      [...moderationScopes, 'realm:create', 'account:update', 'moderation:read_reports'],
      db.pool,
    );
    credentials = await moderationBearers(fixture, 'realm');
    const app = createKernel({
      pool: db.pool,
      routeKey,
      tokens,
      access: fixture.access,
      writeRate: createWriteRateLimiter({ secret: 'moderation-http-fixture-secret-at-least-32-bytes' }),
    });
    boardId = (
      await db.admin.query<{ board_id: string }>(
        "SELECT board_id FROM content.publication_policy WHERE realm_id IS NULL AND purpose='discussion'",
      )
    ).rows[0]!.board_id;
    ({ call, create } = moderationRequests(app, fixture.actor, credentials));
    await fixture.grant(fixture.actor, 'thread:create', { route: 0, id: GLOBAL_CONTEXT });
    await fixture.grant(fixture.actor, 'realm:create', { route: 0, id: GLOBAL_CONTEXT });
  });
  afterAll(async () => {
    await fixture?.close();
    await db?.close();
  });

  async function report(target: { kind: 'thread' | 'post'; id: string }, account = fixture.actor) {
    await fixture.grant(account, 'report:create', { route: routeOf(target.id)!, id: target.id });
    const result = await call('POST', '/v1/reports', { target, reason: 'spam' }, undefined, account);
    expect(result.response.status, JSON.stringify(result.body)).toBe(201);
    await deliver('content_report_target', result.body.reportId);
    return result.body.reportId as string;
  }
  async function deliver(name: string, id: string) {
    const effect = contentEffects(db.pool, {} as WorkClient, readTestRealmSubjectIdentityMappings).find(
      (effect) => effect.name === name,
    );
    expect(effect).toBeDefined();
    const { rows } = await db.admin.query(
      "SELECT * FROM core.outbox WHERE data->>'targetId'=$1 OR data->>'reportId'=$1 OR data->>'continuationId'=$1 ORDER BY position,event_seq",
      [id],
    );
    for (const row of rows.filter((row) => effect!.types.includes(row.type))) {
      const event: CloudEvent = {
        specversion: '1.0',
        id: row.id,
        source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
        type: row.type,
        time: new Date(row.recorded_at).toISOString(),
        datacontenttype: 'application/json',
        sequence: String(row.position).padStart(19, '0'),
        subject: row.subject,
        data: row.data,
      };
      await effect!.run(event);
      await effect!.run(event);
    }
  }
  test('a transfer offer grants no access and requires the current recipient to accept the observed revision', async () => {
    const thread = await create();
    const resource = { route: routeOf(thread.id)!, id: thread.id };
    const id = await report({ kind: 'thread', id: thread.id });
    const act = (account: string, command: unknown, key = randomUUID()) =>
      call('POST', `/v1/reports/${id}:triage`, command, key, account);
    const tasks = () => call('GET', '/v1/me/moderation-tasks', undefined, undefined, fixture.recipient);
    await fixture.grant(fixture.principal, 'moderation:read_reports', resource);
    await fixture.grant(fixture.principal, 'moderation:takedown', resource);
    expect((await act(fixture.principal, { revision: 0, action: 'claim' })).body).toEqual({ reportId: id, revision: 1 });
    const note = { revision: 1, action: 'note', text: 'Private handoff' };
    const key = randomUUID();
    expect((await act(fixture.principal, note, key)).body.revision).toBe(2);
    expect((await act(fixture.principal, note, key)).body.revision).toBe(2);
    expect((await act(fixture.principal, { revision: 2, action: 'offer', accountId: fixture.recipient })).body.revision).toBe(3);
    await deliver('content_report_assignment', id);
    expect((await tasks()).body.entries).toEqual([]);
    const reporter = await call('GET', `/v1/reports/${id}?view=reporter`);
    expect(reporter.body.report).not.toHaveProperty('triage');
    expect(reporter.body).not.toHaveProperty('inspection');
    await fixture.grant(fixture.recipient, 'moderation:read_reports', resource);
    await fixture.grant(fixture.recipient, 'moderation:read_reports', { route: 0, id: GLOBAL_CONTEXT });
    await fixture.grant(fixture.recipient, 'moderation:takedown', resource);
    expect((await tasks()).body.entries).toMatchObject([{ reportId: id, triage: { assigneeId: fixture.principal, offeredTo: fixture.recipient } }]);
    expect((await act(fixture.recipient, { revision: 2, action: 'claim' })).response.status).toBe(409);
    expect((await act(fixture.recipient, { revision: 3, action: 'claim' })).body.revision).toBe(4);
    expect((await act(fixture.principal, { revision: 4, action: 'release' })).response.status).toBe(409);
    const read = await call('GET', `/v1/reports/${id}`, undefined, undefined, fixture.recipient);
    expect(read.body.inspection.notes).toMatchObject([{ text: note.text, actorId: fixture.principal }]);
    expect(read.body.report.triage.assigneeId).toBe(fixture.recipient);
    await call('POST', `/v1/reports/${id}:dismiss`, undefined, undefined, fixture.recipient);
    expect((await tasks()).body.entries).toEqual([]);
    expect((await act(fixture.recipient, { revision: 4, action: 'release' })).response.status).toBe(409);
  });
  test('a takedown marks every open report of its target actioned in bounded pages and sends each signed-in reporter the outcome once', async () => {
    const boardPartition = partitionOf(routeOf(boardId)!);
    let key = randomUUID();
    while (partitionOf(threadTarget(routeKey, fixture.actor, key).route) === boardPartition) key = randomUUID();
    const thread = await create(undefined, placeId, key);
    const target = { kind: 'thread' as const, id: thread.id };
    await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(thread.id)!, id: thread.id });
    await fixture.grant(fixture.principal, 'moderation:read_reports', { route: routeOf(thread.id)!, id: thread.id });
    const id = await report(target);
    const open = await call('GET', `/v1/reports/${id}`, undefined, undefined, fixture.principal);
    expect(open.body.report).toMatchObject({ outcome: null, resolvedAt: null });
    const taken = await call('POST', `/v1/threads/${thread.id}:takeDown`, reason, undefined, fixture.principal);
    expect(taken.response.status).toBe(200);

    const readProjection = async (partition: number, subject: string) => {
      const events: CloudEvent[] = [];
      const result = await readBatch(db.pool, {
        partition,
        consumer: 'test_report_outcome_projection',
        async apply(envelopes) {
          for (const { events: batch } of envelopes)
            events.push(
              ...batch.filter(
                (event) =>
                  event.type === 'com.rezics.content.report-target.projected.v1' &&
                  event.subject === subject &&
                  (event.data as { reportId: string }).reportId === id,
              ),
            );
        },
      });
      expect(result.status).toBe('read');
      expect(events).toHaveLength(1);
      return events[0]!;
    };
    const boardProjection = await readProjection(boardPartition, boardId);
    const targetPartition = partitionOf(routeOf(thread.id)!);
    expect(targetPartition).not.toBe(boardPartition);
    const targetProjection = await readProjection(targetPartition, thread.id);
    const outcome = createReportOutcomeEffect(db.pool);
    await outcome.run(boardProjection);
    expect(
      (await call('GET', `/v1/reports/${id}`, undefined, undefined, fixture.principal)).body.report.outcome,
    ).toBeNull();
    await expect(outcome.run({ ...boardProjection, id: randomUUID() })).rejects.toThrow(
      'Report outcome source missing',
    );
    await outcome.run(targetProjection);
    const resolved = await call('GET', `/v1/reports/${id}`, undefined, undefined, fixture.principal);
    expect(resolved.body.report.outcome).toBe('actioned');
    expect(Number.isFinite(Date.parse(resolved.body.report.resolvedAt))).toBe(true);
    await deliver('content_report_outcome', thread.id);
    const { rows } = await db.admin.query('SELECT * FROM content.notice WHERE report_id=$1', [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ recipient_id: fixture.actor, kind: 'moderation_decision', source_id: id });
    expect(rows[0].decision_id).toBeTruthy();
  });
  test('a delayed report outcome stays behind a seen point in the same millisecond', async () => {
    const prepare = async (label: string) => {
      const { id } = await create(label);
      const reportId = await report({ kind: 'thread', id });
      await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(id)!, id });
      const taken = await call('POST', `/v1/threads/${id}:takeDown`, reason, undefined, fixture.principal);
      expect(taken.response.status).toBe(200);
      return { id, reportId };
    };
    const earlier = await prepare('Earlier outcome');
    const later = await prepare('Later outcome');
    // Control only the authoritative decision instants. Both reports and notices follow the committed effects.
    const decisions = await db.admin.query(
      `UPDATE content.moderation_decision
          SET decided_at = date_trunc('second', now()) + interval '1 second' +
            CASE WHEN target_id=$1 THEN interval '123100 microseconds' ELSE interval '123900 microseconds' END
        WHERE target_kind='thread' AND (route,target_id) IN (($3,$1),($4,$2))`,
      [earlier.id, later.id, routeOf(earlier.id), routeOf(later.id)],
    );
    expect(decisions.rowCount).toBe(2);

    const inbox = `/v1/accounts/${fixture.actor}/notifications`;
    await deliver('content_report_outcome', later.id);
    const newest = (await call('GET', `${inbox}?limit=1`)).body.items[0];
    expect(newest).toMatchObject({
      reportId: later.reportId,
      unread: true,
      createdAt: expect.stringMatching(/\.123Z$/),
    });
    expect((await call('POST', `${inbox}:markSeen`, { through: newest.id })).response.status).toBe(204);

    await deliver('content_report_outcome', earlier.id);
    await deliver('content_report_outcome', earlier.reportId);
    const { rows } = await db.admin.query(
      `SELECT report_id, to_char(created_at AT TIME ZONE 'UTC', 'US') AS fraction
         FROM content.notice WHERE route=$1 AND recipient_id=$2 AND report_id=ANY($3::uuid[])
        ORDER BY created_at DESC, notice_id DESC`,
      [routeOf(fixture.actor), fixture.actor, [earlier.reportId, later.reportId]],
    );
    expect(rows).toEqual([
      { report_id: later.reportId, fraction: '123900' },
      { report_id: earlier.reportId, fraction: '123100' },
    ]);
    expect((await call('GET', `${inbox}?limit=2`)).body.items).toMatchObject([
      { reportId: later.reportId, createdAt: newest.createdAt, unread: false },
      { reportId: earlier.reportId, createdAt: newest.createdAt, unread: false },
    ]);
    expect((await call('GET', `${inbox}/count`)).body).toMatchObject({ count: 0, capped: false });
  });
  test('a moderator dismisses one open report, its reporter is sent dismissed, and a resolved report cannot be resolved again', async () => {
    const thread = await create();
    const id = await report({ kind: 'thread', id: thread.id });
    await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(thread.id)!, id: thread.id });
    const path = `/v1/reports/${id}:dismiss`;
    const key = randomUUID();
    const dismissed = await call('POST', path, undefined, key, fixture.principal);
    expect(dismissed.response.status).toBe(200);
    expect(dismissed.body).toMatchObject({ reportId: id, outcome: 'dismissed' });
    const replay = await call('POST', path, undefined, key, fixture.principal);
    expect(replay.response.status).toBe(200);
    expect(replay.body).toEqual(dismissed.body);
    expect((await call('POST', path, undefined, undefined, fixture.principal)).response.status).toBe(409);
    await deliver('content_report_outcome', id);
    const { rows } = await db.admin.query('SELECT * FROM content.notice WHERE report_id=$1', [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient_id: fixture.actor,
      kind: 'moderation_decision',
      source_id: id,
      decision_id: null,
    });
    await expect(
      db.admin.query("UPDATE content.report SET outcome='actioned' WHERE route=$1 AND report_id=$2", [routeOf(id), id]),
    ).rejects.toThrow();
    const operation = committedOpenApi().paths?.['/v1/reports/{id}:dismiss']?.post;
    expect(operation?.operationId).toBe('report.dismiss');
  });
  test('only the current reporter with write authority can withdraw their exact pending report', async () => {
    const target = { kind: 'thread' as const, id: (await create()).id };
    const evidence = 'Original withdrawal evidence';
    await fixture.grant(fixture.actor, 'report:create', { route: routeOf(target.id)!, id: target.id });
    const created = await call('POST', '/v1/reports', { target, reason: 'spam', evidence });
    expect(created.response.status).toBe(201);
    const id = created.body.reportId as string;
    const path = `/v1/reports/${id}:withdraw`;
    await deliver('content_report_target', id);
    const writer = credentials.get(fixture.actor)!;
    const reader = await fixture.context(fixture.actor, ['account:read']);
    credentials.set(fixture.actor, reader.bearer);
    try {
      const open = await call('GET', `/v1/reports/${id}`);
      expect(open.body.report).toMatchObject({ outcome: null, evidence });
      expect((await call('POST', path)).response.status).toBe(404);
    } finally {
      credentials.set(fixture.actor, writer);
    }
    await fixture.grant(fixture.principal, 'account:update', {
      route: routeOf(fixture.principal)!,
      id: fixture.principal,
    });
    await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(target.id)!, id: target.id });
    const outsider = await call('POST', path, undefined, undefined, fixture.principal);
    const missing = await call(
      'POST',
      `/v1/reports/${newId(0x7654)}:withdraw`,
      undefined,
      undefined,
      fixture.principal,
    );
    expect(outsider.response.status).toBe(404);
    expect(outsider.body.code).toBe(missing.body.code);

    await fixture.grant(fixture.actor, 'account:update', { route: routeOf(fixture.actor)!, id: fixture.actor });
    const key = randomUUID();
    const withdrawn = await call('POST', path, undefined, key);
    expect(withdrawn.response.status).toBe(200);
    expect(withdrawn.response.headers.get('cache-control')).toBe('private, no-store');
    expect(withdrawn.body).toEqual({ reportId: id, outcome: 'withdrawn' });
    const replay = await call('POST', path, undefined, key);
    expect(replay.response.status).toBe(200);
    expect(replay.body).toEqual(withdrawn.body);
    expect((await call('POST', path)).response.status).toBe(409);
    expect(
      (await call('POST', `/v1/reports/${id}:dismiss`, undefined, undefined, fixture.principal)).response.status,
    ).toBe(409);

    const exact = await call('GET', `/v1/reports/${id}`);
    expect(exact.response.status).toBe(200);
    expect(exact.body.report).toMatchObject({
      id,
      target,
      evidence,
      outcome: 'withdrawn',
      resolvedAt: expect.any(String),
    });
    expect(exact.body.report).not.toHaveProperty('transactionId');
    await fixture.grant(fixture.principal, 'moderation:read_reports', { route: routeOf(target.id)!, id: target.id });
    const queue = `/v1/threads/${target.id}/reports`;
    const pending = await call('GET', `${queue}?status=pending`, undefined, undefined, fixture.principal);
    expect(pending.response.status).toBe(200);
    expect(pending.body.reports).toEqual([]);
    const closed = await call('GET', `${queue}?status=resolved`, undefined, undefined, fixture.principal);
    expect(closed.response.status).toBe(200);
    expect(closed.body.reports).toMatchObject([{ id, outcome: 'withdrawn', evidence }]);
    const { rows } = await db.admin.query('SELECT type, data FROM core.outbox WHERE subject=$1 AND type IN ($2,$3)', [
      id,
      'com.rezics.content.report.withdrawn.v1',
      'com.rezics.content.report.resolved.v1',
    ]);
    expect(rows).toEqual([{ type: 'com.rezics.content.report.withdrawn.v1', data: { reportId: id } }]);
    const notices = await db.admin.query('SELECT notice_id FROM content.notice WHERE report_id=$1', [id]);
    expect(notices.rowCount).toBe(0);
  });

  test('withdrawal and moderator dismissal can commit only one terminal report outcome', async () => {
    const target = { kind: 'thread' as const, id: (await create()).id };
    const id = await report(target);
    await fixture.grant(fixture.actor, 'account:update', { route: routeOf(fixture.actor)!, id: fixture.actor });
    await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(target.id)!, id: target.id });

    const [withdrawal, dismissal] = await Promise.all([
      call('POST', `/v1/reports/${id}:withdraw`),
      call('POST', `/v1/reports/${id}:dismiss`, undefined, undefined, fixture.principal),
    ]);
    expect([withdrawal.response.status, dismissal.response.status].sort()).toEqual([200, 409]);
    const expected = withdrawal.response.status === 200 ? 'withdrawn' : 'dismissed';
    const exact = await call('GET', `/v1/reports/${id}`);
    expect(exact.body.report.outcome).toBe(expected);
    const { rows } = await db.admin.query('SELECT type FROM core.outbox WHERE subject=$1 AND type IN ($2,$3)', [
      id,
      'com.rezics.content.report.withdrawn.v1',
      'com.rezics.content.report.resolved.v1',
    ]);
    const event =
      expected === 'withdrawn' ? 'com.rezics.content.report.withdrawn.v1' : 'com.rezics.content.report.resolved.v1';
    expect(rows).toEqual([{ type: event }]);
  });

  test("report lists show each report's outcome and only moderators of the target can dismiss", async () => {
    for (const kind of ['post', 'thread'] as const) {
      const thread = await create();
      const target = { kind, id: kind === 'post' ? thread.firstPost.id : thread.id };
      const id = await report(target);
      await fixture.grant(fixture.principal, 'moderation:read_reports', { route: routeOf(target.id)!, id: target.id });
      const listPath = `/v1/${kind === 'post' ? 'posts' : 'threads'}/${target.id}/reports`;
      const listed = await call('GET', listPath, undefined, undefined, fixture.principal);
      expect(listed.response.status).toBe(200);
      expect(listed.body.reports.find((row: { id: string }) => row.id === id)).toMatchObject({
        outcome: null,
        resolvedAt: null,
      });
      const denied = await call('POST', `/v1/reports/${id}:dismiss`, undefined, undefined, fixture.principal);
      const unknown = await call(
        'POST',
        `/v1/reports/${newId(0x7654)}:dismiss`,
        undefined,
        undefined,
        fixture.principal,
      );
      expect(denied.response.status).toBe(404);
      expect(denied.body.code).toBe(unknown.body.code);
      await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(target.id)!, id: target.id });
      expect(
        (await call('POST', `/v1/reports/${id}:dismiss`, undefined, undefined, fixture.principal)).response.status,
      ).toBe(200);
      const final = await call('GET', listPath, undefined, undefined, fixture.principal);
      expect(final.body.reports.find((row: { id: string }) => row.id === id)).toMatchObject({
        outcome: 'dismissed',
        resolvedAt: expect.any(String),
      });
    }
  });
  test('report outcome pages stay constant at 64, 256 and 1024 reports, resume after a page failure, and include late projections', async () => {
    const { reportOutcomePage } = await import('../../src/content/report-outcomes.ts');
    const thread = await create('Report outcome growth source');
    const target = { kind: 'thread' as const, id: thread.id as string };
    const rows: ReportGrowthRow[] = [];
    await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(target.id)!, id: target.id });
    await checkGrowth(db, {
      name: 'report outcome target page',
      scales: [64, 256, 1024],
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      async grow(database, scale, previous) {
        const added: ReportGrowthRow[] = Array.from({ length: scale - previous }, (_, offset) => {
          const index = previous + offset;
          const reportRoute = (index * 31) % 65536;
          return {
            reportId: newId(reportRoute),
            reportRoute,
            targetKind: target.kind,
            targetId: target.id,
            targetRoute: routeOf(target.id)!,
            createdAt: '2026-01-01T00:00:00.000Z',
            transactionId: randomUUID(),
            idempotencyKey: randomUUID(),
            reporterAccountId: index % 3 === 0 ? null : index % 3 === 1 ? fixture.actor : fixture.recipient,
          };
        });
        rows.push(...added);
        await seedReportGrowth(database.admin, added);
      },
      async operation() {
        const page = await reportOutcomePage(db.pool, target, { decided_at: '2026-01-02T00:00:00Z' }, undefined, 64);
        expect(page).toHaveLength(64);
      },
    });
    await db.admin.query(
      `INSERT INTO access.account_preferences (route,account_id,spoiler_level,suitability,version,notifications)
       VALUES ($1,$2,0,'show',1,'{"moderation_decision":false}') ON CONFLICT (route,account_id) DO UPDATE SET notifications=EXCLUDED.notifications`,
      [routeOf(fixture.actor), fixture.actor],
    );
    const dismissed = rows.find((row) => row.reporterAccountId === fixture.actor)!;
    expect(
      (await call('POST', `/v1/reports/${dismissed.reportId}:dismiss`, undefined, undefined, fixture.principal))
        .response.status,
    ).toBe(200);
    const taken = await call('POST', `/v1/threads/${target.id}:takeDown`, reason, undefined, fixture.principal);
    expect(taken.response.status).toBe(200);
    const effect = contentEffects(db.pool, {} as WorkClient, readTestRealmSubjectIdentityMappings).find(
      (effect) => effect.name === 'content_report_outcome',
    )!;
    const {
      rows: [source],
    } = await db.admin.query(
      "SELECT * FROM core.outbox WHERE type='com.rezics.content.moderation.takedown.v1' AND data->>'targetId'=$1",
      [target.id],
    );
    const event: CloudEvent = {
      specversion: '1.0',
      id: source.id,
      source: `urn:rezics:log:${source.partition_no}.${source.epoch}`,
      type: source.type,
      sequence: String(source.position).padStart(19, '0'),
      time: new Date(source.recorded_at).toISOString(),
      datacontenttype: 'application/json',
      data: source.data,
    };
    const {
      rows: [fail],
    } = await db.admin.query(
      'SELECT report_id FROM content.report_target WHERE route=$1 AND target_kind=$2 AND target_id=$3 AND report_id<>$4 ORDER BY created_at DESC,report_id DESC OFFSET 120 LIMIT 1',
      [routeOf(target.id), target.kind, target.id, dismissed.reportId],
    );
    const pending = async () => {
      const { rows } = await db.admin.query<{ continuation_id: string | null }>(
        `SELECT w.continuation_id FROM content.report_outcome_work w
         JOIN content.moderation_decision d USING (route,decision_id)
         WHERE w.route=$1 AND d.target_id=$2`,
        [routeOf(target.id), target.id],
      );
      expect(rows).toHaveLength(1);
      return rows[0]!.continuation_id;
    };
    await effect.run(event);
    const second = await pending();
    expect(second).toBeString();
    await effect.run(event);
    expect(await pending()).toBe(second);
    const first = await db.admin.query(
      "SELECT report_id FROM content.report WHERE target_id=$1 AND outcome='actioned'",
      [target.id],
    );
    expect(first.rows.length).toBeGreaterThanOrEqual(99);
    expect(first.rows.length).toBeLessThanOrEqual(100);
    // Fail a report transaction on the second page, after the first cursor committed.
    await db.admin.query(`CREATE FUNCTION content.test_report_outcome_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.report_id='${fail.report_id}'::uuid THEN RAISE EXCEPTION 'Injected report resolution failure'; END IF; RETURN NEW; END $$`);
    await db.admin.query(
      'CREATE TRIGGER test_report_outcome_failure BEFORE UPDATE ON content.report FOR EACH ROW EXECUTE FUNCTION content.test_report_outcome_failure()',
    );
    try {
      await expect(deliver('content_report_outcome', second!)).rejects.toThrow('Injected report resolution failure');
      expect(await pending()).toBe(second);
    } finally {
      await db.admin.query('DROP TRIGGER test_report_outcome_failure ON content.report');
      await db.admin.query('DROP FUNCTION content.test_report_outcome_failure()');
    }
    // The interrupted page committed some source reports before sending any of their notices.
    const interrupted = await db.admin.query(
      `SELECT report_id FROM content.report WHERE target_id=$1 AND outcome='actioned'
       AND reporter_account_id IS NOT NULL AND NOT report_id=ANY($2::uuid[])`,
      [target.id, first.rows.map((row) => row.report_id)],
    );
    expect(interrupted.rows.length).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) {
      const id = await pending();
      expect(id).toBeString();
      await deliver('content_report_outcome', id!);
    }
    expect(await pending()).toBeNull();
    await deliver('content_report_outcome', second!);
    for (const row of interrupted.rows) await deliver('content_report_outcome', row.report_id);
    const { rows: outcomes } = await db.admin.query(
      'SELECT outcome,count(*)::integer AS count FROM content.report WHERE target_id=$1 GROUP BY outcome',
      [target.id],
    );
    expect(outcomes).toEqual(
      expect.arrayContaining([
        { outcome: 'actioned', count: 1023 },
        { outcome: 'dismissed', count: 1 },
      ]),
    );
    expect(outcomes).toHaveLength(2);
    const { rows: notices } = await db.admin.query('SELECT * FROM content.notice WHERE report_id=ANY($1::uuid[])', [
      rows.map((row) => row.reportId),
    ]);
    expect(notices).toHaveLength(rows.filter((row) => row.reporterAccountId).length);
    expect(new Set(notices.map((row) => row.report_id)).size).toBe(notices.length);
    expect(notices.find((row) => row.report_id === dismissed.reportId).decision_id).toBeNull();
    expect(notices.filter((row) => row.report_id !== dismissed.reportId).every((row) => row.decision_id)).toBe(true);
    // A projection committed after the completed takedown remains covered.
    const late = {
      ...rows[0]!,
      reportId: newId(0x7654),
      reportRoute: 0x7654,
      transactionId: randomUUID(),
      idempotencyKey: randomUUID(),
      reporterAccountId: fixture.actor,
    };
    await seedReportGrowth(db.admin, [late], [], {
      projectTargets: false,
      commandEvents: { principalId: fixture.actor, principalKind: 'account', clientId: 'web' },
    });
    await deliver('content_report_target', late.reportId);
    await deliver('content_report_outcome', late.reportId);
    const { rows: lateResult } = await db.admin.query(
      'SELECT outcome FROM content.report WHERE route=$1 AND report_id=$2',
      [late.reportRoute, late.reportId],
    );
    expect(lateResult[0].outcome).toBe('actioned');
  }, 600_000);
  test('outcome selection skips terminal history, other revisions and later reports', async () => {
    const { reportOutcomePage } = await import('../../src/content/report-outcomes.ts');
    const target = { kind: 'post' as const, id: newId(0x3968) };
    const revision = newId(0x3968);
    const other = newId(0x3968);
    const expected = newId(0x7430);
    const through = '2026-01-01T00:00:00.000001Z';
    const insert = (ids: string[], pending: boolean, revisionId: string, time: string) =>
      db.admin.query(
        `INSERT INTO content.report_target
         (route,target_kind,target_id,report_route,report_id,created_at,pending,revision_id)
         SELECT $1,'post',$2,$3,id,$4,$5,$6 FROM unnest($7::uuid[]) AS input(id)`,
        [routeOf(target.id), target.id, 0x7430, time, pending, revisionId, ids],
      );
    await insert([expected], true, revision, through);
    await insert([newId(0x7430)], true, revision, '2026-01-01T00:00:00.000002Z');
    await checkGrowth(db, {
      name: 'pending outcome revision selection',
      scales: [100, 1000, 10000],
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      async grow(_database, scale, previous) {
        const add = () => Array.from({ length: scale - previous }, () => newId(0x7430));
        await insert(add(), false, revision, through);
        await insert(add(), true, other, through);
      },
      async operation() {
        const records = await reportOutcomePage(db.pool, target, { decided_at: through, revision_id: revision });
        expect(records.map((row) => row.report_id)).toEqual([expected]);
        expect(await reportOutcomePage(db.pool, target, { decided_at: through, revision_id: target.id })).toEqual([]);
      },
    });
  });
  test('a revision restriction only settles reports of that Post version in either relay order', async () => {
    const { id, revisionId } = (await create()).firstPost;
    const target = { kind: 'post' as const, id };
    const resource = { route: routeOf(id)!, id };
    await fixture.grant(fixture.principal, 'moderation:takedown', resource);
    await fixture.grant(fixture.principal, 'moderation:read_reports', resource);
    await fixture.grant(fixture.actor, 'report:create', resource);
    const submit = async (exact: boolean) => {
      const result = await call('POST', '/v1/reports', { target, reason: 'spam', ...(exact ? { revisionId } : {}) });
      expect(result.response.status).toBe(201);
      return result.body.reportId as string;
    };
    const early = await submit(true);
    const late = await submit(true);
    const whole = await submit(false);
    await deliver('content_report_target', early);
    const inspection = await call('GET', `/v1/reports/${early}`, undefined, undefined, fixture.principal);
    expect(inspection.body.inspection.viewer.canRestrictRevision).toBe(true);
    const result = await call('POST', `/v1/posts/${id}:restrictRevision`,
      { revisionId, mode: 'hard', ...reason }, undefined, fixture.principal);
    expect(result.response.status).toBe(200);
    await deliver('content_report_outcome', id);
    for (const submitted of [late, whole]) {
      await deliver('content_report_target', submitted);
      await deliver('content_report_outcome', submitted);
    }
    const status = async (reportId: string) => (await call('GET', `/v1/reports/${reportId}?view=reporter`)).body.report.outcome;
    expect(await status(early)).toBe('actioned');
    expect(await status(late)).toBe('actioned');
    expect(await status(whole)).toBeNull();
  });
  test('post takedowns resolve that post and preserve reports of other targets', async () => {
    const thread = await create();
    const post = { kind: 'post' as const, id: thread.firstPost.id as string };
    const postReport = await report(post);
    const threadReport = await report({ kind: 'thread', id: thread.id });
    await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(post.id)!, id: post.id });
    expect(
      (await call('POST', `/v1/posts/${post.id}:takeDown`, reason, undefined, fixture.principal)).response.status,
    ).toBe(200);
    await deliver('content_report_outcome', post.id);
    const { rows } = await db.admin.query(
      'SELECT report_id,outcome FROM content.report WHERE report_id=ANY($1::uuid[])',
      [[postReport, threadReport]],
    );
    expect(rows).toEqual(
      expect.arrayContaining([
        { report_id: postReport, outcome: 'actioned' },
        { report_id: threadReport, outcome: null },
      ]),
    );
    expect((await db.admin.query('SELECT * FROM content.notice WHERE report_id=$1', [postReport])).rows).toHaveLength(
      1,
    );
  });
  test('a failed notice insert rolls back its report delivery claim and replay sends exactly once', async () => {
    const thread = await create('Interrupted report delivery');
    const id = await report({ kind: 'thread', id: thread.id });
    await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(thread.id)!, id: thread.id });
    expect(
      (await call('POST', `/v1/threads/${thread.id}:takeDown`, reason, undefined, fixture.principal)).response.status,
    ).toBe(200);
    const copies = async () =>
      (
        await db.admin.query(
          `SELECT (SELECT count(*)::int FROM content.report_outcome_delivery WHERE route=$1 AND recipient_id=$2 AND report_id=$3) AS claims,
              (SELECT count(*)::int FROM content.notice WHERE route=$1 AND recipient_id=$2 AND report_id=$3) AS notices`,
          [routeOf(fixture.actor), fixture.actor, id],
        )
      ).rows[0];
    await db.admin.query(`CREATE FUNCTION content.fail_report_notice() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.report_id='${id}'::uuid THEN RAISE EXCEPTION 'Injected notice failure'; END IF; RETURN NEW; END $$`);
    await db.admin.query(
      'CREATE TRIGGER fail_report_notice BEFORE INSERT ON content.notice FOR EACH ROW EXECUTE FUNCTION content.fail_report_notice()',
    );
    try {
      await expect(deliver('content_report_outcome', thread.id)).rejects.toThrow('Injected notice failure');
      expect(await copies()).toEqual({ claims: 0, notices: 0 });
    } finally {
      await db.admin.query('DROP TRIGGER fail_report_notice ON content.notice');
      await db.admin.query('DROP FUNCTION content.fail_report_notice()');
    }
    await deliver('content_report_outcome', thread.id);
    expect(await copies()).toEqual({ claims: 0, notices: 0 });
    await deliver('content_report_outcome', id);
    await deliver('content_report_outcome', id);
    expect(await copies()).toEqual({ claims: 1, notices: 1 });
  });
  test('a deleted reporter is suppressed permanently and resolution fields cannot change after actioning', async () => {
    const sentThread = await create('Resolved before account deletion');
    const sent = await report({ kind: 'thread', id: sentThread.id });
    await fixture.grant(fixture.principal, 'moderation:takedown', {
      route: routeOf(sentThread.id)!,
      id: sentThread.id,
    });
    expect(
      (await call('POST', `/v1/reports/${sent}:dismiss`, undefined, undefined, fixture.principal)).response.status,
    ).toBe(200);
    const thread = await create();
    const target = { kind: 'thread' as const, id: thread.id };
    const id = await report(target);
    await fixture.grant(fixture.principal, 'moderation:takedown', { route: routeOf(thread.id)!, id: thread.id });
    expect(
      (await call('POST', `/v1/threads/${thread.id}:takeDown`, reason, undefined, fixture.principal)).response.status,
    ).toBe(200);
    await db.admin.query("UPDATE access.account SET state='deleted' WHERE route=$1 AND account_id=$2", [
      routeOf(fixture.actor),
      fixture.actor,
    ]);
    await deliver('content_report_outcome', thread.id);
    // Deletion is terminal. Replay both the takedown and resolution without
    // replacing the deleted identity with an active account.
    await deliver('content_report_outcome', thread.id);
    await deliver('content_report_outcome', id);
    expect((await db.admin.query('SELECT * FROM content.notice WHERE report_id=$1', [id])).rows).toHaveLength(0);
    expect(
      (
        await db.admin.query(
          'SELECT report_id FROM content.report_outcome_delivery WHERE route=$1 AND recipient_id=$2 AND report_id=$3',
          [routeOf(fixture.actor), fixture.actor, id],
        )
      ).rows,
    ).toEqual([]);
    for (const update of [
      "outcome='dismissed'",
      'resolved_at=now()',
      `resolved_by='${fixture.actor}'`,
      `decision_id='${newId(0x4321)}'`,
      "evidence='changed'",
    ]) {
      await expect(
        db.admin.query(`UPDATE content.report SET ${update} WHERE route=$1 AND report_id=$2`, [routeOf(id), id]),
      ).rejects.toThrow();
    }
    expect(
      (await call('POST', `/v1/reports/${id}:dismiss`, undefined, undefined, fixture.principal)).response.status,
    ).toBe(409);
    const recipient = fixture.actor;
    const home = routeOf(recipient)!;
    const other = newId(home);
    await db.admin.query(
      `INSERT INTO content.report_outcome_delivery(route,recipient_id,report_id)
       SELECT $1,$2,report_id FROM unnest($3::uuid[]) AS report_id`,
      [home, recipient, Array.from({ length: 50 }, () => newId(0x5432))],
    );
    await db.admin.query(
      'INSERT INTO content.report_outcome_delivery(route,recipient_id,report_id) VALUES ($1,$2,$3)',
      [home, other, newId(0x5432)],
    );
    const count = async (person: string) =>
      (
        await db.admin.query<{ count: number }>(
          'SELECT count(*)::integer AS count FROM content.report_outcome_delivery WHERE route=$1 AND recipient_id=$2',
          [home, person],
        )
      ).rows[0]!.count;
    expect(await count(recipient)).toBeGreaterThanOrEqual(51);
    let cursor: NoticeErasureCursor | null = null;
    let deliveryPages = 0;
    do {
      const previous = await count(recipient);
      const page = await eraseAccountNoticesPage({ pool: db.pool }, recipient, cursor);
      expect(page.found).toBeLessThanOrEqual(50);
      const removed = previous - (await count(recipient));
      expect(removed).toBeLessThanOrEqual(page.found);
      if (removed > 0) deliveryPages++;
      cursor = page.next;
    } while (cursor !== null);
    expect(deliveryPages).toBeGreaterThanOrEqual(2);
    await deliver('content_report_outcome', sent);
    await deliver('content_report_outcome', id);
    expect(await count(recipient)).toBe(0);
    expect(await count(other)).toBe(1);
    expect(
      (await db.admin.query('SELECT 1 FROM content.notice WHERE route=$1 AND recipient_id=$2', [home, recipient])).rows,
    ).toEqual([]);
  });
});
