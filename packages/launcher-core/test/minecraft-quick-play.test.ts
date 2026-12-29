import { afterEach, expect, test } from 'bun:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Minecraft } from '../src/minecraft.ts';
import { MinecraftAuth } from '../src/minecraft-auth.ts';
import { MinecraftVersions } from '../src/minecraft-versions.ts';
import { createLaunchDiagnostics } from '../src/plugins/launch-diagnostics.ts';
import { fixtureDirectories } from './fixtures/directories.ts';
import { pinFixture } from './fixtures/minecraft-installation.ts';

const directories = fixtureDirectories('minecraft-quick-play-');
afterEach(directories.cleanup);

test('only a supported Microsoft launch receives the selected server once and keeps its diagnosis private', async () => {
  const root = await directories.create();
  const resources = join(root, 'minecraft-resources');
  const game = join(root, 'game');
  await mkdir(join(game, 'crash-reports'), { recursive: true });
  const quickPlay = {
    rules: [{ action: 'allow', features: { is_quick_play_multiplayer: true } }],
    value: ['--quickPlayMultiplayer', '${quickPlayMultiplayer}'],
  };
  const program = `
    const fs = require('node:fs');
    const args = process.argv.slice(process.argv.indexOf('fixture.Game') + 1);
    fs.appendFileSync('requests.txt', JSON.stringify(args) + '\\n');
    if (args.length) {
      console.log('Connecting to ' + args[1]);
      fs.writeFileSync('crash-reports/crash-2026-12-18_10.15.00-client.txt',
        '---- Minecraft Crash Report ----\\nResolved address 192.0.2.1\\nIncompatible mods found!\\n');
    }
  `;
  const profile = (args: unknown[]) => ({
    id: 'fixture',
    mainClass: 'fixture.Game',
    arguments: { game: args, jvm: ['-e', program, '--'] },
    javaVersion: { majorVersion: 21 },
  });
  const installation = await pinFixture(resources, profile([quickPlay]));
  await writeFile(join(resources, 'versions', 'fixture', 'fixture.jar'), 'client fixture');
  const auth = new MinecraftAuth(undefined, join(root, 'account.json'));
  const player = { name: 'Fixture', id: 'fixture' };
  const minecraft = new Minecraft(root, auth, new MinecraftVersions(fetch), async (executable) => ({
    executable,
    major: 21,
    architecture: 'x64',
  }));
  const settings = { loader: 'vanilla', settings: { java: { kind: 'custom', executable: process.execPath } } } as const;
  const address = 'play.example:25566';
  auth.launchCredentials = async () => ({ profile: player, token: '', offline: true });
  await expect(minecraft.start(game, installation, settings, undefined, address)).rejects.toMatchObject({
    issue: { kind: 'account' },
  });
  auth.launchCredentials = async () => ({ profile: player, token: 'fixture-session' });
  for (const args of [[], [quickPlay, '--quickPlayRealms', '1234']]) {
    const incompatible = await pinFixture(resources, profile(args));
    await expect(minecraft.start(game, incompatible, settings, undefined, address)).rejects.toThrow('Quick Play');
  }

  const logs = createLaunchDiagnostics(() => root);
  for (const target of [address, undefined]) {
    const attempt = logs.begin('fixture', true);
    await attempt.prepareMinecraftCrashReports(game);
    let done: Promise<unknown> | undefined;
    await minecraft.start(
      game,
      installation,
      settings,
      (child, token, cleanup) => {
        done = Promise.all([attempt.watch(child, token, target !== undefined), cleanup]);
      },
      target,
    );
    await done;
    const report = await logs.read('fixture');
    if (target) {
      expect(report?.issue?.kind).toBe('mods');
      expect(report?.crashReport).toBeUndefined();
      expect(report?.output).not.toContain(address);
    } else expect(report?.state).toBe('exited');
  }
  const requests = await readFile(join(game, 'requests.txt'), 'utf8');
  expect(
    requests
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  ).toEqual([['--quickPlayMultiplayer', address], []]);
});
