import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import { copyFile, link, mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { GameHandoff } from '../src/game-handoff.ts';
import { createLauncher } from '../src/index.ts';
import { Instances, type LocalInstance } from '../src/instances.ts';
import * as scan from '../src/library-import-scan.ts';
import * as linux from '../src/protected-game/linux.ts';

const roots: string[] = [];
const fixtureTest = test.skipIf(process.platform !== 'linux');
afterEach(async () => {
  mock.restore();
  await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function fixture() {
  // The review rejects all hidden path components, including a checkout's .temp folder.
  const root = await realpath(await mkdtemp(join(tmpdir(), 'protected-play-')));
  roots.push(root);
  const dataDir = join(root, 'profile');
  const directory = join(root, 'Orbit');
  const executable = join(directory, 'play');
  const saves = join(directory, 'saves');
  await mkdir(directory);
  await copyFile('/bin/true', executable);
  const open = () =>
    createLauncher({
      dataDir,
      catalogUrl: 'https://catalog.example.invalid',
      webUrl: 'https://rezics.example.invalid',
      launcherVersion: '0.1.0',
      async openExternal() {},
    });
  const core = open();
  const { id } = await core.importInstance({ kind: 'local', name: 'Orbit', executable });
  const store = new Instances(dataDir);
  const game = (await store.find(id)) as LocalInstance;
  const prepare = spyOn(linux, 'prepareLinux').mockRejectedValue(new Error('Sandbox unavailable.'));
  const cleanup = mock(async () => {});
  const plan = { command: '/bin/true', args: [], env: {}, cwd: root, cleanup };
  async function waitForConfirmation() {
    const deadline = performance.now() + 3000;
    while ((await core.currentSession())?.lifetime !== 'confirm') {
      if (performance.now() > deadline) throw new Error('No pending confirmation.');
      await delay(10);
    }
  }
  return {
    core,
    id,
    root,
    dataDir,
    directory,
    executable,
    saves,
    prepare,
    plan,
    cleanup,
    open,
    game,
    store,
    waitForConfirmation,
  };
}

fixtureTest(
  'a game review refuses system, profile, installer, argument, custom save and shared installation targets',
  async () => {
    const { id, game, core, store, root, executable, directory, saves, prepare } = await fixture();
    for (const change of [
      { kind: 'visual-novel' as const },
      { workingDirectory: root },
      { workingDirectory: root, executable: join(root, 'play') },
      { workingDirectory: '/', executable: '/play' },
      { executable: join(directory, 'setup') },
      { launchArguments: ['--tool'] },
      { saveDirectory: root },
    ]) {
      await store.write({ ...game, ...change });
      await expect(core.reviewProtectedGame(id)).rejects.toThrow();
    }
    await store.write(game);
    await mkdir(saves);
    const other = join(root, 'Another');
    await mkdir(other);
    await copyFile(executable, join(other, 'play'));
    const shared = await core.importInstance({
      kind: 'local',
      name: 'Other',
      executable: join(other, 'play'),
      saveDirectory: saves,
    });
    await core.setLocalGameArchived(shared.id, true);
    await expect(core.reviewProtectedGame(id)).rejects.toThrow('overlaps');
    expect(prepare).not.toHaveBeenCalled();
  },
);

fixtureTest('cancel during enumeration skips the remaining entries and releases the launch locks', async () => {
  const { id, directory, core, prepare } = await fixture();
  for (const name of ['asset-a', 'asset-b', 'asset-c']) await writeFile(join(directory, name), '');
  const controller = new AbortController();
  const safe = scan.safeLibrarySegment;
  const inspected: string[] = [];
  const check = spyOn(scan, 'safeLibrarySegment').mockImplementation((name, ancestor) => {
    if (name.startsWith('asset-')) {
      inspected.push(name);
      controller.abort(new Error('Review canceled'));
    }
    return safe(name, ancestor);
  });
  await expect(core.reviewProtectedGame(id, controller.signal)).rejects.toThrow('Review canceled');
  expect(inspected).toHaveLength(1);
  check.mockRestore();
  expect((await core.reviewProtectedGame(id)).id).toBe(id);
  expect(prepare).not.toHaveBeenCalled();
});

fixtureTest('a hidden secret, key, link, hard link or socket anywhere in the tree blocks review', async () => {
  const { id, directory, saves, core, root } = await fixture();
  await mkdir(saves);
  const privateFile = join(root, 'private');
  await writeFile(privateFile, 'not game data');
  const nested = join(saves, 'slot');
  for (const name of ['.env', 'credential.json', 'session.pem', 'id_rsa', 'instance.json', 'hidden\u202e.txt']) {
    const file = join(directory, name);
    await writeFile(file, '');
    await expect(core.reviewProtectedGame(id)).rejects.toThrow('hidden files');
    await rm(file);
  }
  await link(privateFile, nested);
  await expect(core.reviewProtectedGame(id)).rejects.toThrow('links');
  await rm(nested);
  await symlink(privateFile, nested);
  await expect(core.reviewProtectedGame(id)).rejects.toThrow('links');
  await rm(nested);
  const socket = createServer();
  try {
    await new Promise<void>((resolve, reject) => socket.once('error', reject).listen(nested, resolve));
    await expect(core.reviewProtectedGame(id)).rejects.toThrow('links');
  } finally {
    socket.close();
  }
});

fixtureTest(
  'approval cannot follow changed settings, a replaced executable or a link introduced during preparation',
  async () => {
    const { core, id, executable, directory, prepare, plan, saves, cleanup } = await fixture();
    const original = await core.reviewProtectedGame(id);
    await expect(realpath(saves)).rejects.toMatchObject({ code: 'ENOENT' });
    await core.updateLocalGameSettings(id, { name: 'Renamed' }, (await core.readLocalGameSettings(id)).revision);
    await expect(core.launchProtectedGame(id, original.revision, true)).rejects.toThrow('changed');
    const current = await core.reviewProtectedGame(id);
    await rename(executable, executable + '.old');
    await copyFile(executable + '.old', executable);
    await rm(executable + '.old');
    await expect(core.launchProtectedGame(id, current.revision, false)).rejects.toThrow('changed');
    expect(prepare).not.toHaveBeenCalled();
    const latest = await core.reviewProtectedGame(id);
    prepare.mockImplementationOnce(async () => {
      await symlink(directory, join(saves, 'ambiguous'));
      return plan;
    });
    await expect(core.launchProtectedGame(id, latest.revision, false)).rejects.toThrow('links');
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(await core.currentSession()).toBeNull();
  },
);

fixtureTest('setup and spawn failures never retry ordinary play, leak paths or create a backup', async () => {
  const { core, id, prepare, plan, root, open, cleanup } = await fixture();
  await expect(core.launchProtectedGame(id, (await core.reviewProtectedGame(id)).revision, false)).rejects.toThrow(
    'Sandbox unavailable',
  );
  prepare.mockResolvedValueOnce({ ...plan, command: join(root, 'missing') });
  await expect(core.launchProtectedGame(id, (await core.reviewProtectedGame(id)).revision, true)).rejects.toThrow(
    'Could not start the sandbox',
  );
  await core.waitForGameWork();
  expect(await core.currentSession()).toBeNull();
  expect(await open().currentSession()).toBeNull();
  expect(await core.listSnapshots(id)).toEqual([]);
  expect(prepare).toHaveBeenCalledTimes(2);
  expect(cleanup).toHaveBeenCalledTimes(1);
  const report = await core.readLaunchReport(id);
  expect(report?.state).toBe('failed');
  expect(JSON.stringify(report)).not.toContain(root);
});

fixtureTest(
  'protected play spawns only the approved wrapper with a fresh environment and no Overlay or game output',
  async () => {
    const { core, id, prepare, plan, root, directory, executable, saves, cleanup } = await fixture();
    const { revision } = await core.reviewProtectedGame(id);
    prepare.mockResolvedValueOnce({
      ...plan,
      command: '/bin/sh',
      args: [
        '-c',
        'echo hidden; test -z "$HOME" && echo "$FIXTURE" > result; while [ ! -f done ]; do /bin/sleep 0.02; done',
      ],
      env: { FIXTURE: 'isolated' },
    });
    const session = await core.launchProtectedGame(id, revision, false);
    try {
      expect(prepare).toHaveBeenCalledWith({
        directory,
        executable,
        saves,
        network: false,
        sessionId: session.sessionId,
      });
      expect(session.protection).toEqual({ platform: 'linux', executable: 'play', network: false });
      expect(session.panels).toBeUndefined();
      expect(session.destinations).toEqual([]);
      await expect(core.stopGame(session.sessionId)).rejects.toThrow('Close the game normally');
      await expect(core.confirmGameClosed(session.sessionId)).rejects.toThrow('Wait for');
      await expect(core.launch(id)).rejects.toThrow('Close the current game');
      await expect(core.createSnapshot(id)).rejects.toThrow('Close the game');
      await writeFile(join(saves, 'slot'), 'play');
    } finally {
      await writeFile(join(root, 'done'), '');
    }
    await core.waitForGameWork();
    expect(await readFile(join(root, 'result'), 'utf8')).toBe('isolated\n');
    expect((await core.readLaunchReport(id))?.output).not.toContain('hidden');
    expect(await core.listSnapshots(id)).toMatchObject([{ bytes: 4 }]);
    expect(cleanup).toHaveBeenCalledTimes(1);
  },
);

fixtureTest(
  'a short-lived Windows client holds the save lock until confirmation, including across restart',
  async () => {
    const { core, id, prepare, plan, open, cleanup, waitForConfirmation, saves } = await fixture();
    const start = GameHandoff.prototype.startProtected;
    spyOn(GameHandoff.prototype, 'startProtected').mockImplementation(function (
      this: GameHandoff,
      instance,
      review,
      network,
      command,
    ) {
      return start.call(this, instance, { ...review, platform: 'win32' }, network, command);
    });
    prepare.mockResolvedValueOnce(plan);
    const session = await core.launchProtectedGame(id, (await core.reviewProtectedGame(id)).revision, true);
    await waitForConfirmation();
    expect(core.gameWorkState()).toBe('playing');
    expect(await core.listSnapshots(id)).toEqual([]);
    expect(cleanup).not.toHaveBeenCalled();
    await expect(core.createSnapshot(id)).rejects.toThrow('Close the game');
    await expect(core.launch(id)).rejects.toThrow('Close the current game');
    const interrupted = open();
    expect(await interrupted.currentSession()).toMatchObject({
      lifetime: 'interrupted',
      protection: { platform: 'win32' },
    });
    await expect(interrupted.createSnapshot(id)).rejects.toThrow('Close the game');
    await expect(interrupted.confirmGameClosed(session.sessionId)).rejects.toThrow('no longer running');
    await writeFile(join(saves, 'slot'), 'finished');
    await core.confirmGameClosed(session.sessionId);
    await core.waitForGameWork();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(await core.listSnapshots(id)).toMatchObject([{ bytes: 8 }]);
    expect(await open().currentSession()).toBeNull();
  },
);

fixtureTest('a hard link written during play blocks automatic backup and retry after restart', async () => {
  const { core, id, prepare, plan, root, open, saves } = await fixture();
  const { revision } = await core.reviewProtectedGame(id);
  await writeFile(join(root, 'private'), 'not game data');
  prepare.mockResolvedValueOnce({
    ...plan,
    command: '/bin/sh',
    args: ['-c', '/bin/ln private Orbit/saves/slot'],
  });
  await core.launchProtectedGame(id, revision, false);
  await core.waitForGameWork();
  expect(await core.listSnapshots(id)).toEqual([]);
  expect(await core.automaticBackupStatus(id)).toMatchObject({ state: 'failed' });
  const restarted = open();
  await expect(restarted.retryAutomaticBackup(id)).rejects.toThrow('links');
  await rm(join(saves, 'slot'));
  await writeFile(join(saves, 'slot'), 'clean');
  expect(await restarted.retryAutomaticBackup(id)).toMatchObject({ bytes: 5 });
});

fixtureTest('a failed sandbox exit stays visible until acknowledgement and skips automatic backup', async () => {
  const { core, id, prepare, plan, waitForConfirmation, cleanup } = await fixture();
  prepare.mockResolvedValueOnce({ ...plan, command: '/bin/false' });
  const session = await core.launchProtectedGame(id, (await core.reviewProtectedGame(id)).revision, false);
  await waitForConfirmation();
  expect(await core.currentSession()).toMatchObject({ protection: { platform: 'linux', failed: true } });
  await expect(core.launch(id)).rejects.toThrow('Close the current game');
  await core.confirmGameClosed(session.sessionId);
  expect(await core.readLaunchReport(id)).toMatchObject({ state: 'failed', exitCode: 1 });
  expect(await core.listSnapshots(id)).toEqual([]);
  expect(cleanup).toHaveBeenCalledTimes(1);
});
