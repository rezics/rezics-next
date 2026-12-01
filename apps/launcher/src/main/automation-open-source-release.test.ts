import type { Instance, Session } from '@rezics/launcher-contract';
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createLauncherHost } from './host';

test.skipIf(process.platform !== 'linux' || !['x64', 'arm64'].includes(process.arch))(
  'installs a verified native release and repairs its original instance and save online and offline through the Host CLI',
  async () => {
    const scratch = resolve(import.meta.dir, '../../.temp');
    await mkdir(scratch, { recursive: true });
    const root = await mkdtemp(join(scratch, 'automation-open-source-release-'));
    const dataDir = join(root, 'profile');
    const script = resolve(import.meta.dir, '../../scripts/host.ts');
    const command = join(root, 'rezics-launcher-host');
    const catalogUrl = 'https://catalog.example.test';
    const artifactUrl = 'https://artifacts.example.test';
    const catalogue = '/v1/launcher/packages';
    const pkg = {
      id: 'fixture.open-game',
      kind: 'native-game',
      title: 'Open Game',
      publisher: 'Fixture Publisher',
      summary: 'A fixture that writes and resumes a local save.',
    };
    const source = {
      repository: 'https://github.com/fixture/open-game',
      commit: '1'.repeat(40),
      license: 'MIT',
    };
    const executable = `#!/bin/sh
set -eu
mkdir -p saves
if [ -f saves/slot ]; then
  printf 'resumed\n' >> saves/slot
else
  printf 'created\n' > saves/slot
fi
printf 'fixture ran\n'
while [ ! -f allow-exit ]; do sleep 0.05; done
`;
    const intact = Buffer.from(executable);
    const damaged = Buffer.from(executable.replace('fixture ran', 'damaged ran'));
    const other = Buffer.from('different platform artifact');
    const fingerprint = (bytes: Buffer) => ({
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
    const artifact = {
      platform: 'linux',
      arch: process.arch,
      url: `${artifactUrl}/open-game-linux`,
      ...fingerprint(intact),
    };
    const alternative = {
      platform: 'win32',
      arch: process.arch,
      url: `${artifactUrl}/open-game-windows.exe`,
      ...fingerprint(other),
    };
    const release = {
      packageId: pkg.id,
      id: 'game-1',
      version: '1.0.0',
      compatibility: { kind: 'native-game' },
      requires: [],
      provenance: source,
      artifacts: [alternative, artifact],
    };
    const incompatible = {
      ...release,
      id: 'wrong-architecture',
      version: '1.0.1',
      artifacts: [{ ...artifact, arch: process.arch === 'x64' ? 'arm64' : 'x64' }],
    };
    let body = damaged;
    let providersAvailable = true;
    let catalogueReads = 0;
    const downloads: string[] = [];
    const fixtureFetch = (async (input) => {
      const url = new URL(String(input));
      if (url.origin === artifactUrl) {
        downloads.push(url.href);
        if (!providersAvailable) return new Response(null, { status: 503 });
        if (url.href === artifact.url) return new Response(new Uint8Array(body));
        if (url.href === alternative.url) return new Response(new Uint8Array(other));
      }
      if (url.origin === catalogUrl) {
        catalogueReads++;
        if (!providersAvailable) return new Response(null, { status: 503 });
        if (url.pathname === catalogue && url.searchParams.get('kind') === pkg.kind) {
          return Response.json({ items: [pkg], nextCursor: null });
        }
        if (url.pathname === `${catalogue}/${pkg.id}`) return Response.json(pkg);
        if (url.pathname === `${catalogue}/${pkg.id}/releases`) {
          return Response.json({ items: [incompatible, release], nextCursor: null });
        }
        if (url.pathname === `${catalogue}/${pkg.id}/releases/${release.id}`) return Response.json(release);
        if (url.pathname === `${catalogue}/${pkg.id}/releases/${incompatible.id}`) return Response.json(incompatible);
      }
      throw new Error(`Unexpected fixture request to ${url.href}.`);
    }) as typeof fetch;

    let host: Awaited<ReturnType<typeof createLauncherHost>> | undefined;
    const openHost = () =>
      createLauncherHost({
        dataDir,
        catalogUrl,
        webUrl: 'https://web.example.test',
        launcherVersion: '0.1.0',
        openExternal: async () => {},
        fetch: fixtureFetch,
        automation: {},
      });

    async function invoke(args: string[], input?: object) {
      const child = Bun.spawn([command, '--data-dir', dataDir, ...args], {
        stdin: input ? new Blob([JSON.stringify(input)]) : 'ignore',
        stdout: 'pipe',
        stderr: 'pipe',
        signal: AbortSignal.timeout(8_000),
      });
      const [code, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      return { code, stdout, stderr };
    }

    async function cli<T = unknown>(args: string[], input?: object): Promise<T> {
      const { code, stdout, stderr } = await invoke(args, input);
      expect(code, stderr).toBe(0);
      return JSON.parse(stdout) as T;
    }

    async function rejects(args: string[], reason: RegExp, input?: object) {
      const { code, stdout, stderr } = await invoke(args, input);
      expect(code).toBe(1);
      expect(stderr).toMatch(reason);
      expect(stdout).toBe('');
    }

    try {
      const built = await Bun.build({
        entrypoints: [script],
        compile: { outfile: command, autoloadDotenv: false, autoloadBunfig: false },
        define: { REZICS_PACKAGED_LAUNCHER_HOST: 'true' },
      });
      if (!built.success) throw new AggregateError(built.logs, 'Could not build the Launcher Host CLI fixture.');
      host = await openHost();
      expect(damaged.length).toBe(intact.length);
      expect(damaged).not.toEqual(intact);
      expect(await cli(['search-rezics-packages', '-'], { kind: pkg.kind })).toEqual({
        items: [pkg],
        nextCursor: null,
      });
      expect(await cli(['rezics-package-releases', '-'], { packageId: pkg.id })).toEqual({
        items: [incompatible, release],
        nextCursor: null,
      });
      const reviewCommand = ['review-open-source-release', '-'];
      await rejects(reviewCommand, /no build for/i, { packageId: pkg.id, releaseId: incompatible.id });
      const selected = { packageId: pkg.id, releaseId: release.id };
      const { revision, ...review } = await cli<{ revision: string }>(reviewCommand, selected);
      expect(revision).toMatch(/^[a-f0-9]{64}$/u);
      expect(review).toEqual({ package: pkg, release, artifact });
      expect(downloads).toEqual([]);

      const install = ['install-open-source-release', '-'];
      const approved = { ...selected, revision };
      await rejects(install, /published size and digest/i, approved);
      expect(await cli(['list-installed'])).toEqual([]);
      const instances = join(dataDir, 'instances');
      expect(await readdir(instances)).toEqual(['.open-source-staging']);
      expect(await readdir(join(instances, '.open-source-staging'))).toEqual([]);

      body = intact;
      const instance = await cli<Instance>(install, approved);
      expect(await cli(['list-installed'])).toEqual([instance]);
      const instanceRoot = join(dataDir, 'instances', instance.id);
      const record = join(instanceRoot, 'instance.json');
      const cache = join(instanceRoot, 'verified-game');
      const gameRoot = join(instanceRoot, 'game');
      const binary = join(gameRoot, 'play');
      const save = join(gameRoot, 'saves', 'slot');
      const unowned = join(gameRoot, 'player-settings.txt');
      const gate = join(gameRoot, 'allow-exit');
      const installedRecord = await readFile(record);
      expect(await readFile(binary)).toEqual(intact);
      expect(await readFile(cache)).toEqual(intact);
      await writeFile(unowned, 'player preference\n');

      async function play(): Promise<string> {
        const session = await cli<Session>(['start-game', instance.id]);
        expect(session.instanceId).toBe(instance.id);
        expect(session.pid).toBeGreaterThan(0);
        await writeFile(gate, 'exit\n');
        await host!.core.waitForGameWork();
        await rm(gate);
        expect(await cli(['launch-report', instance.id])).toMatchObject({ state: 'exited', exitCode: 0 });
        expect(await cli(['launch-log', instance.id])).toContain('fixture ran');
        return session.sessionId;
      }

      const first = await play();
      expect(await readFile(save, 'utf8')).toBe('created\n');
      expect(await cli(install, approved)).toEqual(instance);
      expect(await readFile(record)).toEqual(installedRecord);
      expect(await readFile(save, 'utf8')).toBe('created\n');
      expect(downloads).toEqual([artifact.url, artifact.url]);

      await host.close();
      host = undefined;
      await writeFile(binary, damaged);
      await writeFile(cache, damaged);
      host = await openHost();
      await rejects(['start-game', instance.id], /repair|damaged/i);
      expect(await cli(['launch-report', instance.id])).toMatchObject({
        state: 'failed',
        issue: { kind: 'open-source-game', action: 'open-source-repair' },
      });
      expect(await cli(['game-status'])).toMatchObject({ session: null, work: 'idle' });
      expect(await readFile(save, 'utf8')).toBe('created\n');

      const repair = ['repair-open-source-game', instance.id];
      body = damaged;
      await rejects(repair, /published size and digest/i);
      expect(await readFile(binary)).toEqual(damaged);
      expect(await readFile(record)).toEqual(installedRecord);
      expect(await readFile(save, 'utf8')).toBe('created\n');
      expect(await readFile(unowned, 'utf8')).toBe('player preference\n');

      body = intact;
      expect(await cli(repair)).toEqual(instance);
      expect(await cli(['list-installed'])).toEqual([instance]);
      expect(await readFile(binary)).toEqual(intact);
      expect(await readFile(cache)).toEqual(intact);
      expect(await readFile(record)).toEqual(installedRecord);
      expect(await readFile(save, 'utf8')).toBe('created\n');
      expect(await readFile(unowned, 'utf8')).toBe('player preference\n');
      const second = await play();
      expect(second).not.toBe(first);
      expect(await readFile(save, 'utf8')).toBe('created\nresumed\n');
      expect(downloads).toEqual(Array(4).fill(artifact.url));

      await host.close();
      host = undefined;
      await writeFile(binary, damaged);
      const interruptedRepair = join(instanceRoot, '.open-source-repair');
      await mkdir(interruptedRepair);
      await writeFile(join(interruptedRepair, 'play'), damaged);
      providersAvailable = false;
      const readsBeforeOfflineRepair = catalogueReads;
      host = await openHost();
      await rejects(['start-game', instance.id], /repair|damaged/i);
      expect(await cli(repair)).toEqual(instance);
      expect(await cli(['list-installed'])).toEqual([instance]);
      expect(await readFile(binary)).toEqual(intact);
      expect(await readFile(cache)).toEqual(intact);
      await expect(readdir(interruptedRepair)).rejects.toMatchObject({ code: 'ENOENT' });
      expect(await readFile(record)).toEqual(installedRecord);
      expect(await readFile(save, 'utf8')).toBe('created\nresumed\n');
      expect(await readFile(unowned, 'utf8')).toBe('player preference\n');
      expect(await play()).not.toBe(second);
      expect(await readFile(save, 'utf8')).toBe('created\nresumed\nresumed\n');
      expect(catalogueReads).toBe(readsBeforeOfflineRepair);
      expect(downloads).toEqual(Array(4).fill(artifact.url));
    } finally {
      const running = await host?.core.currentSession();
      if (running) await host?.core.stopGame(running.sessionId).catch(() => {});
      await host?.close();
      await rm(root, { recursive: true, force: true });
    }
  },
  45_000,
);
