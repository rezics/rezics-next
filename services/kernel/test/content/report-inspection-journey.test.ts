import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { fromMarkdown, fromPlainText } from '@rezics/document';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { globalContextAnchor } from '../../src/semantic/context.ts';
import { bindCommandHistoryEvidence } from '../../src/history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../../src/history/contract/index.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createReportEffect } from '../../src/content/report-effect.ts';
import { eraseAccountReportItem } from '../../src/content/account-erasure-reactions.ts';
import readRevisionBatch from '../../src/content/read-revision-batch.sql';
import { createReport, readModerationReportReference, readRelatedReportCases } from '../../src/content/reports.ts';
import relatedCasesPage from '../../src/content/page-related-report-cases.sql';
import type { CloudEvent } from '../../src/events/log.ts';
import {
  createNativeContentSystemWithWriteRateOverrides,
  nativeOperator,
  registerNativeContentAccount,
  type NativeContentSystem,
} from './support/native-system.ts';
import {
  createDisclosureTurnstile,
  HIGH_RATE_OVERRIDES,
  seedGovernanceAuthority,
  seedResourceDenial,
} from './support/disclosure-fixtures.ts';
import { installRealmMember, provisionNativeDiscussionPlace } from './support/native-board-host.ts';
import { observeSql } from './support/sql-observer.ts';
import type { ContentCredential } from './support/system.ts';

let system: NativeContentSystem;
beforeAll(async () => {
  system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL! },
    HIGH_RATE_OVERRIDES,
  );
  await bootstrapRelease(system.database.pool, bundledRelease);
}, 120_000);
afterAll(async () => {
  await system?.close();
});

async function call(
  person: ContentCredential | null,
  method: string,
  path: string,
  body?: unknown,
  options: { key?: string; head?: string } = {},
) {
  const response = await system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        ...(person ? { authorization: `Bearer ${person.bearer}` } : {}),
        ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(options.key ?? crypto.randomUUID()) }),
        ...(options.head === undefined ? {} : { 'if-match': JSON.stringify(options.head) }),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  return { status: response.status, body: response.status === 204 ? {} : await response.json() };
}

async function realm(): Promise<string> {
  const owner = system.actors.other;
  const result = await call(owner, 'POST', '/v1/realms', {
    title: 'Inspection Realm',
    visibility: 'public',
    contextId: GLOBAL_CONTEXT,
  });
  expect(result.status).toBe(201);
  return result.body.realm.realmId as string;
}

async function catalogueSubject(): Promise<string> {
  const id = newId(0x4231);
  const actor = system.actors.other.actor;
  await createSubject(system.database.pool, {
    actor,
    target: { route: routeOf(id)!, id },
    item: { type: 'schema:Book', labels: { en: 'Moderation inspection Subject' } },
    release: { digest: bundledDigest, release: bundledRelease },
    idempotencyKey: crypto.randomUUID(),
    digest: createHash('sha256').update(id).digest(),
    async authorize(tx) {
      bindCommandHistoryEvidence(tx, [
        {
          accountId: actor.accountId,
          accountRoute: routeOf(actor.accountId)!,
          roles: ACCOUNT_ROLE_BITS.actor | ACCOUNT_ROLE_BITS.principal | ACCOUNT_ROLE_BITS['acting-human'],
        },
      ]);
      return true;
    },
  });
  return id;
}

async function project(reportId: string) {
  const effect = createReportEffect(system.database.pool);
  const { rows } = await system.database.pool.query('SELECT * FROM core.outbox WHERE subject=$1 AND type=$2', [
    reportId,
    effect.types[0],
  ]);
  for (const row of rows) {
    const event: CloudEvent = {
      specversion: '1.0',
      id: row.id,
      type: row.type,
      source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
      time: new Date(row.recorded_at).toISOString(),
      datacontenttype: 'application/json',
      sequence: String(row.position).padStart(19, '0'),
      subject: row.subject,
      data: row.data,
    };
    await effect.run(event);
  }
}

