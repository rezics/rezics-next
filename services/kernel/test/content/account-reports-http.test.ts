import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createReportEffect } from '../../src/content/report-effect.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { accountDeletionRuntime, deletePersona, readLiveAccountHandle } from '../support/account-deletion.ts';
import { HIGH_RATE_OVERRIDES, seedGovernanceAuthority, seedResourceDenial } from './support/disclosure-fixtures.ts';
import { provisionNativeDiscussionPlace } from './support/native-board-host.ts';
import {
  createNativeContentSystemWithWriteRateOverrides,
  nativeGrantor,
  nativeOperator,
  type NativeContentSystem,
} from './support/native-system.ts';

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
  method: 'GET' | 'POST' | 'PATCH',
  path: string,
  options: { bearer?: string; body?: unknown; key?: string } = {},
) {
  const response = await system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        ...(options.bearer ? { authorization: `Bearer ${options.bearer}` } : {}),
        ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(options.key ?? crypto.randomUUID()) }),
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
  );
  const body = await response.json();
  return { status: response.status, headers: response.headers, body };
}

async function publicProfile(accountId: string, handle: string) {
  const result = await call('GET', `/v1/accounts?handle=${encodeURIComponent(handle)}`);
  expect(result.status).toBe(200);
  expect(result.body.accounts).toHaveLength(1);
  const profile = result.body.accounts[0];
  expect(profile).toMatchObject({ id: accountId, handle });
  expect(profile.reportProfileVersion).toMatch(/^[a-f0-9]{64}$/);
  return profile as { id: string; handle: string; displayName: string | null; reportProfileVersion: string };
}

async function renameProfile(accountId: string, expectedHandle: string, handle: string) {
  const { auth } = accountDeletionRuntime(system);
  const signedIn = await auth.request('/signin', {
    account_id: accountId,
    password: 'ordinary native registration password',
    client_id: system.auth.ordinaryClient.id,
    scope: ['account:update'],
  });
  const issuer = new URL(auth.host.service.verifier.issuer);
  const cookie = signedIn.headers
    .getSetCookie()
    .map((entry) => entry.split(';')[0])
    .join('; ');
  const post = (path: string, body: unknown) =>
    auth.host.handler(
      new Request(new URL(path, issuer), {
        method: 'POST',
        headers: { origin: issuer.origin, 'content-type': 'application/json', cookie },
        body: JSON.stringify(body),
      }),
    );
  const operation = { kind: 'rename', accountId, expectedHandle, handle };
  const operationKey = crypto.randomUUID();
  const approval = await post('/account-operations/approve', { operationKey, operation });
  expect(approval.status).toBe(200);
  const { reference } = (await approval.json()) as { reference: string };
  expect(reference).toBeString();
  const executed = await post('/account-operations/execute', { operationKey, operation, reference });
  expect(executed.status).toBe(200);
  expect(await executed.json()).toEqual({ accountId });
}

async function publishCase(reportId: string, targetId: string) {
  const partition = partitionOf(routeOf(reportId)!);
  const effect = createReportEffect(system.database.pool);
  const { rows } = await system.database.pool.query<{
    id: string;
    epoch: number;
    position: string;
    type: string;
    time: string;
    data: unknown;
  }>(
    `SELECT id, epoch, position::text, type, data,
            to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time
      FROM core.outbox WHERE partition_no=$1 AND type=$2 AND subject=$3`,
    [partition, effect.types[0], reportId],
  );
  expect(rows).toHaveLength(1);
  const row = rows[0]!;
  expect(row.data).toEqual({ reportId, targetId, targetKind: 'account' });
  const event: CloudEvent = {
    specversion: '1.0',
    id: row.id,
    source: `urn:rezics:log:${partition}.${row.epoch}`,
    sequence: row.position.padStart(19, '0'),
    datacontenttype: 'application/json',
    type: row.type,
    subject: reportId,
    time: row.time,
    data: row.data,
  };
  await effect.run(event);
}

