import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { resolveAppeal } from '../../src/content/appeals.ts';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import { createManuscriptErasureEffect, eraseManuscriptPage } from '../../src/content/manuscript-protection-erasure.ts';
import {
  composeModerationDecision,
  createModerationDecisionEffect,
  readModerationDecisionForAuthor,
} from '../../src/content/moderation-decisions.ts';
import { createReportEffect } from '../../src/content/report-effect.ts';
import { createReportOutcomeEffect } from '../../src/content/report-outcomes.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { HIGH_RATE_OVERRIDES, seedGovernanceAuthority, seedResourceDenial } from './support/disclosure-fixtures.ts';
import { createNativeContentSystemWithWriteRateOverrides, type NativeContentSystem } from './support/native-system.ts';

setDefaultTimeout(180_000);
type Viewer = 'author' | 'moderator' | 'other' | 'anonymous' | { bearer: string };
let system: NativeContentSystem;
const pool = () => system.database.pool;
const source = (title: string) => ({ title, body: fromPlainText(title + ' text'), licence: 'MIT', subjectIds: [] });
const api = (target: HostedDocumentTarget) => `/v1/manuscripts/${target.catalogueId}/documents/${target.documentId}`;
const mod = (id: string) => '/v1/manuscript-documents/' + id;
const reason = 'Review this source';

beforeAll(async () => {
  system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL! },
    HIGH_RATE_OVERRIDES,
  );
  await bootstrapRelease(pool(), bundledRelease);
  for (const viewer of ['moderator', 'other'] as const)
    await seedGovernanceAuthority(pool(), 0, GLOBAL_CONTEXT, system.actors[viewer].actor.accountId, [
      'moderation:takedown',
      'moderation:read_reports',
      'report:create',
    ]);
});
afterAll(async () => system?.close());

