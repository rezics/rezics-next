import { expect, mock, test } from 'bun:test';
import type { MinecraftJarPlan } from '@rezics/launcher-contract';
import { minecraftJarDesktop } from './minecraft-jar-review';

const file = 'private/picked/branch.jar';
const checked = (conflicts: string[] = []) => ({
  plan: {
    instanceId: 'oak',
    instanceName: 'Oak',
    gameVersion: '1.21.1',
    loader: 'fabric',
    loaderVersion: '0.16.14',
    title: 'Branch',
    version: '1',
    sourceName: 'branch.jar',
    fileName: 'managed.jar',
    jarIds: ['branch'],
    size: 120,
    sha256: 'a'.repeat(64),
    enabled: true,
    conflicts,
    uncheckedFiles: [],
  } satisfies MinecraftJarPlan,
  revision: 'private-revision',
  sourceIdentity: 'private-source',
});

test('the picker grants one instance-bound confirmation without exposing paths or accepting loose permission', async () => {
  const pick = mock(async () => file);
  const install = mock(async () => {});
  const inspect = mock(async () => checked());
  const api = minecraftJarDesktop({ minecraftJars: { inspect, install } }, pick);
  const review = (await api.previewMinecraftJar('oak', 'choice'))!;
  expect(pick).toHaveBeenCalledWith(expect.objectContaining({ properties: ['openFile'] }));
  expect(inspect).toHaveBeenCalledWith('oak', file, expect.any(AbortSignal));
  expect(JSON.stringify(review)).not.toContain('private');
  await expect(api.confirmMinecraftJar('elsewhere', review.token, true)).rejects.toThrow('review');
  await expect(api.confirmMinecraftJar('oak', 'arbitrary-path', true)).rejects.toThrow('review');
  await expect(api.confirmMinecraftJar('oak', review.token, 'true')).rejects.toThrow('Allow');
  await expect(api.confirmMinecraftJar('oak', review.token, false)).rejects.toThrow('Allow');
  expect(install).not.toHaveBeenCalled();
  expect(await api.confirmMinecraftJar('oak', review.token, true)).toBe(true);
  expect(install).toHaveBeenCalledWith(
    'oak',
    file,
    checked(),
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  await expect(api.confirmMinecraftJar('oak', review.token, true)).rejects.toThrow('review');
  expect(install).toHaveBeenCalledTimes(1);
});

test('the latest picker wins, cancelled and conflicting choices cannot install', async () => {
  const opening = Promise.withResolvers<string | null>();
  let first = true;
  const install = mock(async () => {});
  const inspect = mock(async () => checked(['duplicate ID']));
  const api = minecraftJarDesktop({ minecraftJars: { inspect, install } }, async () => {
    if (!first) return file;
    first = false;
    return opening.promise;
  });
  const late = api.previewMinecraftJar('oak', 'first');
  const review = (await api.previewMinecraftJar('oak', 'second'))!;
  opening.resolve('older.jar');
  expect(await late).toBeNull();
  expect(inspect).toHaveBeenCalledTimes(1);
  expect(await api.cancelMinecraftJar('first')).toBe(false);
  await expect(api.confirmMinecraftJar('oak', review.token, true)).rejects.toThrow('conflicts');
  expect(await api.cancelMinecraftJar('second')).toBe(true);
  await expect(api.confirmMinecraftJar('oak', review.token, true)).rejects.toThrow('review');
  expect(install).not.toHaveBeenCalled();
});

test('cancel stops inspection or staging, prevents concurrent imports and respects the publication boundary', async () => {
  let phase: 'inspect' | 'staging' | 'publishing' = 'inspect';
  const publication = Promise.withResolvers<void>();
  const inspecting = Promise.withResolvers<void>();
  const api = minecraftJarDesktop(
    {
      minecraftJars: {
        async inspect(_id, _file, signal) {
          if (phase === 'inspect') {
            inspecting.resolve();
            await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
          }
          return checked();
        },
        async install(_id, _file, _review, { signal, beginCommit }) {
          if (phase === 'staging') {
            await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
            signal.throwIfAborted();
          }
          beginCommit?.();
          await publication.promise;
        },
      },
    },
    async () => file,
  );
  const first = api.previewMinecraftJar('oak', 'read');
  await inspecting.promise;
  expect(await api.cancelMinecraftJar('read')).toBe(true);
  expect(await first).toBeNull();
  phase = 'staging';
  const second = (await api.previewMinecraftJar('oak', 'copy'))!;
  const copying = api.confirmMinecraftJar('oak', second.token, true);
  await expect(api.confirmMinecraftJar('oak', second.token, true)).rejects.toThrow('review');
  await expect(api.previewMinecraftJar('oak', 'bypass')).rejects.toThrow('Wait');
  expect(await api.cancelMinecraftJar('copy')).toBe(true);
  expect(await copying).toBe(false);
  phase = 'publishing';
  const third = (await api.previewMinecraftJar('oak', 'publish'))!;
  const finishing = api.confirmMinecraftJar('oak', third.token, true);
  expect(await api.cancelMinecraftJar('publish')).toBe(false);
  publication.resolve();
  expect(await finishing).toBe(true);
});

test('a dismissed native picker, inspection failure or failed install leaves no reusable token', async () => {
  let source: string | null = null;
  let invalid = false;
  const api = minecraftJarDesktop(
    {
      minecraftJars: {
        async inspect() {
          if (invalid) throw Object.assign(new Error('failed ' + file), { path: file });
          return checked();
        },
        async install() {
          throw new Error('JAR changed');
        },
      },
    },
    async () => source,
  );
  expect(await api.previewMinecraftJar('oak', 'one')).toBeNull();
  source = file;
  invalid = true;
  await expect(api.previewMinecraftJar('oak', 'two')).rejects.toThrow('unavailable');
  invalid = false;
  const valid = (await api.previewMinecraftJar('oak', 'three'))!;
  await expect(api.confirmMinecraftJar('oak', valid.token, true)).rejects.toThrow('changed');
  await expect(api.confirmMinecraftJar('oak', valid.token, true)).rejects.toThrow('review');
});