test('current public Account reports keep exact private receipts and use independent Global human review', async () => {
  const pool = system.database.pool;
  const { author: reporter, moderator, other } = system.actors;
  const deletion = accountDeletionRuntime(system);
  const account = await deletion.person();
  const targetId = account.accountId;
  const target = { kind: 'account', id: targetId };
  const handle = (await readLiveAccountHandle(pool, targetId))!;
  expect(handle).toBeString();
  const profilePath = `/v1/accounts/${targetId}`;
  const accountReader = { bearer: account.bearer };
  const reporterReader = { bearer: reporter.bearer };
  const moderatorReader = { bearer: moderator.bearer };
  const otherReader = { bearer: other.bearer };
  const cataloguePath = '/v1/catalogue/reports?targetKind=account';
  await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, reporter.actor.accountId, [
    'report:create',
    'moderation:read_reports',
  ]);
  const boardOwner = nativeOperator(system);
  const board = await provisionNativeDiscussionPlace(system.kernel, pool, boardOwner, {
    label: 'Realm-only moderation scope',
  });
  await seedGovernanceAuthority(pool, routeOf(board.realmId)!, board.realmId, moderator.actor.accountId, [
    'moderation:read_reports',
    'moderation:takedown',
  ]);
  expect(
    (await call('GET', `/v1/publication-places/${board.realmId}/reports?kind=discussion`, moderatorReader)).status,
  ).toBe(200);
  expect(
    (await call('PATCH', profilePath, { ...accountReader, body: { displayName: 'Original public profile' } })).status,
  ).toBe(200);
  const shown = await publicProfile(targetId, handle);
  const thinIdentity = await call('GET', `/v1/accounts?ids=${targetId}`);
  expect(thinIdentity.status).toBe(200);
  expect(thinIdentity.body.accounts[0]).not.toHaveProperty('reportProfileVersion');

  const body = { target, profileVersion: shown.reportProfileVersion, reason: 'spam', evidence: 'My own submission' };
  const submit = (input: typeof body, key?: string) =>
    call('POST', '/v1/reports', { ...reporterReader, body: input, ...(key === undefined ? {} : { key }) });
  expect((await call('POST', '/v1/reports', { body })).status).toBe(401);
  expect(
    (
      await call('PATCH', `/v1/accounts/${other.actor.accountId}`, {
        ...otherReader,
        body: { displayName: shown.displayName },
      })
    ).status,
  ).toBe(200);
  const differentProfile = await publicProfile(other.actor.accountId, 'other');
  expect(differentProfile.displayName).toBe(shown.displayName);
  expect(differentProfile.reportProfileVersion).not.toBe(shown.reportProfileVersion);
  expect((await submit({ ...body, profileVersion: differentProfile.reportProfileVersion })).status).toBe(404);
  expect((await submit({ ...body, target: { ...target, id: differentProfile.id } })).status).toBe(404);
  expect((await submit({ ...body, target: { ...target, id: newId(routeOf(targetId)!) } })).status).toBe(404);
  const createKey = crypto.randomUUID();
  const filed = await submit(body, createKey);
  expect(filed.status).toBe(201);
  const reportId = filed.body.reportId as string;
  const path = `/v1/reports/${reportId}`;
  const receiptPath = `${path}?view=reporter`;
  expect(filed.headers.get('location')).toBe(path);
  const replay = await submit(body, createKey);
  expect(replay.status).toBe(201);
  expect(replay.body).toEqual({ reportId });
  await publishCase(reportId, targetId);

  const own = await call('GET', receiptPath, reporterReader);
  expect(own.status).toBe(200);
  expect(own.headers.get('cache-control')).toBe('private, no-store');
  expect(own.body).not.toHaveProperty('inspection');
  expect(own.body.report).toMatchObject({
    id: reportId,
    target,
    revisionId: null,
    evidence: body.evidence,
    reporterId: reporter.actor.accountId,
    targetAvailability: 'available',
    currentAccountHandle: handle,
    outcome: null,
  });
  expect(own.body.report).not.toHaveProperty('profileVersion');
  expect(own.body.report).not.toHaveProperty('transactionId');
  expect((await call('GET', path, reporterReader)).body).toHaveProperty('inspection');
  expect((await call('GET', receiptPath)).status).toBe(401);
  expect((await call('GET', receiptPath, otherReader)).status).toBe(404);
  expect((await call('GET', path, moderatorReader)).status).toBe(404);
  expect((await call('GET', cataloguePath, moderatorReader)).status).toBe(404);
  expect((await call('POST', `${path}:dismiss`, moderatorReader)).status).toBe(404);

  await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, moderator.actor.accountId, ['moderation:read_reports']);
  const queue = await call('GET', cataloguePath, moderatorReader);
  expect(queue.status).toBe(200);
  expect(queue.body.reports).toMatchObject([{ id: reportId, target, outcome: null }]);
  const generalQueue = await call('GET', '/v1/catalogue/reports', moderatorReader);
  expect(generalQueue.status).toBe(200);
  expect(generalQueue.body.reports).toEqual([]);
  const inspection = await call('GET', path, moderatorReader);
  expect(inspection.status).toBe(200);
  expect(inspection.body.report).not.toHaveProperty('currentAccountHandle');
  expect(inspection.body.inspection).toMatchObject({
    currentTarget: {
      state: 'available',
      value: { id: targetId, handle, displayName: shown.displayName },
      destination: null,
    },
    reportedRevision: { state: 'unavailable', value: null },
    viewer: { canDismiss: false, canTakeDown: false },
  });
  expect((await call('GET', receiptPath, moderatorReader)).status).toBe(404);
  expect((await call('POST', `${path}:dismiss`, moderatorReader)).status).toBe(404);
  expect((await call('POST', `${path}:withdraw`, moderatorReader)).status).toBe(404);

  const historyPath = `/v1/reports/me?reportId=${reportId}`;
  const history = await call('GET', historyPath, reporterReader);
  expect(history.status).toBe(200);
  expect(history.body.entries[0]).toMatchObject({
    id: reportId,
    target,
    targetSummary: { state: 'available', label: shown.displayName, href: `/@${handle}` },
    actions: { target: { method: 'GET', href: `/@${handle}` } },
  });

  await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, moderator.actor.accountId, ['moderation:takedown']);
  expect((await call('GET', path, moderatorReader)).body.inspection.viewer).toEqual({
    canDismiss: true,
    canTakeDown: false,
  });
  const unauthorizedSuspension = await call('POST', `${profilePath}:suspend`, {
    ...moderatorReader,
    body: { reason: 'No suspension grant' },
  });
  expect(unauthorizedSuspension.status).toBe(403);
  const dismissKey = crypto.randomUUID();
  const dismiss = () => call('POST', `${path}:dismiss`, { ...moderatorReader, key: dismissKey });
  const dismissed = await dismiss();
  expect(dismissed.status).toBe(200);
  expect(dismissed.body).toEqual({ reportId, outcome: 'dismissed' });
  expect((await dismiss()).body).toEqual(dismissed.body);
  await seedResourceDenial(pool, 0, GLOBAL_CONTEXT, moderator.actor.accountId, ['moderation:takedown']);
  expect((await dismiss()).status).toBe(404);
  expect((await call('GET', `${cataloguePath}&status=pending`, moderatorReader)).body.reports).toEqual([]);
  expect(await publicProfile(targetId, handle)).toEqual(shown);
  expect((await call('GET', receiptPath, reporterReader)).body.report.outcome).toBe('dismissed');

  expect(
    (await call('PATCH', profilePath, { ...accountReader, body: { biography: 'Changed public biography' } })).status,
  ).toBe(200);
  const current = await publicProfile(targetId, handle);
  expect(current.reportProfileVersion).not.toBe(shown.reportProfileVersion);
  expect((await submit(body)).status).toBe(404);
  expect((await submit(body, createKey)).status).toBe(404);
  const currentBody = { ...body, profileVersion: current.reportProfileVersion };
  const second = await submit(currentBody);
  expect(second.status).toBe(201);
  const secondId = second.body.reportId as string;
  const withdrawn = await call('POST', `/v1/reports/${secondId}:withdraw`, reporterReader);
  expect(withdrawn.status).toBe(200);
  expect(withdrawn.body).toEqual({ reportId: secondId, outcome: 'withdrawn' });
  expect((await call('GET', `/v1/reports/${secondId}?view=reporter`, reporterReader)).body.report.outcome).toBe(
    'withdrawn',
  );

  const renamedHandle = `${handle}_renamed`;
  await renameProfile(targetId, handle, renamedHandle);
  const renamed = await publicProfile(targetId, renamedHandle);
  expect(renamed.reportProfileVersion).not.toBe(current.reportProfileVersion);
  const former = await call('GET', `/v1/accounts?handle=${encodeURIComponent(handle)}`);
  expect(former.status).toBe(200);
  expect(former.body.accounts).toMatchObject([{ id: targetId, movedTo: renamedHandle }]);
  expect(former.body.accounts[0]).not.toHaveProperty('reportProfileVersion');
  expect((await submit(currentBody)).status).toBe(404);
  const renamedReceipt = await call('GET', receiptPath, reporterReader);
  expect(renamedReceipt.status).toBe(200);
  expect(renamedReceipt.body.report).toMatchObject({
    id: reportId,
    target,
    currentAccountHandle: renamedHandle,
    outcome: 'dismissed',
  });
  const renamedHistory = await call('GET', historyPath, reporterReader);
  expect(renamedHistory.status).toBe(200);
  expect(renamedHistory.body.entries.find((entry: { id: string }) => entry.id === reportId)).toMatchObject({
    target,
    targetSummary: { state: 'available', href: `/@${renamedHandle}` },
    actions: { target: { method: 'GET', href: `/@${renamedHandle}` } },
  });

  await deletePersona({ pool, auth: deletion.auth }, account);
  expect((await call('GET', `/v1/accounts?handle=${encodeURIComponent(renamedHandle)}`)).body.accounts).toEqual([]);
  expect((await submit({ ...body, profileVersion: renamed.reportProfileVersion })).status).toBe(404);
  const removed = await call('GET', receiptPath, reporterReader);
  expect(removed.body.report).not.toHaveProperty('currentAccountHandle');
  expect(removed.body.report).toMatchObject({
    id: reportId,
    target,
    targetAvailability: 'unavailable',
    evidence: body.evidence,
    outcome: 'dismissed',
  });
  const retainedHistory = await call('GET', historyPath, reporterReader);
  expect(retainedHistory.status).toBe(200);
  expect(retainedHistory.body.entries.find((entry: { id: string }) => entry.id === reportId)).toMatchObject({
    targetSummary: { state: 'unavailable' },
    actions: { target: null },
  });
  expect((await call('GET', path, moderatorReader)).body.inspection.currentTarget).toEqual({
    state: 'unavailable',
    value: null,
    destination: null,
  });

  const independentReason = 'Independent native Account action';
  const suspended = await call('POST', `/v1/accounts/${differentProfile.id}:suspend`, {
    bearer: nativeGrantor(system).bearer,
    body: { reason: independentReason },
  });
  expect(suspended.status).toBe(200);
  expect(suspended.body).toMatchObject({
    suspension: { accountId: differentProfile.id, state: 'suspended' },
  });
  const stillPublic = await publicProfile(differentProfile.id, 'other');
  expect(stillPublic).toMatchObject({ id: differentProfile.id, state: 'active' });
  expect(JSON.stringify(stillPublic)).not.toContain(independentReason);
  expect((await call('GET', receiptPath, reporterReader)).body.report).toMatchObject({
    id: reportId,
    target,
    outcome: 'dismissed',
  });
}, 120_000);