async function call<T = Record<string, unknown>>(
  viewer: Viewer,
  path: string,
  status: number,
  body?: unknown,
  options: { key?: string; head?: string; method?: 'PUT' | 'POST' } = {},
) {
  const bearer =
    typeof viewer === 'object' ? viewer.bearer : viewer === 'anonymous' ? null : system.actors[viewer].bearer;
  const response = await system.kernel.handle(
    new Request('https://content.test' + path, {
      method: options.method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(bearer ? { authorization: 'Bearer ' + bearer } : {}),
        ...(body === undefined
          ? {}
          : {
              'content-type': 'application/json',
              'idempotency-key': JSON.stringify(options.key ?? crypto.randomUUID()),
            }),
        ...(options.head ? { 'if-match': JSON.stringify(options.head) } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const text = await response.text();
  expect(response.status, path + ' ' + text).toBe(status);
  return JSON.parse(text) as T;
}

async function latestEvent(type: string, subject: string): Promise<CloudEvent> {
  const partition = partitionOf(routeOf(subject)!);
  const { rows } = await pool().query(
    `SELECT id,epoch,position::text,data,recorded_at FROM core.outbox
     WHERE partition_no=$1 AND type=$2 AND subject=$3 ORDER BY epoch DESC,position DESC LIMIT 1`,
    [partition, type, subject],
  );
  const row = rows[0]!;
  return {
    specversion: '1.0',
    id: row.id,
    source: `urn:rezics:log:${partition}.${row.epoch}`,
    type,
    subject,
    sequence: row.position.padStart(19, '0'),
    datacontenttype: 'application/json',
    time: new Date(row.recorded_at).toISOString(),
    data: row.data,
  };
}

async function draft(viewer: Viewer = 'author') {
  const opening = await call<HostedDocumentTarget>(viewer, '/v1/manuscripts', 201, source('Private opening'));
  const chapter = await call<HostedDocumentTarget>(
    viewer,
    `/v1/manuscripts/${opening.catalogueId}/documents`,
    201,
    source('Working title'),
  );
  return { opening, chapter };
}

async function release() {
  const { opening, chapter } = await draft();
  const { catalogueId } = opening;
  const occurrenceId = newId(routeOf(catalogueId)!);
  const catalogue = '/v1/hostedCatalogues/' + catalogueId;
  const head = await call<{ revisionId: string }>('author', catalogue + '?kind=structure', 200);
  const structure = await call<{ revisionId: string }>('author', catalogue + ':appendRootChapter', 200, {
    expectedRevisionId: head.revisionId,
    occurrenceId,
    title: 'Published placement',
    target: chapter,
  });
  const published = await call<HostedDocumentTarget>(
    'author',
    `/v1/manuscripts/${catalogueId}/visibility`,
    200,
    { visibility: 'published' },
    { method: 'PUT', head: opening.revisionId },
  );
  const { revisionId: publicationId } = await call<{ revisionId: string }>('author', catalogue + ':publish', 200, {
    expectedRevisionId: structure.revisionId,
    expectedPublicationId: null,
    occurrenceIds: [occurrenceId],
  });
  const address = `${catalogue}/occurrences/${occurrenceId}?revisionId=${publicationId}`;
  const report = {
    target: { kind: 'manuscript', id: chapter.documentId },
    revisionId: chapter.revisionId,
    reason: 'spam',
    manuscript: { catalogueId, sha256: chapter.sha256, occurrenceId, publicationId },
  };
  return { opening: published, chapter, address, report };
}

async function pendingRestriction(target: HostedDocumentTarget, viewer: Viewer = 'author') {
  await call('moderator', mod(target.documentId) + ':restrictRevision', 200, {
    reason,
    revisionId: target.revisionId,
    mode: 'public',
  });
  const result = await pool().query<{ decision_id: string }>(
    `SELECT decision_id FROM content.moderation_decision
     WHERE route=$1 AND manuscript_id=$2 AND manuscript_revision_id=$3`,
    [routeOf(target.documentId), target.documentId, target.revisionId],
  );
  expect(result.rows).toHaveLength(1);
  const decisionId = result.rows[0]!.decision_id;
  const path = '/v1/moderation-decisions/' + decisionId;
  const { id } = await call<{ id: string }>(viewer, path + ':appeal', 201, {
    statement: 'Please review this restriction',
  });
  const status = '/v1/moderation-appeals/' + id;
  return { id, decisionId, path, status, resolve: status + ':resolve' };
}

async function outcomeNotice(id: string, decisionId: string, status: 'upheld' | 'reversed') {
  const event = await latestEvent('com.rezics.content.moderation.appeal-resolved.v1', id);
  const effect = createModerationDecisionEffect(pool());
  await effect.run(event);
  await effect.run(event);
  const account = system.actors.author.actor.accountId;
  const rows = await pool().query(
    `SELECT notice_id FROM content.notice
     WHERE route=$1 AND recipient_id=$2 AND decision_id=$3 AND source_id=$4`,
    [routeOf(account), account, decisionId, id],
  );
  expect(rows.rows).toHaveLength(1);
  const inbox = await call<{ items: Array<{ decisionId: string | null; summary: string }> }>(
    'author',
    '/v1/accounts/' + account + '/notifications?limit=50',
    200,
  );
  const notices = inbox.items.filter(
    (item) => item.decisionId === decisionId && item.summary === 'the manuscript decision was ' + status,
  );
  expect(notices).toHaveLength(1);
  expect(notices[0]).toMatchObject({
    target: { state: 'withheld', threadId: null, postId: null, boardId: null, threadTitle: null, boardTitle: null },
    actions: { open: { kind: 'moderation_decision', decisionId } },
  });
}

async function appeal(target: HostedDocumentTarget, securityRevision: string) {
  const event = await latestEvent('com.rezics.content.manuscript.restricted.v1', target.documentId);
  expect(event.data).toEqual({ targetKind: 'manuscript', targetId: target.documentId, securityRevision });
  const effect = createModerationDecisionEffect(pool());
  await effect.run(event);
  await effect.run(event);
  const notices = await pool().query<{ decision_id: string }>(
    `SELECT n.decision_id FROM content.notice n JOIN content.moderation_decision d ON d.decision_id=n.decision_id
     WHERE n.recipient_id=$1 AND n.thread_id IS NULL AND n.post_id IS NULL AND d.target_kind='manuscript'
       AND d.target_id=$2 AND d.security_revision=$3`,
    [system.actors.author.actor.accountId, target.documentId, securityRevision],
  );
  expect(notices.rows).toHaveLength(1);
  const decision = '/v1/moderation-decisions/' + notices.rows[0]!.decision_id;
  const summary = await call('author', decision, 200);
  expect(summary).toMatchObject({
    targetKind: 'manuscript',
    targetId: target.documentId,
    viewer: { affectedAuthor: true },
  });
  expect(summary).not.toHaveProperty('authorId');
  expect(summary).not.toHaveProperty('deciderAccountId');
  await call('other', decision + ':appeal', 404, { statement: 'Not my work' });
  const submitted = await call<{ id: string }>('author', decision + ':appeal', 201, { statement: 'Please review' });
  const queue = await call('other', mod(target.documentId) + '/appeals', 200);
  expect(queue.appeals).toMatchObject([
    { id: submitted.id, canResolve: true, targetContext: { state: 'unavailable' } },
  ]);
  const path = '/v1/moderation-appeals/' + submitted.id + ':resolve';
  const resolution = { outcome: 'reverse', statement: 'Restored independently' };
  await call('moderator', path, 403, resolution);
  const key = crypto.randomUUID();
  const resolved = await call('other', path, 200, resolution, { key });
  expect(await call('other', path, 200, resolution, { key })).toEqual(resolved);
  await call('other', path, 409, resolution);
  return { path, key, resolution };
}

test('a Global reviewer reverses the right decision without publishing the private opening or lifting a newer hold', async () => {
  const { opening, chapter } = await draft();
  const path = mod(opening.documentId) + ':takeDown';
  const input = { reason, expectedRevisionId: opening.revisionId };
  await call('author', path, 403, input);
  await call('moderator', path, 412, { reason, expectedRevisionId: chapter.revisionId });
  const key = crypto.randomUUID();
  const receipt = await call<{ securityRevision: string }>('moderator', path, 200, input, { key });
  expect(Object.keys(receipt)).toEqual(['securityRevision']);
  expect(await call('moderator', path, 200, input, { key })).toEqual(receipt);
  await call('author', api(chapter), 404);
  const prior = await appeal(opening, receipt.securityRevision);
  expect(await call('author', api(opening), 200)).toMatchObject({ visibility: 'draft' });
  await call('anonymous', '/v1/hostedCatalogues/' + opening.catalogueId, 404);
  await call('moderator', path, 200, input);
  await call('other', prior.path, 200, prior.resolution, { key: prior.key });
  await call('author', api(opening), 404);
});

test('report admission, late report outcomes and reversal bind the exact released revision after a private save', async () => {
  const { opening, chapter, address, report } = await release();
  const description = `/v1/hostedCatalogues/${opening.catalogueId}?kind=publication&includeTitle=1&includeEstimates=1`;
  const estimates = async () => (await call('anonymous', description, 200)).estimates;
  const saved = await call<HostedDocumentTarget>('author', api(chapter), 200, source('Later draft'), {
    method: 'PUT',
    head: chapter.revisionId,
  });
  await call('other', '/v1/reports', 404, {
    ...report,
    revisionId: saved.revisionId,
    manuscript: { ...report.manuscript, sha256: saved.sha256 },
  });
  await call('other', '/v1/reports', 404, {
    ...report,
    manuscript: { ...report.manuscript, occurrenceId: newId(routeOf(opening.catalogueId)!) },
  });
  const key = crypto.randomUUID();
  const receipt = await call<{ reportId: string }>('other', '/v1/reports', 201, report, { key });
  expect(Object.keys(receipt)).toEqual(['reportId']);
  const restrict = mod(chapter.documentId) + ':restrictRevision';
  await call('moderator', restrict, 404, { reason, revisionId: opening.revisionId, mode: 'hard' });
  const restricted = await call<{ securityRevision: string }>('moderator', restrict, 200, {
    reason,
    revisionId: chapter.revisionId,
    mode: 'hard',
  });
  await call('other', '/v1/reports', 404, report, { key });
  await call('author', api(chapter) + '?revisionId=' + chapter.revisionId, 404);
  expect(await call('author', api(chapter), 200)).toMatchObject({ revisionId: saved.revisionId });
  const withheld = await call('anonymous', address, 200);
  expect(withheld).toMatchObject({ occurrence: { availability: 'unavailable' }, document: null });
  expect(withheld.occurrence).not.toHaveProperty('title');
  expect(await estimates()).toBeUndefined();

  // Out-of-order delivery must find the exact decision even after another restriction.
  const outcome = createReportOutcomeEffect(pool());
  await outcome.run(await latestEvent('com.rezics.content.manuscript.restricted.v1', chapter.documentId));
  await appeal(chapter, restricted.securityRevision);
  expect(await call('anonymous', address, 200)).toMatchObject({ document: { sha256: chapter.sha256 } });
  expect(await estimates()).toEqual({ chapterCount: 1, characterCount: 16, wordCount: 3 });
  await call('moderator', restrict, 200, { reason, revisionId: saved.revisionId, mode: 'public' });
  expect(await estimates()).toBeUndefined();
  await createReportEffect(pool()).run(await latestEvent('com.rezics.content.report.created.v1', receipt.reportId));
  await outcome.run(await latestEvent('com.rezics.content.report-target.projected.v1', chapter.documentId));
  const queue = await call('moderator', '/v1/catalogue/reports?targetKind=manuscript', 200);
  expect(queue.reports).toContainEqual(expect.objectContaining({ id: receipt.reportId, target: report.target }));
  const result = await pool().query(
    `SELECT r.outcome,d.manuscript_revision_id FROM content.report r
     JOIN content.moderation_decision d ON d.decision_id=r.decision_id WHERE r.report_id=$1`,
    [receipt.reportId],
  );
  expect(result.rows).toEqual([{ outcome: 'actioned', manuscript_revision_id: chapter.revisionId }]);
  const inspection = await call('moderator', '/v1/reports/' + receipt.reportId, 200);
  expect(JSON.stringify(inspection)).not.toContain('Later draft');
  expect(JSON.stringify(inspection)).not.toContain('Working title');
  expect(await call('author', api(chapter), 200)).toMatchObject({ revisionId: saved.revisionId });
});

test('only public opening evidence is reportable and a public restriction retains private access', async () => {
  const { opening, address } = await release();
  const pending = await call<HostedDocumentTarget>('author', api(opening), 200, source('Private correction'), {
    method: 'PUT',
    head: opening.revisionId,
  });
  const report = {
    target: { kind: 'manuscript', id: opening.documentId },
    revisionId: opening.revisionId,
    reason: 'spam',
    manuscript: { catalogueId: opening.catalogueId, sha256: opening.sha256 },
  };
  await call('other', '/v1/reports', 404, {
    ...report,
    revisionId: pending.revisionId,
    manuscript: { ...report.manuscript, sha256: pending.sha256 },
  });
  await call('other', '/v1/reports', 404, { ...report, manuscript: { ...report.manuscript, language: 'fr' } });
  await call('other', '/v1/reports', 404, { ...report, manuscript: { ...report.manuscript, sha256: '0'.repeat(64) } });
  const key = crypto.randomUUID();
  const receipt = await call('other', '/v1/reports', 201, report, { key });
  const hold = await call<{ securityRevision: string }>(
    'moderator',
    mod(opening.documentId) + ':restrictRevision',
    200,
    {
      reason,
      revisionId: opening.revisionId,
      mode: 'public',
    },
  );
  await call('anonymous', address, 404);
  await call('other', '/v1/reports', 404, report, { key });
  expect(await call('author', api(opening), 200)).toMatchObject({
    revisionId: pending.revisionId,
    openingChanged: true,
  });
  await appeal(opening, hold.securityRevision);
  expect(await call('other', '/v1/reports', 201, report, { key })).toEqual(receipt);
  await call('anonymous', address, 200);
});

for (const [outcome, eraseFirst] of [
  ['uphold', true],
  ['reverse', true],
  ['reverse', false],
] as const) {
  test(
    eraseFirst
      ? 'a live appellant receives one outcome after erasing the opening before ' + outcome
      : 'a live appellant receives a reversal once when erasure precedes delivery',
    async () => {
      const { opening, address } = await release();
      const pending = await pendingRestriction(opening);
      const erase = () => call('author', api(opening) + ':erase', 200, {}, { head: opening.revisionId });
      if (eraseFirst) await erase();
      const status = outcome === 'uphold' ? 'upheld' : 'reversed';
      const body = { outcome, statement: 'Independent review' };
      const key = crypto.randomUUID();
      const receipt = await call('other', pending.resolve, 200, body, { key });
      if (!eraseFirst) await erase();
      const request = await latestEvent('com.rezics.content.manuscript.erasure-requested.v1', opening.documentId);
      await createManuscriptErasureEffect(pool()).run(request);
      expect(await call('other', pending.resolve, 200, body, { key })).toEqual(receipt);
      await outcomeNotice(pending.id, pending.decisionId, status);
      const hold = await pool().query(
        `SELECT lifted_at IS NOT NULL AS lifted FROM content.manuscript_revision_restriction
         WHERE route=$1 AND decision_id=$2`,
        [routeOf(pending.decisionId), pending.decisionId],
      );
      expect(hold.rows).toEqual([{ lifted: !eraseFirst }]);
      const page = await call('author', pending.path, 200);
      expect(page).toMatchObject({
        viewer: { affectedAuthor: true },
        targetContext: { state: 'unavailable' },
        appeal: { id: pending.id, outcome: status, statement: body.statement },
      });
      expect(JSON.stringify(page)).not.toContain('Private opening');
      expect(await call('author', pending.status, 200)).toEqual({
        id: pending.id,
        decisionId: pending.decisionId,
        status,
      });
      await call('other', pending.path, 404);
      await call('other', pending.status, 404);
      await call('author', api(opening), 404);
      await call('anonymous', address, 404);
    },
  );
}

test('revoking an author session during decision preparation withholds the retained case and notice', async () => {
  const viewer = await accountDeletionRuntime(system).person();
  const { opening } = await draft(viewer);
  const pending = await pendingRestriction(opening, viewer);
  const deps = { pool: pool(), access: system.access };
  const deadline = Date.now() + 10000;
  const actor = await system.access.authenticate(viewer.bearer, { pool: deps.pool, deadline });
  const context = { actor, deadline };
  expect(await readModerationDecisionForAuthor(deps, pending.decisionId, context)).not.toBeNull();
  let projected = false;
  const result = await composeModerationDecision(deps, pending.decisionId, context, async () => ({
    async observe() {
      const change = await deps.pool.query(
        'UPDATE access.account SET minimum_authn_epoch=$3 WHERE route=$1 AND account_id=$2',
        [routeOf(viewer.accountId), viewer.accountId, actor.authnEpoch + 1],
      );
      expect(change.rowCount).toBe(1);
      return true;
    },
    async value() {
      projected = true;
      return {};
    },
  }));
  expect(result).toBeNull();
  expect(projected).toBe(false);
  expect(await readModerationDecisionForAuthor(deps, pending.decisionId, context)).toBeNull();
});

test('a caller mutation after digest creation cannot change an uphold into a reversal', async () => {
  const { opening, address } = await release();
  const pending = await pendingRestriction(opening);
  const key = crypto.randomUUID();
  const actor = await system.access.authenticate(system.actors.other.bearer, {
    pool: pool(),
    deadline: Date.now() + 10000,
  });
  const intent = { outcome: 'uphold' as const, statement: 'Original decision' };
  const mutable: { outcome: 'uphold' | 'reverse'; statement: string } = { ...intent };
  let changed = false;
  const result = await resolveAppeal(
    {
      pool: pool(),
      access: system.access,
      clock() {
        // runCommand mints this attempt's time after digest construction and before Access preparation.
        changed = true;
        mutable.outcome = 'reverse';
        mutable.statement = 'Substituted decision';
        return new Date();
      },
    },
    actor,
    pending.id,
    mutable,
    { deadline: Date.now() + 10000, requestId: crypto.randomUUID(), idempotencyKey: key },
  );
  expect(changed).toBe(true);
  expect(await call('other', pending.resolve, 200, intent, { key })).toEqual(result.value);
  await call('other', pending.resolve, 422, mutable, { key });
  expect(await call('author', pending.path, 200)).toMatchObject({
    appeal: { outcome: 'upheld', statement: intent.statement },
  });
  await call('anonymous', address, 404);
  const events = await pool().query(
    `SELECT type FROM core.outbox WHERE partition_no=$1 AND
      ((subject=$2 AND type='com.rezics.content.moderation.appeal-resolved.v1') OR
       (subject=$3 AND type='com.rezics.content.manuscript.restored.v1'))`,
    [partitionOf(routeOf(pending.id)!), pending.id, opening.documentId],
  );
  expect(events.rows).toEqual([{ type: 'com.rezics.content.moderation.appeal-resolved.v1' }]);
});

test('explicit erasure rejects stale, foreign and forged requests, stops history and purges only the selected source', async () => {
  const { opening, chapter, address, report } = await release();
  const saved = await call<HostedDocumentTarget>('author', api(chapter), 200, source('Unplaced edit'), {
    method: 'PUT',
    head: chapter.revisionId,
  });
  const path = api(chapter) + ':erase';
  const key = crypto.randomUUID();
  const options = { key, head: saved.revisionId };
  await call('other', path, 403, {}, options);
  await call('author', path, 412, {}, { head: chapter.revisionId });
  const receipt = await call('author', path, 200, {}, options);
  expect(await call('author', path, 200, {}, options)).toEqual(receipt);
  await call('author', api(chapter) + '?revisionId=' + chapter.revisionId, 404);
  await call('other', '/v1/reports', 404, report);
  const unavailable = await call('anonymous', address, 200);
  expect(unavailable.document).toBeNull();
  expect(unavailable.occurrence).not.toHaveProperty('title');

  const event = await latestEvent('com.rezics.content.manuscript.erasure-requested.v1', chapter.documentId);
  const effect = createManuscriptErasureEffect(pool());
  await expect(
    effect.run({
      ...event,
      subject: opening.documentId,
      data: { catalogueId: opening.catalogueId, documentId: opening.documentId },
    }),
  ).rejects.toThrow();
  await effect.run(event);
  await effect.run(event);
  const rows = await pool().query(
    `SELECT availability,title,body,body_sha256,licence,media_ids,subject_ids FROM content.manuscript_revision
     WHERE route=$1 AND catalogue_id=$2 AND document_id=$3`,
    [routeOf(chapter.documentId), opening.catalogueId, chapter.documentId],
  );
  expect(rows.rows).toHaveLength(2);
  for (const row of rows.rows)
    expect(row).toEqual({
      availability: 'erased',
      title: null,
      body: null,
      body_sha256: null,
      licence: null,
      media_ids: [],
      subject_ids: [],
    });
  await call('author', api(opening), 200);
  await seedResourceDenial(
    pool(),
    routeOf(opening.catalogueId)!,
    opening.catalogueId,
    system.actors.author.actor.accountId,
    ['manuscript:erase'],
  );
  await call('author', path, 403, {}, options);
});

test('withdrawal stops old public report receipts and Book erasure covers unplaced drafts without touching a sibling Book', async () => {
  const { opening, chapter, address, report } = await release();
  const unplaced = await call<HostedDocumentTarget>(
    'author',
    `/v1/manuscripts/${opening.catalogueId}/documents`,
    201,
    source('Unplaced draft'),
  );
  const sibling = await draft();
  const key = crypto.randomUUID();
  await call('other', '/v1/reports', 201, report, { key });
  const withdrawn = await call<HostedDocumentTarget>(
    'author',
    `/v1/manuscripts/${opening.catalogueId}/visibility`,
    200,
    { visibility: 'draft' },
    { method: 'PUT', head: opening.revisionId },
  );
  await call('other', '/v1/reports', 404, report, { key });
  await call('anonymous', address, 404);
  await call('moderator', mod(chapter.documentId) + ':takeDown', 200, { reason });
  const restriction = await latestEvent('com.rezics.content.manuscript.restricted.v1', chapter.documentId);
  const decision = await pool().query(
    "SELECT decision_id FROM content.moderation_decision WHERE route=$1 AND target_id=$2 AND target_kind='manuscript'",
    [routeOf(chapter.documentId), chapter.documentId],
  );
  const path = '/v1/moderation-decisions/' + decision.rows[0]!.decision_id;
  await call('author', path, 200);
  const pending = await call<{ id: string }>('author', path + ':appeal', 201, { statement: 'Pending appeal' });
  await call('author', api(withdrawn) + ':erase', 200, {}, { head: withdrawn.revisionId });
  // The Book is terminal before any chapter page runs. The retained case
  // stays author-only, and the queue can record a reversal without restoration.
  expect(await call('author', path, 200)).toMatchObject({ targetContext: { state: 'unavailable' } });
  await call('other', path, 404);
  expect(await call('other', mod(chapter.documentId) + '/appeals', 200)).toMatchObject({
    appeals: [{ id: pending.id, canResolve: true, targetContext: { state: 'unavailable' } }],
  });
  await call('other', '/v1/moderation-appeals/' + pending.id + ':resolve', 200, {
    outcome: 'reverse',
    statement: 'The restriction was incorrect',
  });
  expect(await call('other', mod(chapter.documentId) + '/appeals', 200)).toMatchObject({ appeals: [] });
  await createModerationDecisionEffect(pool()).run(restriction);
  await outcomeNotice(pending.id, decision.rows[0]!.decision_id, 'reversed');
  const terminal = await pool().query(
    `SELECT visibility,availability FROM content.manuscript WHERE route=$1 AND document_id=$2`,
    [routeOf(chapter.documentId), chapter.documentId],
  );
  expect(terminal.rows).toEqual([{ visibility: 'taken_down', availability: 'available' }]);
  const restored = await pool().query(
    `SELECT 1 FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.content.manuscript.restored.v1'`,
    [partitionOf(routeOf(chapter.documentId)!), chapter.documentId],
  );
  expect(restored.rows).toEqual([]);
  await call('author', api(unplaced), 404);
  await call('author', api(chapter), 404);
  const effect = createManuscriptErasureEffect(pool());
  const request = await latestEvent('com.rezics.content.manuscript.erasure-requested.v1', opening.documentId);
  await effect.run(request);
  await effect.run(request);
  const remaining = await pool().query(
    `SELECT 1 FROM content.manuscript_revision WHERE route=$1 AND catalogue_id=$2 AND
      (availability<>'erased' OR title IS NOT NULL OR body IS NOT NULL OR licence IS NOT NULL)`,
    [routeOf(opening.catalogueId), opening.catalogueId],
  );
  expect(remaining.rows).toEqual([]);
  const titles = await pool().query(
    `SELECT title_redacted FROM content.hosted_occurrence_state_version
     WHERE route=$1 AND catalogue_id=$2`,
    [routeOf(opening.catalogueId), opening.catalogueId],
  );
  expect(titles.rows.some((row) => row.title_redacted)).toBe(true);
  expect(titles.rows.some((row) => !row.title_redacted)).toBe(true);
  await call('author', api(sibling.chapter), 200);
});

test('account disposition requires the committed obligation and resumes an unplaced document across a lost page reply', async () => {
  const runtime = accountDeletionRuntime(system);
  const author = await runtime.person();
  const { accountId } = author;
  const route = routeOf(accountId)!;
  const { opening, chapter } = await draft(author);
  let saved = chapter;
  for (let i = 1; i <= 25; i++)
    saved = await call<HostedDocumentTarget>(author, api(saved), 200, source('Private revision ' + i), {
      method: 'PUT',
      head: saved.revisionId,
    });
  const unrelated = await call<HostedDocumentTarget>('other', '/v1/manuscripts', 201, source('Another account'));
  expect(system.actors.other.actor.accountId).not.toBe(accountId);
  await expect(eraseManuscriptPage(pool(), accountId, 1, null)).rejects.toThrow('current fenced participant');
  const pending = await pendingRestriction(opening, author);
  await call('other', pending.resolve, 200, { outcome: 'uphold', statement: 'Confirmed' });
  const decisionEvent = await latestEvent('com.rezics.content.manuscript.restricted.v1', opening.documentId);
  const outcomeEvent = await latestEvent('com.rezics.content.moderation.appeal-resolved.v1', pending.id);
  const obligation = await deletePersona({ version: 1, pool: pool(), auth: runtime.auth }, author);
  // Start at the participant's manuscript boundary using the real Access
  // obligation. Supply the exact progress and fence that the preceding phases own.
  await pool().query(
    `INSERT INTO content.erasure_fence(route,account_id,closed_at) VALUES ($1,$2,now())
     ON CONFLICT (route,account_id) DO UPDATE SET closed_at=now()`,
    [route, accountId],
  );
  await pool().query(
    `INSERT INTO content.account_erasure_progress(route,account_id,phase,step,erased_at)
     VALUES ($1,$2,'manuscripts',1,$3)`,
    [route, accountId, obligation.at],
  );
  let cursor: string | null = null;
  let resumed = false;
  let finished = false;
  for (let step = 1; step <= 100; step++) {
    const page = await eraseManuscriptPage(pool(), accountId, step, cursor);
    if (page.next === chapter.documentId) {
      expect(await eraseManuscriptPage(pool(), accountId, step, cursor)).toEqual(page);
      resumed = true;
    }
    if (!page.found) {
      finished = true;
      break;
    }
    cursor = page.next;
    await pool().query(
      `UPDATE content.account_erasure_progress SET step=step+1,cursor=$3::jsonb WHERE route=$1 AND account_id=$2`,
      [route, accountId, cursor === null ? null : JSON.stringify(cursor)],
    );
  }
  expect(finished && resumed).toBe(true);
  const remaining = await pool().query(
    `SELECT 1 FROM content.manuscript d JOIN content.manuscript_revision r USING (route,catalogue_id,document_id)
     WHERE d.route=$1 AND d.catalogue_id=$2 AND
      (NOT d.author_erased OR d.availability<>'erased' OR r.availability<>'erased' OR r.title IS NOT NULL OR r.body IS NOT NULL)`,
    [route, opening.catalogueId],
  );
  expect(remaining.rows).toEqual([]);
  const effect = createModerationDecisionEffect(pool());
  for (const event of [decisionEvent, outcomeEvent, outcomeEvent]) await effect.run(event);
  expect(
    (
      await pool().query('SELECT 1 FROM content.notice WHERE route=$1 AND recipient_id=$2 AND decision_id=$3', [
        route,
        accountId,
        pending.decisionId,
      ])
    ).rows,
  ).toEqual([]);
  await call('other', pending.path, 404);
  await call('other', api(unrelated), 200);
});