test('a retained pending report opens by exact id beyond its captured queue page', async () => {
  const targetId = await realm();
  const reporter = system.actors.author;
  const moderator = system.actors.moderator;
  await seedGovernanceAuthority(system.database.pool, routeOf(targetId)!, targetId, reporter.actor.accountId, [
    'report:create',
  ]);
  await seedGovernanceAuthority(system.database.pool, routeOf(targetId)!, targetId, moderator.actor.accountId, [
    'moderation:read_reports',
    'moderation:takedown',
    'realm:read',
  ]);
  const created = [] as string[];
  for (const evidence of ['First exact evidence', 'Second exact evidence', 'Third exact evidence']) {
    const response = await call(reporter, 'POST', '/v1/reports', {
      target: { kind: 'realm', id: targetId },
      reason: 'spam',
      evidence,
    });
    expect(response.status).toBe(201);
    created.push(response.body.reportId as string);
  }
  for (const id of created) await project(id);
  const page = await call(moderator, 'GET', `/v1/realms/${targetId}/reports?limit=1`);
  expect(page.status).toBe(200);
  const pageIds = page.body.reports.map((entry: { id: string }) => entry.id);
  expect(page.body.next).toBeString();
  const selectedId = created.find((id) => !pageIds.includes(id))!;

  const exact = await call(moderator, 'GET', `/v1/reports/${selectedId}`);
  expect(exact.status).toBe(200);
  expect(exact.body.report).toMatchObject({ id: selectedId, target: { kind: 'realm', id: targetId } });
  expect(exact.body.inspection).toMatchObject({
    currentTarget: { state: 'available', value: null },
    viewer: { canDismiss: true, canTakeDown: false },
  });
  expect(exact.body.inspection).toHaveProperty('reportedRevision.state', 'unavailable');
});

test('exact inspection conceals denied and unknown reports while reporter reads retain their contract', async () => {
  const targetId = await realm();
  const reporter = system.actors.author;
  const moderator = system.actors.moderator;
  await seedGovernanceAuthority(system.database.pool, routeOf(targetId)!, targetId, reporter.actor.accountId, [
    'report:create',
  ]);
  await seedGovernanceAuthority(system.database.pool, routeOf(targetId)!, targetId, moderator.actor.accountId, [
    'moderation:read_reports',
    'moderation:takedown',
  ]);
  const created = await call(reporter, 'POST', '/v1/reports', {
    target: { kind: 'realm', id: targetId },
    reason: 'spam',
    evidence: 'Retained exact evidence',
  });
  expect(created.status).toBe(201);
  const reportId = created.body.reportId as string;
  await project(reportId);

  const reporterRead = await call(reporter, 'GET', `/v1/reports/${reportId}`);
  expect(reporterRead.status).toBe(200);
  expect(reporterRead.body.report).toMatchObject({ evidence: 'Retained exact evidence', outcome: null });
  expect(reporterRead.body).not.toHaveProperty('inspection');
  expect(reporterRead.body.report).not.toHaveProperty('transactionId');

  const moderatorRead = await call(moderator, 'GET', `/v1/reports/${reportId}`);
  expect(moderatorRead.status).toBe(200);
  await seedResourceDenial(system.database.pool, routeOf(targetId)!, targetId, moderator.actor.accountId, [
    'moderation:read_reports',
  ]);
  expect((await call(moderator, 'GET', `/v1/reports/${reportId}`)).status).toBe(404);
  expect((await call(moderator, 'GET', `/v1/reports/${newId(routeOf(targetId)!)}`)).status).toBe(404);
});

