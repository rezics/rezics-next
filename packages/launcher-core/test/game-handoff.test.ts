import { afterEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createLauncher } from '../src/index.ts';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function fixture(observer?: string) {
  const root = await mkdtemp(join(tmpdir(), 'rezics-game-handoff-'));
  roots.push(root);
  const dataDir = join(root, 'profile');
  const executable = join(root, 'game');
  const gameObserver = join(root, 'observer');
  const save = join(root, 'saves', 'slot');
  await mkdir(join(root, 'saves'));
  await writeFile(save, 'old');
  await writeFile(executable, '#!/bin/sh\necho launched >> starts\nexit 7\n', { mode: 0o700 });
  if (observer) {
    await writeFile(gameObserver, '#!/bin/sh\ncat > /dev/null\n' + observer, { mode: 0o700 });
  }
  const open = () => createLauncher({
    dataDir,
    catalogUrl: 'https://catalog.example.invalid',
    webUrl: 'https://rezics.example.invalid',
    launcherVersion: '0.1.0',
    ...(observer && { gameObserver }),
    async openExternal() {},
  });
  const core = open();
  const { id } = await core.importInstance({
    kind: 'local',
    executable,
    name: 'Fixture',
    subjectId: 'a1234567-982e-478a-aaaa-deadbeefcafe',
  });
  await core.setFootprintRecording(true);
  const footprints = async () => {
    const file = join(root, 'footprints.jsonl');
    await core.exportFootprints(file);
    return (await readFile(file, 'utf8')).trim().split('\n').slice(1).map((line) => JSON.parse(line));
  };
  const waitFor = async (state: string) => {
    const deadline = performance.now() + 3000;
    while ((await core.currentSession())?.lifetime !== state) {
      if (performance.now() > deadline) throw new Error('Session did not reach ' + state);
      await delay(10);
    }
  };
  return { root, core, id, save, dataDir, open, footprints, waitFor };
}

const fixtureTest = test.skipIf(process.platform === 'win32');

fixtureTest('a verified job drains once, holding save locks, session identity and shutdown through the last child', async () => {
  const { core, root, id, save, footprints } = await fixture(
    'echo started\nwhile [ ! -f "$0.release" ]; do sleep 0.02; done\necho drained 0\n',
  );
  const session = await core.launch(id, 'handoff');
  let idle = false;
  const quit = core.waitForGameWork().then(() => { idle = true; });
  try {
    expect(session.lifetime).toBe('job');
    expect(session.pid).toBeGreaterThan(0);
    await expect(core.stopGame(session.sessionId)).rejects.toThrow('Close the game normally');
    await expect(core.confirmGameClosed(session.sessionId)).rejects.toThrow('Wait for');
    await expect(core.createSnapshot(id)).rejects.toThrow('Close the game');
    expect(await core.listSnapshots(id)).toEqual([]);
    expect(await footprints()).toEqual([]);
    expect(await core.readLaunchReport(id)).toMatchObject({ state: 'running' });
    expect(idle).toBe(false);
    await writeFile(save, 'new progress');
  } finally {
    await writeFile(join(root, 'observer.release'), '');
  }
  await quit;
  expect(await core.currentSession()).toBeNull();
  expect(await core.listSnapshots(id)).toMatchObject([{ bytes: 12 }]);
  expect(await footprints()).toMatchObject([{ originId: session.sessionId }]);
  expect(await core.readLaunchReport(id)).toMatchObject({ state: 'exited', exitCode: 0 });
});

fixtureTest('quick and terminal launches inherit the saved policy until the player clears it', async () => {
  const { core, open, id, waitFor } = await fixture();
  const first = await core.launch(id, 'confirm');
  await waitFor('confirm');
  await core.confirmGameClosed(first.sessionId);
  await core.waitForGameWork();
  const reopened = open();
  expect((await reopened.listInstances())[0]?.tracking).toBe('confirm');
  const shortcut = await reopened.launch(id);
  expect(shortcut.lifetime).toBe('manual');
  const deadline = performance.now() + 3000;
  while ((await reopened.currentSession())?.lifetime !== 'confirm') {
    if (performance.now() > deadline) throw new Error('Expected a waiting session.');
    await delay(10);
  }
  await reopened.confirmGameClosed(shortcut.sessionId);
  await reopened.waitForGameWork();
  await reopened.launch(id, 'direct');
  await reopened.waitForGameWork();
  expect((await reopened.listInstances())[0]?.tracking).toBeUndefined();
});

