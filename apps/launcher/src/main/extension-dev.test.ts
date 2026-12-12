import type { ExtensionManifest } from '@rezics/launcher-contract';
import { expect, spyOn, test } from 'bun:test';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { developExtension } from '../../scripts/extension-dev';
import { createLauncherHost, type LauncherHost } from './host';

const id = 'example.development';
const command = id + '/echo';
const loader = {
  id: 'mods',
  title: 'Mods',
  game: 'example.starlight/game',
  directory: 'Mods',
  extensions: ['.pak'],
  strategy: 'rename' as const,
};
const manifest: ExtensionManifest = {
  schemaVersion: 1,
  id,
  name: 'Dev toolkit',
  version: '1.0.0',
  contributes: {
    commands: [{ id: 'echo', title: 'Echo', script: '() => "author-only-text"' }],
    libraries: [{ id: 'shelf', title: 'Shelf', layout: 'grid', sort: 'name' }],
    loaders: [loader],
  },
};

async function fixture(run: (host: LauncherHost, file: string, dataDir: string) => Promise<void>) {
  const temp = resolve(import.meta.dir, '../../.temp');
  await mkdir(temp, { recursive: true });
  const root = await mkdtemp(join(temp, 'dev-extension-'));
  const file = join(root, 'manifest.json');
  const dataDir = join(root, 'profile');
  let host: LauncherHost | undefined;
  try {
    await writeFile(file, JSON.stringify(manifest));
    host = await createLauncherHost({
      catalogUrl: 'https://catalog.example.test',
      webUrl: 'https://rezics.example.test',
      dataDir,
      launcherVersion: '0.1.0',
      openExternal: async () => {},
      automation: {},
    });
    await run(host, file, dataDir);
  } finally {
    await host?.close();
    await rm(root, { recursive: true, force: true });
  }
}

test('dev-extension uses the running host, keeps the last valid script and follows atomic saves of one manifest', async () => {
  await fixture(async (host, file, dataDir) => {
    const script = resolve(import.meta.dir, '../../scripts/host.ts');
    const child = Bun.spawn([process.execPath, script, '--data-dir', dataDir, 'dev-extension', file], {
      stdout: 'pipe',
      stderr: 'pipe',
      signal: AbortSignal.timeout(12_000),
    });
    const errors = new Response(child.stderr).text();
    const reader = child.stdout.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    async function next(status: string) {
      while (!pending.includes('\n')) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error('Unexpected end of dev-extension output: ' + (await errors));
        pending += decoder.decode(chunk.value, { stream: true });
      }
      const line = pending.slice(0, pending.indexOf('\n'));
      pending = pending.slice(pending.indexOf('\n') + 1);
      expect(line).not.toContain('author-only-text');
      expect(line).not.toContain('manifest.json');
      const event = JSON.parse(line);
      expect(event).toMatchObject({ status, id });
      return event;
    }
    try {
      await next('watching');
      expect(await host.core.workbench.invoke({ command })).toBe('author-only-text');

      // A sibling file is unrelated. The selected file must compile before new bytes can replace the old copy.
      const sibling = file + '.next';
      await writeFile(sibling, JSON.stringify({ ...manifest, id: 'example.unrelated' }));
      await writeFile(
        file,
        JSON.stringify({ ...manifest, contributes: { commands: [{ id: 'echo', title: 'Echo', script: '() =>' }] } }),
      );
      await next('skipped');
      expect(await host.core.workbench.invoke({ command })).toBe('author-only-text');

      const edit: ExtensionManifest = {
        ...manifest,
        version: '1.0.1',
        contributes: {
          ...manifest.contributes,
          commands: [{ id: 'echo', title: 'Echo', script: '() => "new text"' }],
          libraries: [{ id: 'shelf', title: 'Shelf', layout: 'compact', sort: 'kind' }],
        },
      };
      await writeFile(sibling, JSON.stringify(edit));
      await rename(sibling, file);
      expect((await next('reloaded')).version).toBe('1.0.1');
      expect(await host.core.workbench.invoke({ command })).toBe('new text');
      expect((await host.core.workbench.context()).libraries[0]?.layout).toBe('compact');

      // Expanding the managed directory requires a new intentional invocation.
      await writeFile(
        file,
        JSON.stringify({
          ...edit,
          contributes: { ...edit.contributes, loaders: [{ ...loader, directory: 'Other' }] },
        }),
      );
      expect((await next('review-required')).reason).toBe('capabilities');
      expect(await child.exited, await errors).toBe(0);
      const state = await host.core.workbench.list();
      expect(state.extensions.map((item) => item.manifest)).toEqual([edit]);
    } finally {
      if (child.exitCode === null) child.kill();
      await child.exited;
      reader.releaseLock();
    }
  });
}, 15_000);

test('a watcher cannot switch identity, reuse a different section, expand suffixes or undo a user removal', async () => {
  await fixture(async (host, file) => {
    const cases = [
      { reason: 'identity', edit: { ...manifest, id: 'example.changed' } },
      {
        reason: 'capabilities',
        edit: {
          ...manifest,
          contributes: { commands: [{ id: 'mods', title: 'Use a setting', script: '() => "test"' }] },
        },
      },
      {
        reason: 'capabilities',
        edit: { ...manifest, contributes: { loaders: [{ ...loader, extensions: ['.pak', '.zip'] }] } },
      },
      { reason: 'installation', edit: { ...manifest, version: '1.0.1' } },
    ];
    for (const { reason, edit } of cases) {
      await writeFile(file, JSON.stringify(manifest));
      const events: string[] = [];
      const log = spyOn(console, 'log').mockImplementation((line) => events.push(line));
      try {
        let installs = 0;
        await developExtension(
          file,
          async (request, signal) => {
            const reply = await host.automate(request, signal);
            if (request.command === 'install-extension' && ++installs === 1) {
              if (reason === 'installation') {
                const [current] = (await host.core.workbench.list()).extensions;
                await host.core.workbench.edit({ action: 'remove', id, revision: current!.revision });
              }
              await writeFile(file, JSON.stringify(edit));
            }
            return reply;
          },
          AbortSignal.timeout(3_000),
        );
        expect(installs).toBe(1);
        expect(events.map((line) => JSON.parse(line).status)).toEqual(['watching', 'review-required']);
        expect(JSON.parse(events[1]!).reason).toBe(reason);
      } finally {
        log.mockRestore();
      }
    }
  });
}, 16_000);

test('cancellation between preview and install leaves no extension, and startup errors omit paths and source', async () => {
  await fixture(async (host, file) => {
    const controller = new AbortController();
    await developExtension(
      file,
      async (request, signal) => {
        const result = await host.automate(request, signal);
        controller.abort();
        return result;
      },
      controller.signal,
    );
    expect((await host.core.workbench.list()).extensions).toEqual([]);
    await expect(
      developExtension(
        file,
        async () => {
          throw new Error(file + ' author-only-text');
        },
        new AbortController().signal,
      ),
    ).rejects.toThrow('Cannot start dev-extension. Validate the local manifest and check its installed source.');
  });
});