async function reportDiscussion(label: string) {
  const owner = nativeOperator(system);
  const reporter = system.actors.author;
  const moderator = system.actors.moderator;
  const board = await provisionNativeDiscussionPlace(system.kernel, system.database.pool, owner, {
    label,
  });
  const grant = (target: string, actor: ContentCredential, actions: string[]) =>
    seedGovernanceAuthority(system.database.pool, routeOf(target)!, target, actor.actor.accountId, actions);
  for (const person of [owner, reporter, moderator]) {
    await installRealmMember(system.database.pool, board.realmId, person.actor.accountId);
    await grant(board.policyId, person, ['board:read']);
  }
  await grant(board.realmId, owner, ['thread:create']);
  const created = await call(owner, 'POST', '/v1/threads', {
    placeId: board.realmId,
    kind: 'discussion',
    title: label,
    body: fromPlainText('Original opening stays public'),
    licence: 'MIT',
    subjectIds: [],
    visibility: 'published',
  });
  expect(created.status).toBe(201);
  const thread = created.body.thread as { id: string; firstPost: { id: string; revisionId: string } };
  await grant(thread.id, owner, ['post:create']);
  for (const person of [reporter, moderator]) {
    await grant(thread.id, person, ['thread:read']);
    await grant(thread.firstPost.id, person, ['post:read']);
  }
  async function reply(text: string) {
    const result = await call(owner, 'POST', `/v1/threads/${thread.id}/posts`, {
      body: fromPlainText(text),
      licence: 'MIT',
      parentId: thread.firstPost.id,
      visibility: 'published',
    });
    expect(result.status).toBe(201);
    return result.body.post as { id: string; revisionId: string };
  }
  return { owner, reporter, moderator, thread, grant, reply, realmId: board.realmId };
}

