import type {
  GameStorageReview,
  Instance,
  OpenSourceDownload,
  OpenSourceReleaseReview,
  Page,
  Session,
} from '@rezics/launcher-contract';
import { expect, test } from 'bun:test';
import { hostScript, startCommand } from '../../scripts/host-fixture';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createLibraryHost } from './host';

test.skipIf(process.platform !== 'linux' || !['x64', 'arm64'].includes(process.arch))(
  'resumes a reviewed game after restart, discards a partial repair and preserves saves through the Host CLI',
  async () => {
    const scratch = resolve(import.meta.dir, '../../.temp');
    await mkdir(scratch, { recursive: true });
    const root = await mkdtemp(join(scratch, 'automation-open-source-release-'));
    const dataDir = join(root, 'profile');
    const command = join(root, 'rezics-library-host');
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
    const large = {
      ...release,
      id: 'large-game',
      artifacts: [{ ...artifact, size: 2 ** 32 + 1 }],
    };
    const prefix = intact.subarray(0, 17);
    let body = damaged;
    let providersAvailable = true;
    let catalogueReads = 0;
    const downloads: string[] = [];
    const ranges: string[] = [];
    const fixtureFetch = (async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin === artifactUrl) {
        downloads.push(url.href);
        if (!providersAvailable) return new Response(null, { status: 503 });
        const range = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get('range');
        if (range) {
          ranges.push(range);
          const rest = body.subarray(prefix.length);
          return new Response(new Uint8Array(rest), {
            status: 206,
            headers: {
              'content-range': `bytes ${prefix.length}-${artifact.size - 1}/${artifact.size}`,
              'content-length': String(rest.length),
            },
          });
        }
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
        if (url.pathname === `${catalogue}/${pkg.id}/releases/${large.id}`) return Response.json(large);
        if (url.pathname === `${catalogue}/${pkg.id}/releases/${incompatible.id}`) return Response.json(incompatible);
      }
      throw new Error(`Unexpected fixture request to ${url.href}.`);
    }) as typeof fetch;

    let host: Awaited<ReturnType<typeof createLibraryHost>> | undefined;
    const openHost = () =>
      createLibraryHost({
        dataDir,
        catalogUrl,
        webUrl: 'https://web.example.test',
        launcherVersion: '0.1.0',
        openExternal: async () => {},
        fetch: fixtureFetch,
        automation: {},
      });

    function invoke(args: string[], input?: object) {
      return startCommand([command, '--data-dir', dataDir, ...args], {
        stdin: input ? new Blob([JSON.stringify(input)]) : 'ignore',
        timeout: 8_000,
      }).done;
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
        entrypoints: [hostScript],
        compile: { outfile: command, autoloadDotenv: false, autoloadBunfig: false },
        define: { REZICS_PACKAGED_LIBRARY_HOST: 'true' },
      });
      if (!built.success) throw new AggregateError(built.logs, 'Could not build the Library host CLI fixture.');
      host = await openHost();
      const plan = { parallel: 1, limitKiB: 0, playingKiB: 256, fromHour: 0, untilHour: 0 };
      await rejects(['set-game-transfer-plan', '-'], /hours/i, { ...plan, fromHour: 24 });
      expect(await cli(['set-game-transfer-plan', '-'], plan)).toMatchObject({ plan, allowed: true });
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
      expect(await cli(reviewCommand, { packageId: pkg.id, releaseId: large.id })).toMatchObject({
        artifact: { size: 2 ** 32 + 1 },
      });
      const selected = { packageId: pkg.id, releaseId: release.id };
      const { revision, space, ...review } = await cli<OpenSourceReleaseReview>(reviewCommand, selected);
      expect(revision).toMatch(/^[a-f0-9]{64}$/u);
      expect(space).toBeDefined();
      expect(review).toEqual({ package: pkg, release, artifact });
      expect(downloads).toEqual([]);

      const install = ['install-open-source-release', '-'];
      const retained = () => cli<Page<OpenSourceDownload>>(['list-open-source-downloads', '-'], {});
      const empty = { items: [], nextCursor: null };
      const approved = { ...selected, revision };
      await rejects(install, /published size and digest/i, approved);
      expect(await retained()).toEqual(empty);
      expect(await cli(['list-installed'])).toEqual([]);

      body = prefix;
      await rejects(install, /incomplete|transfer|published size/i, approved);
      await host.close();
      host = undefined;
      providersAvailable = false;
      const beforeList = catalogueReads;
      host = await openHost();
      const partial = await retained();
      expect(partial.nextCursor).toBeNull();
      expect(partial.items).toHaveLength(1);
      expect(partial.items[0]).toMatchObject({ ...selected, bytes: prefix.length });
      expect(partial.items[0]?.artifact).not.toHaveProperty('url');
      expect(await cli(['list-installed'])).toEqual([]);
      expect(catalogueReads).toBe(beforeList);
      providersAvailable = true;
      await rejects(install, /review/i, { ...selected, revision: partial.items[0]!.revision });
      const resume = await cli<OpenSourceReleaseReview>(reviewCommand, selected);
      expect(resume.retainedBytes).toBe(prefix.length);
      const stop = host.tasks.subscribe(({ tasks }) => {
        const task = tasks[0];
        if (task?.kind === 'game-install' && task.state === 'running' && task.progress?.completed === prefix.length)
          host!.tasks.cancel(task.id);
      });
      try {
        await rejects(install, /cancelled/i, { ...selected, revision: resume.revision });
      } finally {
        stop();
      }
      const cancelled = host.tasks.snapshot().tasks[0]!;
      expect(await cli(['game-download-queue'])).toMatchObject({ plan });
      await rejects(['prioritize-game-download', cancelled.id], /queued/i);
      await rejects(['pause-game-download', cancelled.id], /queued/i);
      expect(cancelled).toMatchObject({ kind: 'game-install', state: 'cancelled' });
      const fresh = await cli<OpenSourceReleaseReview>(reviewCommand, selected);
      expect(fresh.retainedBytes).toBe(prefix.length);
      expect(downloads).toEqual([artifact.url, artifact.url]);
      body = intact;
      const instance = await cli<Instance>(install, { ...selected, revision: fresh.revision });
      expect(ranges).toEqual([`bytes=${prefix.length}-`]);
      expect(await retained()).toEqual(empty);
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
      expect(downloads).toEqual(Array(3).fill(artifact.url));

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
      body = prefix;
      await rejects(repair, /incomplete|transfer|published size/i);
      const pending = (await retained()).items[0]!;
      expect(pending).toMatchObject({ ...selected, bytes: prefix.length, repairInstanceId: instance.id });
      const snapshot = host.tasks.snapshot();
      expect(snapshot.tasks[0]).toMatchObject({ kind: 'game-repair', instanceId: instance.id, state: 'failed' });
      const discard = ['discard-open-source-download', '-'];
      const { key, revision: repairRevision } = pending;
      expect((await invoke(discard, { key, revision: '0'.repeat(64) })).code).toBe(1);
      expect((await retained()).items).toEqual([pending]);
      expect(host.tasks.snapshot().gameDownloadsRevision).toBe(snapshot.gameDownloadsRevision);
      expect(await cli(discard, { key, revision: repairRevision })).toEqual({
        key,
        revision: repairRevision,
        status: 'discarded',
      });
      expect(host.tasks.snapshot().gameDownloadsRevision).toBe(snapshot.gameDownloadsRevision + 1);
      expect(await retained()).toEqual(empty);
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
      expect(downloads).toEqual(Array(6).fill(artifact.url));
      expect(ranges).toHaveLength(1);

      await host.close();
      host = undefined;
      await writeFile(binary, damaged);
      const interruptedRepair = join(instanceRoot, '.open-source-repair');
      await mkdir(interruptedRepair);
      await writeFile(join(interruptedRepair, 'play'), damaged);
      providersAvailable = false;
      const readsBeforeOfflineRepair = catalogueReads;
      host = await openHost();
      expect(await cli(['verify-game-files', instance.id])).toMatchObject({
        instanceId: instance.id,
        checked: 1,
        changed: 1,
        recovery: 'verified',
        next: 'repair-local',
      });
      expect(await readFile(binary)).toEqual(damaged);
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
      const directory = join(root, 'other-volume');
      await mkdir(directory);
      const exported = await cli<GameStorageReview>(['review-game-storage', '-'], {
        instanceId: instance.id,
        action: 'export',
        directory,
      });
      expect(exported.copyBytes).toBe(intact.length);
      expect(exported.allocatedBytes).toBe(0);
      await cli(['apply-game-storage', '-'], exported);
      expect(await readdir(exported.destination!)).toEqual(['verified-game']);
      expect(await readFile(join(exported.destination!, 'verified-game'))).toEqual(intact);
      const change = await cli<GameStorageReview>(['review-game-storage', '-'], {
        instanceId: instance.id,
        action: 'move',
        directory,
      });
      await rejects(['apply-game-storage', '-'], /changed/i, { ...change, revision: '0'.repeat(64) });
      expect(await readFile(save, 'utf8')).toBe('created\nresumed\nresumed\n');
      expect(await cli(['apply-game-storage', '-'], change)).toEqual({
        instanceId: instance.id,
        action: 'move',
        status: 'applied',
      });
      const destination = join(change.destination!, 'game');
      expect(await readFile(join(destination, 'saves', 'slot'))).toEqual(await readFile(save));
      expect(await readFile(join(destination, 'player-settings.txt'))).toEqual(await readFile(unowned));
      expect(await readFile(join(destination, 'play'))).toEqual(intact);
      await expect(readFile(binary)).rejects.toMatchObject({ code: 'ENOENT' });
      expect(catalogueReads).toBe(readsBeforeOfflineRepair);
      expect(downloads).toEqual(Array(6).fill(artifact.url));
    } finally {
      const running = await host?.core.currentSession();
      if (running) await host?.core.stopGame(running.sessionId).catch(() => {});
      await host?.close();
      await rm(root, { recursive: true, force: true });
    }
  },
  45_000,
);