fixtureTest('job assignment refusal starts the game once, holds a fast starter exit and requires exact confirmation', async () => {
  const { core, root, id, waitFor, footprints } = await fixture('echo unavailable\n');
  const session = await core.launch(id, 'handoff');
  await waitFor('confirm');
  expect(await readFile(join(root, 'starts'), 'utf8')).toBe('launched\n');
  expect(await core.currentSession()).toMatchObject({ sessionId: session.sessionId, pid: 0 });
  await expect(core.launch(id)).rejects.toThrow('Close the current game');
  await expect(core.confirmGameClosed('old-session')).rejects.toThrow('no longer running');
  await expect(core.stopGame(session.sessionId)).rejects.toThrow('Close the game normally');
  expect(await core.listSnapshots(id)).toEqual([]);
  const results = await Promise.allSettled([core.confirmGameClosed(session.sessionId), core.confirmGameClosed(session.sessionId)]);
  expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
  await core.waitForGameWork();
  expect(await core.listSnapshots(id)).toHaveLength(1);
  expect(await core.readLaunchReport(id)).toMatchObject({ state: 'failed', exitCode: 7 });
  expect(await footprints()).toEqual([]);
});

fixtureTest('observer failure never replays the executable or accepts a forged terminal transcript', async () => {
  const { core, id, root, waitFor, footprints } = await fixture('echo started\necho drained 0\necho extra\n');
  const session = await core.launch(id, 'handoff');
  await waitFor('lost');
  await expect(readFile(join(root, 'starts'))).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await core.listSnapshots(id)).toEqual([]);
  await core.confirmGameClosed(session.sessionId);
  await core.waitForGameWork();
  expect(await footprints()).toEqual([]);
  expect((await core.readLaunchReport(id))?.output).toContain('interrupted');
});

fixtureTest('restart cannot adopt an old PID or replay completion and can release the guard without touching saves', async () => {
  const { dataDir, id, open, footprints } = await fixture();
  await writeFile(join(dataDir, 'pending-game.json'), JSON.stringify({
    instanceId: id, title: 'Fixture', pid: process.pid, sessionId: 'stale',
  }));
  const core = open();
  const session = await core.currentSession();
  expect(session).toMatchObject({ pid: 0, lifetime: 'interrupted', instanceId: id });
  await expect(core.stopGame(session!.sessionId)).rejects.toThrow('Close the game normally');
  await expect(core.createSnapshot(id)).rejects.toThrow('Close the game');
  await expect(core.confirmGameClosed('stale')).rejects.toThrow('no longer running');
  await core.confirmGameClosed(session!.sessionId);
  expect(await open().currentSession()).toBeNull();
  expect(await core.listSnapshots(id)).toEqual([]);
  expect(await footprints()).toEqual([]);
});

fixtureTest('a rejected executable leaves no pending game or completion side effects', async () => {
  const { core, open, id, footprints } = await fixture('echo rejected\n');
  await expect(core.launch(id, 'handoff')).rejects.toThrow('could not be started');
  await core.waitForGameWork();
  expect(await core.currentSession()).toBeNull();
  expect(await open().currentSession()).toBeNull();
  expect(await core.readLaunchReport(id)).toMatchObject({ state: 'failed', issue: { kind: 'executable' } });
  expect(await core.listSnapshots(id)).toEqual([]);
  expect(await footprints()).toEqual([]);
});

fixtureTest('cleanup failure holds completed work and a retry uses the measured interval once', async () => {
  const { core, dataDir, root, id, waitFor, footprints } = await fixture(
    'echo started\nwhile [ ! -f "$0.release" ]; do sleep 0.02; done\necho drained 3\n',
  );
  const session = await core.launch(id, 'handoff');
  const marker = join(dataDir, 'pending-game.json');
  try {
    await rm(marker);
    await mkdir(marker);
  } finally {
    await writeFile(join(root, 'observer.release'), '');
  }
  await waitFor('cleanup');
  await expect(core.confirmGameClosed(session.sessionId)).rejects.toThrow('Check profile access');
  expect(await core.listSnapshots(id)).toEqual([]);
  expect(await footprints()).toEqual([]);
  await rm(marker, { recursive: true });
  await core.confirmGameClosed(session.sessionId);
  await core.waitForGameWork();
  expect(await core.listSnapshots(id)).toHaveLength(1);
  expect(await footprints()).toMatchObject([{ originId: session.sessionId }]);
  expect(await core.readLaunchReport(id)).toMatchObject({ state: 'failed', exitCode: 3 });
});