test('a report cites one adopted clause independently of the reported revision and later rule edits', async () => {
  const { owner, reporter, moderator, thread, grant, reply, realmId } =
    await reportDiscussion('Specific community rule');
  const post = await reply('An undisclosed ending');
  await grant(post.id, reporter, ['post:read', 'report:create']);
  await grant(post.id, moderator, ['post:read', 'moderation:read_reports']);
  await grant(thread.id, moderator, ['moderation:read_reports']);

  // The source and the reported reply are in different discussions in the same Realm.
  const published = await call(owner, 'POST', '/v1/threads', {
    placeId: realmId,
    title: 'Reading group rules',
    kind: 'discussion',
    body: fromMarkdown('## Spoilers\n\nMark the ending.\n\n## Advertising\n\nNo promotions.', 'text'),
    licence: 'MIT',
    subjectIds: [],
    visibility: 'published',
  });
  expect(published.status).toBe(201);
  const source = published.body.thread.firstPost;
  const pin = { postId: source.id, revisionId: source.revisionId };
  const [spoilers, paragraph, ads] = source.body.doc.content;
  const ruleRef = { ...pin, blockId: spoilers.attrs.id };
  const target = { kind: 'post', id: post.id };
  const filing = { target, revisionId: post.revisionId, reason: 'realm_rule', ruleRef };
  const send = (input: unknown, key?: string) => call(reporter, 'POST', '/v1/reports', input, key ? { key } : {});
  const realmPath = `/v1/realms/${realmId}`;
  const initial = await call(owner, 'GET', realmPath);
  expect(initial.status).toBe(200);
  const select = (head: string, revisionId: string) =>
    call(
      owner,
      'PATCH',
      realmPath,
      {
        presentation: { ...initial.body.realm.presentation, rules: { ...pin, revisionId } },
      },
      { head },
    );

  expect((await send(filing)).status).toBe(404);
  const selected = await select(initial.body.realm.headRevisionId, pin.revisionId);
  expect(selected.status).toBe(200);
  for (const invalid of [
    { target, reason: 'realm_rule' },
    { ...filing, reason: 'spam' },
    { ...filing, ruleRef: { ...ruleRef, title: 'Invented label' } },
    { ...filing, ruleRef: { ...ruleRef, blockId: '   ' } },
    { target: { kind: 'realm', id: realmId }, reason: 'realm_rule', ruleRef },
  ])
    expect((await send(invalid)).status).toBe(400);
  for (const blockId of [paragraph.attrs.id, 'unknown']) {
    expect((await send({ ...filing, ruleRef: { ...pin, blockId } })).status).toBe(404);
  }
  const other = await reportDiscussion('Another community');
  await other.grant(other.thread.id, reporter, ['report:create']);
  expect((await send({ target: { kind: 'thread', id: other.thread.id }, reason: 'realm_rule', ruleRef })).status).toBe(
    404,
  );

  const edited = await call(
    owner,
    'POST',
    `/v1/posts/${pin.postId}/revisions`,
    {
      body: fromMarkdown('## Discussion guidelines\n\nPlease be civil.', 'text'),
    },
    { head: pin.revisionId },
  );
  expect(edited.status).toBe(200);
  const next = edited.body.post;
  const replacement = { postId: pin.postId, revisionId: next.revisionId, blockId: next.body.doc.content[0].attrs.id };
  expect((await send({ ...filing, ruleRef: replacement })).status).toBe(404);
  // Anonymous filing and account erasure both give a null reporter ID.
  // Only the former keeps the submitted rule reference.
  const provider = createDisclosureTurnstile();
  const anonymous = await createReport(
    {
      pool: system.database.pool,
      access: system.access,
      routeKey: system.routeKey,
      clock: () => new Date(),
      anonymousVerifier: provider.verifier,
    },
    { kind: 'anonymous' },
    { target: { kind: 'thread', id: thread.id }, reason: 'realm_rule', ruleRef },
    {
      botToken: provider.mint(),
      idempotencyKey: crypto.randomUUID(),
      requestId: crypto.randomUUID(),
      deadline: Date.now() + 30_000,
    },
  );
  const threadCase = await call(moderator, 'GET', `/v1/reports/${anonymous.value.reportId}`);
  expect(threadCase.status).toBe(200);
  expect(threadCase.body.report).toMatchObject({ reporterId: null, reason: 'realm_rule', ruleRef, revisionId: null });

  const key = crypto.randomUUID();
  const saved = await send(filing, key);
  expect(saved.status).toBe(201);
  const reportId = saved.body.reportId as string;
  expect((await send(filing, key)).body).toEqual(saved.body);
  expect((await send({ ...filing, ruleRef: { ...pin, blockId: ads.attrs.id } }, key)).status).toBe(422);
  await project(reportId);

  // Change the pin while preparation holds the original source snapshot.
  // An exact retry must still check the writer's selection before returning its receipt.
  const observer = observeSql(system.database.pool);
  const barrier = observer.hold({ statement: readRevisionBatch.sql }, 'after');
  const retry = send(filing, key);
  try {
    const sourceRead = await Promise.race([
      barrier.entered,
      retry.then(() => {
        throw new Error('Skipped the current Realm selection');
      }),
    ]);
    expect(JSON.stringify(sourceRead.parameters)).toContain(pin.revisionId);
    expect((await select(selected.body.realm.headRevisionId, next.revisionId)).status).toBe(200);
  } finally {
    barrier.release();
    await observer.close();
  }
  expect((await retry).status).toBe(404);
  expect((await send(filing)).status).toBe(404);
  const fresh = await send({ ...filing, ruleRef: replacement });
  expect(fresh.status).toBe(201);
  await seedResourceDenial(system.database.pool, routeOf(pin.postId)!, pin.postId, reporter.actor.accountId, [
    'post:read',
  ]);
  expect((await send({ ...filing, ruleRef: replacement })).status).toBe(404);

  const path = `/v1/reports/${reportId}`;
  const own = await call(reporter, 'GET', path);
  const history = await call(reporter, 'GET', `/v1/reports/me?reportId=${reportId}`);
  const reviewed = await call(moderator, 'GET', path);
  const queue = await call(moderator, 'GET', `/v1/posts/${post.id}/reports`);
  for (const read of [own, history, reviewed, queue]) {
    expect(read.status).toBe(200);
    expect(JSON.stringify(read.body)).not.toContain('Mark the ending.');
  }
  for (const record of [own.body.report, history.body.entries[0], reviewed.body.report, queue.body.reports[0]])
    expect(record).toMatchObject({ ...filing, id: reportId, evidence: null });
  expect(reviewed.body.inspection.reportedRevision.value.revisionId).toBe(post.revisionId);

  await eraseAccountReportItem({ pool: system.database.pool }, reporter.actor.accountId, routeOf(reportId)!, reportId);
  const minimized = await call(moderator, 'GET', path);
  expect(minimized.status).toBe(200);
  expect(minimized.body.report).toMatchObject({ reason: 'realm_rule', reporterId: null });
  expect(minimized.body.report).not.toHaveProperty('ruleRef');
}, 60_000);

