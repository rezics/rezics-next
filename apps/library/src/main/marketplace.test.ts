import type { ExtensionSource } from '@rezics/launcher-contract';
import { createLauncher } from '@rezics/launcher-core';
import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { marketplaceExamples } from '../shared/marketplace';
import { marketplaceRpc } from './marketplace';
import { workbenchRpc } from './workbench-rpc';

test('the bundled catalogue uses the file review and install path, works offline, and rechecks bytes', async () => {
  const temp = join(import.meta.dir, '../../.temp');
  await mkdir(temp, { recursive: true });
  const directory = await mkdtemp(join(temp, 'marketplace-'));
  const offline = async (): Promise<never> => {
    throw new Error('Unexpected network request');
  };
  const open = () =>
    createLauncher({
      dataDir: join(directory, 'profile'),
      catalogUrl: 'https://catalog.example.invalid',
      webUrl: 'https://rezics.example.invalid',
      launcherVersion: '0.1.0',
      openExternal: offline,
      fetch: Object.assign(offline, { preconnect: offline }),
    }).workbench;

  const workbench = open();
  let changes = 0;
  const diagnostics: string[] = [];
  const desktop = workbenchRpc(
    workbench,
    offline,
    () => {
      changes++;
    },
    () => {},
    undefined,
    async (value) => {
      diagnostics.push(value);
    },
  );
  let generation = 0;
  const sources: ExtensionSource[] = [];
  const market = marketplaceRpc(
    async (source, epoch) => {
      expect(epoch).toBe(generation);
      sources.push(source);
      return workbench.preview(source);
    },
    () => generation,
    directory,
  );

  try {
    await expect(market.handlers.previewMarketplaceExample('../other')).rejects.toThrow('Choose an example');
    expect(sources).toHaveLength(0);
    for (const manifest of marketplaceExamples) {
      const review = await market.handlers.previewMarketplaceExample(manifest.id);
      expect(review.manifest).toEqual(manifest);
      expect(review.source.kind).toBe('file');
    }
    expect((await workbench.list()).extensions).toHaveLength(0);
    const shelves = await market.handlers.previewMarketplaceExample('example.shelves');
    const source = sources.at(-1)!;
    if (source.kind !== 'file') throw new Error('Expected a bundled example file.');
    const staged = JSON.parse(await readFile(source.file, 'utf8'));
    await writeFile(source.file, JSON.stringify({ ...staged, version: '1.0.1' }));
    await expect(workbench.install(source, shelves.revision)).rejects.toThrow('changed');
    await expect(market.handlers.previewMarketplaceExample('example.shelves')).rejects.toThrow('changed');
    const failure = (await desktop.handlers.listExtensionActivity()).find((row) => row.outcome === 'failed')!;
    await desktop.handlers.copyExtensionDiagnostic({ ...failure, input: source.file });
    expect(JSON.parse(diagnostics[0]!)).toEqual(failure);
    await desktop.handlers.clearExtensionActivity();
    await expect(desktop.handlers.copyExtensionDiagnostic(failure)).rejects.toThrow('no longer in the activity history');
    expect(diagnostics).toHaveLength(1);
    expect((await workbench.list()).extensions).toHaveLength(0);

    const game = await desktop.handlers.previewMarketplaceExample('example.starlight');
    await expect(desktop.handlers.installWorkbenchExtension('unreviewed')).rejects.toThrow('Review');
    desktop.abandon();
    await expect(desktop.handlers.installWorkbenchExtension(game.revision)).rejects.toThrow('Review');
    expect(changes).toBe(0);
    const fresh = await desktop.handlers.previewMarketplaceExample('example.starlight');
    await desktop.handlers.installWorkbenchExtension(fresh.revision);
    expect(changes).toBe(1);
    const pending = market.handlers.previewMarketplaceExample('example.starlight');
    generation++;
    market.abandon();
    await expect(pending).rejects.toThrow('current window');
    expect((await open().list()).extensions.map((item) => item.manifest.id)).toEqual(['example.starlight']);
  } finally {
    desktop.abandon();
    market.abandon();
    await rm(directory, { recursive: true, force: true });
  }
});

test('the clipboard bridge accepts only public GitHub extension links and digests', async () => {
  const copied: string[] = [];
  const market = marketplaceRpc(
    async () => {
      throw new Error('Unexpected preview');
    },
    () => 0,
    undefined,
    async (value) => {
      copied.push(value);
    },
  );
  const repository = 'https://github.com/author/extension';
  const release = repository + '/releases/download/v1.2.3/guide.rezext';
  for (const value of [repository, release, 'a'.repeat(64)]) await market.handlers.copyMarketplaceLink(value);
  for (const value of [
    'file:///game',
    'https://other.invalid/author/extension',
    'https://github.com/owner/..',
    release + '?token=secret',
    repository + '/issues',
    null,
    'a'.repeat(63),
    'unrelated',
  ]) {
    await expect(market.handlers.copyMarketplaceLink(value)).rejects.toThrow('Choose a GitHub');
  }
  expect(copied).toEqual([repository, release, 'a'.repeat(64)]);
  await expect(market.handlers.searchMarketplace('', '1')).rejects.toThrow('Invalid GitHub');
});
