import { expect, test } from 'bun:test';
import { fixtureAccess } from '../../scripts/device-access-fixture';
import { gameInsights } from './game-insights';

test('build diagnostics require the chosen account and report failed verification independently of resumed success', async () => {
  if (!['linux', 'win32'].includes(process.platform) || !['x64', 'arm64'].includes(process.arch)) return;
  const accountId = '10000000-0000-4000-8000-000000000000';
  const catalogUrl = 'https://catalog.example.invalid/v1';
  const boundary = new AbortController();
  const viewer = { accountId, signal: boundary.signal };
  const sent: unknown[] = [];
  const received = Array.from({ length: 4 }, () => Promise.withResolvers<void>());
  const options = {
    catalogUrl,
    fetcher: (async (input, init) => {
      const request = new Request(input, init);
      sent.push(await request.json());
      received[sent.length - 1]?.resolve();
      return Response.json({ accepted: true });
    }) as typeof fetch,
  };
  let authorized = 0;
  const device = {
    currentAccount: () => viewer,
    async authorize() {
      authorized++;
      return { ...viewer, ...fixtureAccess(catalogUrl, 'fixture-access') };
    },
  };
  const core = {
    readLocalGameSettings: async () => {
      throw new Error('Unexpected settings read');
    },
  };
  const ref = { packageId: 'coast.game', releaseId: 'first', ticket: 'private' };
  for (const consent of ['', 'a different account'])
    await gameInsights(core, device, options, consent).impression(ref, async () => true);
  expect(authorized).toBe(0);

  const metrics = gameInsights(core, device, options, accountId);
  const progress = { bytes: 15, totalBytes: 15, position: 1, total: 1, title: 'Private local title' };
  await expect(
    metrics.transfer(ref, {}, async ({ report }) => {
      report?.({ ...progress, phase: 'downloading', bytes: 0 });
      report?.({ ...progress, phase: 'verifying' });
      throw new Error('Verification failed');
    }),
  ).rejects.toThrow('Verification failed');
  await received[0]!.promise;
  await metrics.transfer(ref, {}, async ({ report }) => {
    report?.({ ...progress, phase: 'downloading' });
    report?.({ ...progress, phase: 'verifying' });
  });
  await received[1]!.promise;
  const target = {
    packageId: ref.packageId,
    releaseId: ref.releaseId,
    consent: true,
    day: expect.any(String),
    platform: process.platform,
    arch: process.arch,
  };
  expect(sent).toEqual([
    { ...target, stages: ['download', 'downloaded', 'verification-error'] },
    { ...target, stages: ['retry', 'download', 'downloaded', 'verified', 'recovered'] },
  ]);
  const zip = { ...ref, releaseId: 'zip' };
  const index = { ...progress, total: 2, sourceOrigin: 'https://index.example.invalid' };
  const payload = { ...index, position: 2, sourceOrigin: 'https://archive.example.invalid' };
  await expect(
    metrics.transfer(zip, {}, async ({ report }) => {
      report?.({ ...index, phase: 'downloading', bytes: 0 });
      report?.({ ...index, phase: 'verifying' });
      report?.({ ...payload, phase: 'downloading', bytes: 0 });
      throw new Error('Archive offline');
    }),
  ).rejects.toThrow('Archive offline');
  await received[2]!.promise;
  expect(sent[2]).toEqual({ ...target, releaseId: 'zip', stages: ['download', 'download-error'] });
  await expect(
    metrics.transfer({ ...zip, releaseId: 'update' }, {}, async ({ report }) => {
      report?.({ ...index, phase: 'downloading', bytes: 0 });
      report?.({ ...index, phase: 'verifying' });
      report?.({ ...payload, phase: 'downloading', bytes: 0 });
      report?.({ ...payload, phase: 'verifying' });
      report?.({ phase: 'staging' });
      throw new Error('Could not stage');
    }),
  ).rejects.toThrow('Could not stage');
  await received[3]!.promise;
  expect(sent[3]).toEqual({
    ...target,
    releaseId: 'update',
    stages: ['download', 'downloaded', 'verified', 'update-error'],
  });
  await metrics.impression(ref, async () => boundary.abort());
  expect(authorized).toBe(4);
});