test('a moderator can dismiss a retained report after the author erases the reported reply', async () => {
  const { owner, reporter, moderator, grant, reply } = await reportDiscussion('Retained reply report');
  const replyBody = 'Reply text that must disappear after author erasure';
  const post = await reply(replyBody);
  await grant(post.id, reporter, ['post:read', 'report:create']);
  await grant(post.id, moderator, ['post:read', 'moderation:read_reports']);
  const reported = await call(reporter, 'POST', '/v1/reports', {
    target: { kind: 'post', id: post.id },
    revisionId: post.revisionId,
    reason: 'spam',
    evidence: 'Exact reporter evidence remains available.',
  });
  expect(reported.status).toBe(201);
  const path = `/v1/reports/${reported.body.reportId}`;
  const erased = await call(owner, 'DELETE', `/v1/posts/${post.id}`);
  expect(erased.status).toBe(204);

  const readOnly = await call(moderator, 'GET', path);
  expect(readOnly.status).toBe(200);
  expect(readOnly.body.inspection.viewer).toEqual({ canDismiss: false, canTakeDown: false });

  await grant(post.id, moderator, ['moderation:takedown']);
  const review = await call(moderator, 'GET', path);
  expect(review.status).toBe(200);
  expect(review.body.report).toMatchObject({ outcome: null, evidence: 'Exact reporter evidence remains available.' });
  expect(review.body.inspection).toMatchObject({
    currentTarget: { state: 'erased', value: null, destination: null },
    viewer: { canDismiss: true, canTakeDown: false },
  });
  expect(JSON.stringify(review.body)).not.toContain(replyBody);
  const inspect = () => call(moderator, 'POST', path + ':inspectRestricted', {});
  expect((await inspect()).status).toBe(404);
  await grant(GLOBAL_CONTEXT, moderator, ['moderation:inspect_restricted']);
  const original = await inspect();
  expect(original.status).toBe(200);
  expect(original.body.text).toContain(replyBody);
  const audit = await system.database.pool.query(
    "SELECT data FROM core.outbox WHERE type='com.rezics.content.report.restricted-inspected.v1' AND subject=$1",
    [reported.body.reportId],
  );
  expect(audit.rows).toEqual([{ data: { reportId: reported.body.reportId, revisionId: post.revisionId } }]);
  expect((await call(moderator, 'POST', `${path}:dismiss`, {})).status).toBe(200);
  const own = await call(reporter, 'GET', path);
  expect(own.body.report).toMatchObject({ outcome: 'dismissed', targetAvailability: 'unavailable' });
}, 60_000);

test('reviewed takedown fences the exact current Post or Thread opening revision', async () => {
  const { owner, reporter, moderator, grant, thread, reply } = await reportDiscussion('Reviewed takedown');
  const post = await reply('Originally reviewed reply');
  const revise = async (selected: { id: string; revisionId: string }) => {
    const result = await call(
      owner,
      'POST',
      `/v1/posts/${selected.id}/revisions`,
      { body: fromPlainText('Revised after moderator review') },
      { head: selected.revisionId },
    );
    expect(result.status).toBe(200);
    expect(result.body.post.revisionId).not.toBe(selected.revisionId);
    return result.body.post.revisionId as string;
  };
  const revisedReply = await revise(post);
  const revisedOpening = await revise(thread.firstPost);
  for (const target of [
    { kind: 'post', id: post.id, stale: post.revisionId, current: revisedReply },
    { kind: 'thread', id: thread.id, stale: thread.firstPost.revisionId, current: revisedOpening },
  ]) {
    await grant(target.id, moderator, ['moderation:takedown']);
    const path = `/v1/${target.kind}s/${target.id}:takeDown`;
    const decisionCount = async () =>
      (
        await system.database.pool.query<{ count: number }>(
          'SELECT count(*)::integer AS count FROM content.moderation_decision WHERE route=$1 AND target_kind=$2 AND target_id=$3',
          [routeOf(target.id), target.kind, target.id],
        )
      ).rows[0]?.count;
    const body = { reason: 'Report reviewed under current policy' };
    const key = crypto.randomUUID();
    const denied = await call(reporter, 'POST', path, { ...body, expectedRevisionId: target.stale }, { key });
    expect(denied.status).toBe(403);
    const stale = await call(moderator, 'POST', path, { ...body, expectedRevisionId: target.stale }, { key });
    expect(stale.status).toBe(412);
    expect(stale.body.code).toBe('precondition_failed');
    if (target.kind === 'thread') {
      const replyAsOpening = await call(
        moderator,
        'POST',
        path,
        { ...body, expectedRevisionId: revisedReply },
        { key },
      );
      expect(replyAsOpening.status).toBe(412);
    }
    expect(await decisionCount()).toBe(0);
    const input = { ...body, expectedRevisionId: target.current };
    const accepted = await call(moderator, 'POST', path, input, { key });
    expect(accepted.status).toBe(200);
    const replay = await call(moderator, 'POST', path, input, { key });
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(accepted.body);
    expect((await call(moderator, 'POST', path, input)).status).toBe(412);
    expect(await decisionCount()).toBe(1);
  }
}, 60_000);

