import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { packExtension } from '../src/extensions/registry.ts';
import { Workbench } from '../src/extensions/workbench.ts';
import type { StoredInstance } from '../src/instances.ts';

test('packed providers resolve by target across installation order and leave built-in recovery intact', async () => {
  const parent = join(import.meta.dir, '../.temp');
  await mkdir(parent, { recursive: true });
  const profile = await mkdtemp(join(parent, 'surface-'));
  const local = {
    kind: 'local',
    name: 'Test',
    id: 'local',
    executable: join(profile, 'Starlight.exe'),
    workingDirectory: profile,
  } as const;
  const instances: Record<string, StoredInstance> = {
    local,
    managed: {
      ...local,
      id: 'managed',
      openSource: {
        packageId: 'example.native',
        releaseId: 'version-one',
        version: '1.0.0',
        artifact: {
          url: 'https://example.invalid/game',
          size: 1,
          sha256: '0'.repeat(64),
          platform: 'win32',
          arch: 'x64',
        },
      },
    },
    unrelated: { ...local, id: 'unrelated', executable: join(profile, 'Unrelated.exe') },
    novel: { ...local, id: 'novel', kind: 'visual-novel', executable: join(profile, 'Novel.exe') },
    minecraft: {
      id: 'minecraft',
      kind: 'minecraft',
      name: 'Survival',
      minecraft: { version: '1.21.1', loader: 'vanilla', prepared: true },
    },
  };
  const offline = async (): Promise<never> => {
    throw new Error('Unexpected network or game operation');
  };
  const workbench = new Workbench({
    profile,
    find: async (id) => instances[id]!,
    withClosedGame: offline,
    fetcher: Object.assign(offline, { preconnect: offline }),
    refreshPanels: async () => {},
  });
  const sources = join(import.meta.dir, '../../../examples/launcher/extensions');
  async function install(file: string) {
    const source = { kind: 'file', file } as const;
    const review = await workbench.preview(source);
    await workbench.install(source, review.revision);
  }
  async function ids(id?: string) {
    return (await workbench.context(id)).surfaces?.map((entry) => entry.id);
  }
  try {
    const extra = join(profile, 'dependent.rezext');
    await writeFile(
      extra,
      JSON.stringify({
        schemaVersion: 1,
        id: 'another.saves',
        name: 'Independent author',
        version: '1.0.0',
        contributes: {
          surfaces: [
            {
              id: 'checklist',
              title: 'Travel checklist',
              slot: 'saves',
              mode: 'replace',
              game: 'example.starlight-workspace/game',
              blocks: [{ kind: 'widget', id: 'saves.history' }],
            },
          ],
        },
      }),
    );
    await install(extra);
    expect(await ids('local')).toEqual([]);
    for (const name of ['starlight-workspace', 'novel-workspace', 'minecraft-workspace']) {
      const file = join(profile, name + '.rezext');
      await packExtension(join(sources, name, 'manifest.json'), file);
      await install(file);
    }
    expect((await workbench.context()).surfaceSlots).toEqual(['downloads', 'online']);
    const globals = ['example.starlight-workspace/reminder', 'example.starlight-workspace/travel-shelf'];
    expect(await ids()).toEqual(globals);
    expect((await workbench.context()).surfaceWidgets).toEqual([]);
    expect((await workbench.context('novel')).surfaceSlots).toEqual(
      expect.arrayContaining(['journal', 'catalog', 'presets']),
    );
    expect((await workbench.context('novel')).surfaceSlots).not.toContain('online');
    await workbench.edit({ action: 'safe-mode', enabled: true });
    expect(await ids()).toEqual([]);
    const paused = await workbench.context('minecraft');
    expect(paused.surfaceSources?.every((source) => source.extension === 'example.minecraft-workspace')).toBe(true);
    expect(paused.surfaceSources?.find((source) => source.slot === 'mods')).toEqual({
      id: 'example.minecraft-workspace/files',
      title: 'Local mod files',
      slot: 'mods',
      mode: 'replace',
      extension: 'example.minecraft-workspace',
      name: 'Minecraft field kit',
      version: '1.0.0',
      activation: 'paused',
    });
    await workbench.edit({ action: 'safe-mode', enabled: false });
    expect(await ids()).toEqual(globals);
    const slots = (await workbench.context('local')).surfaceSlots;
    expect(slots).toEqual(expect.arrayContaining(['saves', 'logs']));
    expect(slots).not.toContain('mods');
    expect(slots).not.toContain('online');
    expect(await ids('local')).toEqual(['another.saves/checklist', 'example.starlight-workspace/checklist']);
    expect(await ids('unrelated')).toEqual([]);
    await install(join(sources, 'starlight', 'manifest.json'));
    expect(await ids('local')).not.toContain('example.starlight-workspace/loadout');
    await install(join(sources, 'starlight-loader', 'manifest.json'));
    expect(await ids('local')).toContain('example.starlight-workspace/loadout');
    expect((await workbench.context('local')).surfaceWidgets).toEqual(['saves.history']);
    const managed = await workbench.context('managed');
    expect(managed.surfaceSlots).not.toContain('settings');
    expect(managed.surfaceSlots).not.toContain('mods');
    expect(managed.loaders).toEqual([]);
    expect(await ids('novel')).toEqual([
      'builtin:rezics.visual-novel/overview',
      'example.novel-workspace/checkpoints',
      'example.novel-workspace/location',
    ]);
    const minecraft = await workbench.context('minecraft');
    expect(minecraft.surfaceSlots).toEqual([
      'overview',
      'version',
      'mods',
      'models',
      'packs',
      'content',
      'settings',
      'saves',
      'logs',
    ]);
    expect(minecraft.games).toEqual([]);
    expect(minecraft.surfaceWidgets).toEqual([
      'minecraft.installation',
      'minecraft.accounts',
      'minecraft.mod-files',
      'saves.history',
    ]);
    expect(minecraft.surfaces?.map(({ id }) => id)).toEqual([
      'builtin:rezics.minecraft/overview',
      'example.minecraft-workspace/files',
      'example.minecraft-workspace/diagnostics',
      'example.minecraft-workspace/backup',
    ]);
    expect(JSON.stringify(minecraft)).not.toContain('script');
    const action = { instanceId: 'minecraft', command: 'example.minecraft-workspace/release' };
    expect(await workbench.invoke(action)).toBe('Survival · 1.21.1 · vanilla');
    const id = 'example.starlight-workspace';
    const owner = (await workbench.list()).extensions.find((entry) => entry.manifest.id === id)!;
    await workbench.edit({ action: 'disable', id, revision: owner.revision });
    expect(await ids('local')).toEqual([]);
    expect(await ids()).toEqual([]);
    await workbench.edit({ action: 'safe-mode', enabled: true });
    expect(await ids('minecraft')).toEqual(['builtin:rezics.minecraft/overview']);
    expect(await ids('novel')).toEqual(['builtin:rezics.visual-novel/overview']);
    await expect(workbench.invoke(action)).rejects.toThrow('unavailable');
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
});
