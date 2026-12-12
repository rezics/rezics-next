import { expect, test } from 'bun:test';
import { SESSION_HEADER } from '../src/index.ts';
import { recordingClient } from './recording-client.ts';

test('an extension moderator can report, revoke and close a case on distinct paths and keys', async () => {
  const reportId = '019a1b2c-3d4e-7f00-8a00-000000000001';
  const { client, sent: requests } = recordingClient(
    (request, requestNumber) =>
      Response.json(request.url.endsWith(':revoke') ? { revoked: true } : { reportId }, {
        status: requestNumber === 1 ? 201 : 200,
        headers: { [SESSION_HEADER]: 'session' },
      }),
    { headers: { authorization: 'Bearer fixture' } },
  );
  const options = (key: string) => ({ headers: { 'idempotency-key': JSON.stringify(key) } });
  const release = client.launcher.packages({ packageId: 'studio.guide' }).releases({ releaseId: 'v1.0.0' });
  const report = await release.reports.post({ reason: 'Private description' }, options('report'));
  expect(report.data?.reportId).toBe(reportId);
  await release.$revoke.post({ reason: 'Public warning' }, options('revoke'));
  await client.launcher.reports({ reportId }).$resolve.post({ decision: 'revoked' }, options('close'));
  const base = '/v1/launcher/packages/studio.guide/releases/v1.0.0';
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    base + '/reports',
    base + ':revoke',
    '/v1/launcher/reports/' + reportId + ':resolve',
  ]);
  expect(requests.map((request) => request.headers.get('idempotency-key'))).toEqual([
    '"report"',
    '"revoke"',
    '"close"',
  ]);
  expect(await requests[1]!.json()).toEqual({ reason: 'Public warning' });
  expect(requests[2]!.headers.get(SESSION_HEADER)).toBe('session');
});