test('a Realm moderator cannot inspect a catalogue report without current Global authority', async () => {
  const targetId = await catalogueSubject();
  const reporter = system.actors.author;
  const moderator = system.actors.moderator;
  const realmId = await realm();
  await seedGovernanceAuthority(
    system.database.pool,
    globalContextAnchor.resource.route,
    globalContextAnchor.resource.id,
    reporter.actor.accountId,
    ['report:create'],
  );
  await seedGovernanceAuthority(system.database.pool, routeOf(targetId)!, targetId, reporter.actor.accountId, [
    'subject:read',
  ]);
  await seedGovernanceAuthority(system.database.pool, routeOf(realmId)!, realmId, moderator.actor.accountId, [
    'moderation:read_reports',
  ]);

  const created = await call(reporter, 'POST', '/v1/reports', {
    target: { kind: 'subject', id: targetId },
    reason: 'spam',
    evidence: 'Catalogue report evidence.',
  });
  expect(created.status).toBe(201);
  const reportId = created.body.reportId as string;
  expect((await call(moderator, 'GET', `/v1/reports/${reportId}`)).status).toBe(404);

  await seedGovernanceAuthority(
    system.database.pool,
    globalContextAnchor.resource.route,
    globalContextAnchor.resource.id,
    moderator.actor.accountId,
    ['moderation:read_reports'],
  );
  const inspected = await call(moderator, 'GET', `/v1/reports/${reportId}`);
  expect(inspected.status).toBe(200);
  expect(inspected.body.report).toMatchObject({ id: reportId, target: { kind: 'subject', id: targetId } });
  expect(inspected.body.inspection).toHaveProperty('currentTarget.state');

  await seedResourceDenial(
    system.database.pool,
    globalContextAnchor.resource.route,
    globalContextAnchor.resource.id,
    moderator.actor.accountId,
    ['moderation:read_reports'],
  );
  expect((await call(moderator, 'GET', `/v1/reports/${reportId}`)).status).toBe(404);
});

