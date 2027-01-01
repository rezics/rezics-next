import { afterEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { fixtureAccess } from '../../scripts/device-access-fixture';
import { gameInsights } from './game-insights';

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function profile() {
  mkdirSync('.temp', { recursive: true });
  const dataDir = mkdtempSync('.temp/game-diagnostics-');
  directories.push(dataDir);
  return { dataDir, issuer: undefined, catalogUrl: 'https://catalog.example.invalid/v1' };
}

const accountId = '10000000-0000-4000-8000-000000000000';
const other = '20000000-0000-4000-8000-000000000000';
const core = {
  readLocalGameSettings: async () => {
    throw new Error('Unexpected settings read');
  },
};
const ref = { packageId: 'coast.game', releaseId: 'first', ticket: 'private' };

test('extension reporting cannot enable game diagnostics or send a saved account choice', async () => {
  const options = profile();
  let online = true;
  let scope = 'launcher:report';
  let authorizations = 0;
  let viewer = { accountId, signal: new AbortController().signal };
  const device = {
    currentAccount: (required = false) => (online || !required ? viewer : undefined),
    hasScope: (requested: string) => requested === scope,
    async authorize(): Promise<never> {
      authorizations++;
      throw new Error('Editing a local preference must not authorize a request.');
    },
  };
  const { handlers } = gameInsights(core, device, options);
  await expect(handlers.readGameDiagnostics(accountId)).resolves.toEqual({ enabled: false, permitted: false, online });
  await expect(handlers.setGameDiagnostics(accountId, true)).rejects.toThrow('unavailable');
  scope = 'launcher:observe';
  await expect(handlers.setGameDiagnostics(accountId, 'yes')).rejects.toThrow('whether');
  expect((await handlers.setGameDiagnostics(accountId, true)).enabled).toBeTrue();
  const saved = gameInsights(core, device, options);
  expect((await saved.handlers.readGameDiagnostics(accountId)).enabled).toBeTrue();
  expect((await gameInsights(core, device, profile()).handlers.readGameDiagnostics(accountId)).enabled).toBeFalse();
  viewer = { accountId: other, signal: new AbortController().signal };
  await expect(saved.handlers.setGameDiagnostics(accountId, false)).rejects.toThrow('current');
  expect((await saved.handlers.readGameDiagnostics(other)).enabled).toBeFalse();
  viewer = { accountId, signal: new AbortController().signal };
  scope = 'launcher:report';
  expect(await saved.handlers.readGameDiagnostics(accountId)).toEqual({ enabled: true, permitted: false, online });
  await saved.impression(ref, async () => true);
  expect(authorizations).toBe(0);
  online = false;
  expect((await saved.handlers.setGameDiagnostics(accountId, false)).enabled).toBeFalse();
  expect((await gameInsights(core, device, options).handlers.readGameDiagnostics(accountId)).enabled).toBeFalse();
});

test('revoking consent or changing accounts cancels pending reports and cannot opt in queued work', async () => {
  if (!['linux', 'win32'].includes(process.platform) || !['x64', 'arm64'].includes(process.arch)) return;
  const options = profile();
  const boundary = new AbortController();
  let current = { accountId, signal: boundary.signal };
  const authorized: (readonly string[])[] = [];
  const device = {
    currentAccount: () => current,
    hasScope: (scope: string) => scope === 'launcher:observe',
    async authorize(scopes: readonly string[]) {
      authorized.push(scopes);
      return { ...current, ...fixtureAccess(options.catalogUrl, 'fixture-access') };
    },
  };
  const started = Promise.withResolvers<AbortSignal>();
  const metrics = gameInsights(core, device, {
    ...options,
    fetcher: (async (input, init) => {
      const { signal } = new Request(input, init);
      started.resolve(signal);
      return new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    }) as typeof fetch,
  });
  const queued = metrics.transfer(ref);
  await metrics.handlers.setGameDiagnostics(accountId, true);
  const revoked = metrics.transfer(ref);
  await metrics.handlers.setGameDiagnostics(accountId, false);
  await metrics.handlers.setGameDiagnostics(accountId, true);
  for (const run of [queued, revoked])
    await run({}, async ({ report }) => {
      report?.({ phase: 'downloading', title: '', bytes: 1, totalBytes: 1, position: 1, total: 1 });
    });
  expect(authorized).toHaveLength(0);
  await metrics.impression(ref, async () => true);
  const signal = await started.promise;
  expect(signal.aborted).toBeFalse();
  await metrics.handlers.setGameDiagnostics(accountId, false);
  expect(signal.aborted).toBeTrue();
  await metrics.handlers.setGameDiagnostics(accountId, true);
  const review = Promise.withResolvers<void>();
  const pending = metrics.impression(ref, () => review.promise);
  boundary.abort();
  current = { accountId: other, signal: new AbortController().signal };
  review.resolve();
  await pending;
  await metrics.impression(ref, async () => true);
  expect(authorized).toEqual([['launcher:observe']]);
});

test('build diagnostics require the chosen account and report failed verification independently of resumed success', async () => {
  if (!['linux', 'win32'].includes(process.platform) || !['x64', 'arm64'].includes(process.arch)) return;
  const settings = profile();
  const boundary = new AbortController();
  const viewer = { accountId, signal: boundary.signal };
  const sent: unknown[] = [];
  const received = Array.from({ length: 4 }, () => Promise.withResolvers<void>());
  const options = {
    ...settings,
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
    hasScope: (scope: string) => scope === 'launcher:observe',
    async authorize() {
      authorized++;
      return { ...viewer, ...fixtureAccess(settings.catalogUrl, 'fixture-access') };
    },
  };
  const metrics = gameInsights(core, device, options);
  await metrics.impression(ref, async () => true);
  expect(authorized).toBe(0);
  await metrics.handlers.setGameDiagnostics(accountId, true);
  const progress = { bytes: 15, totalBytes: 15, position: 1, total: 1, title: 'Private local title' };
  await expect(
    metrics.transfer(ref)({}, async ({ report }) => {
      report?.({ ...progress, phase: 'downloading', bytes: 0 });
      report?.({ ...progress, phase: 'verifying' });
      throw new Error('Verification failed');
    }),
  ).rejects.toThrow('Verification failed');
  await received[0]!.promise;
  await metrics.transfer(ref)({}, async ({ report }) => {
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
    metrics.transfer(zip)({}, async ({ report }) => {
      report?.({ ...index, phase: 'downloading', bytes: 0 });
      report?.({ ...index, phase: 'verifying' });
      report?.({ ...payload, phase: 'downloading', bytes: 0 });
      throw new Error('Archive offline');
    }),
  ).rejects.toThrow('Archive offline');
  await received[2]!.promise;
  expect(sent[2]).toEqual({ ...target, releaseId: 'zip', stages: ['download', 'download-error'] });
  await expect(
    metrics.transfer({ ...zip, releaseId: 'update' })({}, async ({ report }) => {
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