test('related moderation cases cross the queue window under exact current target and moderator authority', async () => {
  const reporter = system.actors.author;
  const fixtureId = crypto.randomUUID().replaceAll('-', '');
  const { accountId } = await registerNativeContentAccount(system, {
    key: `related-cases-${fixtureId}`,
    handle: `relatedcases${fixtureId.slice(0, 12)}`,
    email: `relatedcases-${fixtureId}@content.test`,
    password: 'ordinary native registration password',
  });
  const moderator = await system.auth.issue({
    accountId,
    clientId: system.auth.ordinaryClient.id,
    scopes: system.auth.ordinaryScopes,
  });
  const owner = nativeOperator(system);
  const board = await provisionNativeDiscussionPlace(system.kernel, system.database.pool, owner, {
    label: 'Related reports',
  });
  const grant = (target: string, actor: ContentCredential, actions: string[]) =>
    seedGovernanceAuthority(system.database.pool, routeOf(target)!, target, actor.actor.accountId, actions);
  for (const actor of [owner, reporter, moderator]) {
    await installRealmMember(system.database.pool, board.realmId, actor.actor.accountId);
    await grant(board.policyId, actor, ['board:read']);
  }
  await grant(board.realmId, owner, ['thread:create']);
  async function thread(title: string) {
    const created = await call(owner, 'POST', '/v1/threads', {
      placeId: board.realmId,
      kind: 'discussion',
      title,
      body: fromPlainText(title),
      licence: 'MIT',
      subjectIds: [],
      visibility: 'published',
    });
    expect(created.status).toBe(201);
    const target = created.body.thread as { id: string; firstPost: { id: string } };
    await grant(target.id, reporter, ['thread:read', 'report:create']);
    await grant(target.id, moderator, ['thread:read', 'moderation:read_reports']);
    for (const actor of [reporter, moderator]) await grant(target.firstPost.id, actor, ['post:read']);
    return target.id;
  }
  const targetId = await thread('Selected report discussion');
  const unrelatedId = await thread('Unrelated discussion in the same Realm');
  async function report(threadId: string) {
    const created = await call(reporter, 'POST', '/v1/reports', {
      target: { kind: 'thread', id: threadId },
      reason: 'spam',
      evidence: 'Independent submitted evidence',
    });
    expect(created.status).toBe(201);
    const id = created.body.reportId as string;
    await project(id);
    return id;
  }

  const withdrawnId = await report(targetId);
  const pendingId = await report(targetId);
  const selectedId = await report(targetId);
  const unrelatedReportId = await report(unrelatedId);
  expect((await call(reporter, 'POST', `/v1/reports/${withdrawnId}:withdraw`)).status).toBe(200);
  const queue = await call(moderator, 'GET', `/v1/threads/${targetId}/reports?limit=1&status=pending`);
  expect(queue.status).toBe(200);
  expect(queue.body.reports).toHaveLength(1);
  expect(queue.body.next).toBeString();

  const deps = {
    pool: system.database.pool,
    access: system.access,
    routeKey: system.routeKey,
    clock: () => new Date(),
  };
  const context = (person: ContentCredential) => ({ actor: person.actor, deadline: Date.now() + 30_000 });
  const related = await readRelatedReportCases(deps, selectedId, context(moderator));
  expect(related).toHaveLength(2);
  expect(related!.find(({ id }) => id === pendingId)).toEqual({
    id: pendingId,
    createdAt: expect.any(String),
    outcome: null,
    resolvedAt: null,
  });
  expect(related!.find(({ id }) => id === withdrawnId)).toEqual({
    id: withdrawnId,
    createdAt: expect.any(String),
    outcome: 'withdrawn',
    resolvedAt: expect.any(String),
  });
  expect(related!.map(({ id }) => id)).not.toContain(unrelatedReportId);
  expect(await readRelatedReportCases(deps, selectedId, context(reporter))).toBeNull();

  const exactPath = `/v1/reports/${selectedId}`;
  const ordinary = await call(moderator, 'GET', exactPath);
  expect(ordinary.status).toBe(200);
  expect(ordinary.body.inspection).not.toHaveProperty('relatedCases');
  const relatedPath = `${exactPath}?includeRelatedCases=true`;
  const inspected = await call(moderator, 'GET', relatedPath);
  expect(inspected.status).toBe(200);
  expect(inspected.body.inspection.relatedCases).toEqual(related);
  const ownReport = await call(reporter, 'GET', relatedPath);
  expect(ownReport.status).toBe(200);
  expect(ownReport.body).not.toHaveProperty('inspection');

  const observer = observeSql(system.database.pool);
  const barrier = observer.hold({ statement: relatedCasesPage.sql }, 'after');
  const inFlight = readRelatedReportCases(deps, selectedId, context(moderator));
  try {
    await Promise.race([
      barrier.entered,
      inFlight.then(() => {
        throw new Error('Related case selection completed before reaching the native page query');
      }),
    ]);
    await seedResourceDenial(system.database.pool, routeOf(targetId)!, targetId, moderator.actor.accountId, [
      'thread:read',
    ]);
  } finally {
    barrier.release();
    await observer.close();
  }
  expect(await inFlight).toBeNull();
  expect(await readRelatedReportCases(deps, selectedId, context(moderator))).toBeNull();
  expect((await call(moderator, 'GET', relatedPath)).body.inspection).not.toHaveProperty('relatedCases');
  expect((await readModerationReportReference(deps, selectedId, context(moderator))).value?.id).toBe(selectedId);
  await seedResourceDenial(system.database.pool, routeOf(targetId)!, targetId, moderator.actor.accountId, [
    'moderation:read_reports',
  ]);
  expect((await readModerationReportReference(deps, selectedId, context(moderator))).value).toBeNull();
}, 60_000);
